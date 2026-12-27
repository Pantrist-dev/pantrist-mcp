# Known limitations & rough edges

An honest list of things to weigh before relying on this server in production.
Ordered roughly by impact.

## Revoked tokens 🟠

An **expired** OAuth token is answered with `401` and `error="invalid_token"`
before anything runs, so the client refreshes it by itself. A token that was
**revoked** while still valid is only noticed by the API: the tool then answers
a "401" error, and the user has to reconnect. In stateless Streamable HTTP the
response status is already committed by the time a tool runs.

## Large pantries 🟡

`list_shopping_items` and `list_pantry_items` leave out empty fields and what
rarely answers a question (pictures, nutrition values, prices per market,
shelf-life and automation settings), which cuts a typical item to less than a
third. They answer 200 items per page and say when there are more. `search`
narrows by name or brand, `includeDetails` brings the left-out fields back. The
filtering happens here, the API still sends the whole list.

## Import and image routes are typed by hand 🟡

`import_recipe_from_url`, `import_recipe_from_images`, `find_recipes_by_link`
and the image arguments of `create_recipe` / `update_recipe` call
`POST /parse-recipe/collection`, `POST /files/recipe-image` and
`POST /recipe/by-links` (and `get_ai_quota` `GET /ai-quota`) through
`request()` in `src/api.ts`, with the shapes written out in `src/tools.ts`.
The parse and quota routes are app-specific and stay out of the public spec; the other two are newer than the snapshot. They need an
API deployment that has them; against an older one these tools answer 404.

The parse route allows 10 calls per minute **per client IP**. Every user of
the hosted MCP server reaches the API from the server's address, so they share
that budget, on top of each user's AI quota. The tool descriptions tell the
model to pace a batch accordingly.

## The vendored OpenAPI snapshot drifts 🟢

`openapi/pantrist-openapi.json` is a checked-in copy of the published spec and
`src/generated/pantrist-api.ts` is generated from it, so both lag the API until
someone refreshes them. The current copy still shows the recipe endpoints as
needing no authentication, which stopped being true on 2026-08-21.

Nothing breaks from this: `openapi-typescript` emits request/response types
only, so the spec's auth metadata never reaches the generated client. It is
documentation drift, not a runtime one. To clear it:

```bash
curl -fsS https://api.pantrist.app/swagger-ui-json -o openapi/pantrist-openapi.json
npm run generate:client
```

## No server-initiated streaming (stateless) 🟡

The HTTP transport runs stateless (no sessions), so `GET /mcp` (SSE) and
`DELETE /mcp` (session teardown) return `405`. The server cannot push
notifications/progress to the client. This is a deliberate trade for horizontal
scalability and is fine for a request/response tool wrapper.

## No resources or prompts yet 🟢

Only tools are exposed. Static reference data (units, categories, supermarkets)
would fit better as MCP **resources**, and a "plan the week" **prompt** template
was sketched in the original design — both are future work.

## Misc

- **No CORS** is configured; only relevant for browser-based MCP clients
  (Claude's connector is server-side).
- The server forwards any valid Pantrist token without its own rate limiting;
  it relies on the API's throttling.
