import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerTools } from './tools.js';

/** Build a fresh MCP server instance with the Pantrist tool set registered. */
export function createServer(): McpServer {
  const server = new McpServer({
    name: 'pantrist',
    title: 'Pantrist',
    version: '0.1.0',
    websiteUrl: 'https://www.pantrist.com/en-US/mcp',
  });
  registerTools(server);
  return server;
}
