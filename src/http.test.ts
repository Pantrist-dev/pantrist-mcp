import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

// The real server process over real HTTP, as a connector directory checks it.
const PUBLIC_URL = 'https://mcp.example.com';
let base: string;
let child: ChildProcess;

async function freePort(): Promise<number> {
  const probe = http.createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, 'close');
  return port;
}

before(async () => {
  const port = await freePort();
  base = `http://localhost:${port}`;
  child = spawn(
    process.execPath,
    ['--import', 'tsx', fileURLToPath(new URL('./http.ts', import.meta.url))],
    {
      env: {
        ...process.env,
        PORT: String(port),
        MCP_PUBLIC_URL: PUBLIC_URL,
        MCP_ALLOWED_HOSTS: '',
        MCP_ALLOWED_ORIGINS: '',
        OPENAI_APPS_CHALLENGE: 'challenge-token',
        // Nothing listens here: no test may reach the real API.
        PANTRIST_BASE_URL: 'http://localhost:9',
        PANTRIST_AUTH_SERVER_URL: 'https://api.example.com',
      },
      stdio: ['ignore', 'ignore', 'pipe'],
    },
  );
  // The server logs one line once it listens.
  await once(child.stderr!, 'data');
});

after(() => {
  child.kill();
});

function jwt(exp: number): string {
  const part = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'HS256' })}.${part({ sub: 'u1', exp })}.sig`;
}

const now = () => Math.floor(Date.now() / 1000);

function initialize(token?: string) {
  return fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '1' },
      },
    }),
  });
}

test('the protected resource is the URL people enter, at both metadata paths', async () => {
  for (const path of ['', '/mcp']) {
    const res = await fetch(`${base}/.well-known/oauth-protected-resource${path}`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.resource, `${PUBLIC_URL}/mcp`);
    assert.deepEqual(body.authorization_servers, ['https://api.example.com']);
  }
});

test('a request without a token is challenged toward the metadata', async () => {
  const res = await initialize();
  assert.equal(res.status, 401);
  assert.equal(
    res.headers.get('www-authenticate'),
    `Bearer resource_metadata="${PUBLIC_URL}/.well-known/oauth-protected-resource/mcp"`,
  );
});

test('an expired token is a 401 invalid_token, so the client refreshes it', async () => {
  const res = await initialize(jwt(now() - 5));
  assert.equal(res.status, 401);
  assert.match(res.headers.get('www-authenticate') ?? '', /error="invalid_token"/);
  assert.match(res.headers.get('www-authenticate') ?? '', /resource_metadata=/);
});

test('a valid token and an API key both get in', async () => {
  for (const token of [jwt(now() + 60), 'uuid_secret']) {
    const res = await initialize(token);
    assert.equal(res.status, 200);
    await res.body?.cancel();
  }
});

test('the ChatGPT domain challenge is served as plain text', async () => {
  const res = await fetch(`${base}/.well-known/openai-apps-challenge`);
  assert.match(res.headers.get('content-type') ?? '', /^text\/plain/);
  assert.equal(await res.text(), 'challenge-token');
});

test('every tool meets the rules of the connector directories', async () => {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${jwt(now() + 60)}` } },
    }),
  );
  const { tools } = await client.listTools();
  await client.close();

  assert.equal(tools.length, 32);
  for (const { name, title, description, annotations } of tools) {
    assert.ok(name.length <= 64, name);
    assert.ok(title, `${name} has no title`);
    assert.ok(description, `${name} has no description`);
    for (const hint of ['readOnlyHint', 'destructiveHint', 'openWorldHint'] as const) {
      assert.equal(typeof annotations?.[hint], 'boolean', `${name} lacks ${hint}`);
    }
    assert.ok(
      !(annotations?.readOnlyHint && annotations.destructiveHint),
      `${name} cannot be both`,
    );
    // The descriptions promise it to the model, the hints to the client.
    assert.equal(
      annotations?.readOnlyHint,
      /\bRead-only\b/.test(description ?? ''),
      `${name}: description and readOnlyHint disagree`,
    );
  }
  const readOnly = tools.filter((t) => t.annotations?.readOnlyHint);
  assert.ok(readOnly.every((t) => /^(list|get|search|find)_|^whoami$/.test(t.name)));
});
