# Tool reference

32 curated tools. Every tool has a title and explicit `readOnlyHint`,
`destructiveHint` and `openWorldHint` annotations (`src/tools.ts`, `read` / `add`
/ `change`): clients decide by them when to ask, and the connector directories
refuse a server without them. A tool that can overwrite, book out or delete
something counts as destructive. Most accept an optional `listId`; if omitted it falls back to
`PANTRIST_LIST_ID` **in stdio mode only** (HTTP mode requires it explicitly —
call `list_lists` to discover ids). All map to public REST endpoints except
`whoami`, whose route the API tags app-specific.

| Tool | Args | REST call | Notes |
|---|---|---|---|
| `list_lists` | — | `GET /list` | Returns the lists/pantries the user can access. Use an `id` as `listId`. |
| `whoami` | — | `GET /user-management/me` | Email, display name, login method and uid of the connected account. For support: an empty `list_lists` usually means the app is signed in to a different account. |
| `list_supermarkets` | `listId?` | `GET /list/{listId}/supermarkets` | `{ uid, name }` of each market on the list, for `supermarketIds` below. |
| `list_shopping_items` | `search?`, `includeDetails?`, `page?`, `listId?` | `GET /list/{listId}/shoppingList` | Items without empty and detail fields, see [Item shape](#item-shape). |
| `add_shopping_item` | `name`, `supermarketIds?`, `listId?` | `POST …/shoppingList/add-by-name` | Returns the created item. `supermarketIds` puts it on those markets; an unknown uid is a 400. |
| `check_shopping_item` | `itemId`, `listId?` | `POST …/shoppingList/{itemId}/check` | Marks done / removes / moves to pantry per list settings. |
| `delete_shopping_item` | `itemId`, `listId?` | `DELETE …/shoppingList/{itemId}` | Returns a confirmation string (204 upstream). |
| `list_pantry_items` | `search?`, `includeDetails?`, `page?`, `listId?` | `GET /list/{listId}/pantryList` | As above. |
| `list_storage_locations` | `listId?` | `GET /list/{listId}/pantries` | `{ id, name, path, parentId? }` per location. The built-in location `1` is named "General" unless renamed; `path` is "Fridge > Door" for a nested one. |
| `add_pantry_item` | `name`, `amount?`, `unitId?`, `storageLocationId?`, `listId?` | `POST …/pantryList/add-by-name` | `amount`/`unitId` omitted ⇒ API defaults (1 / `pieces`). `storageLocationId` (from `list_storage_locations`) is sent as `pantryUuid`; omitted ⇒ location `1`; unknown ⇒ 404 `STORAGE_LOCATION_NOT_FOUND`. |
| `reduce_pantry_amount` | `itemId`, `amountChange`, `autoRestock?`, `listId?` | `PUT …/pantryList/{itemId}/change-amount` | `amountChange` is a **delta** (negative consumes). `autoRestock` defaults to false. |
| `update_pantry_item` | `itemId`, `name?`, `brand?`, `categoryUuid?`, `unitId?`, `notes?`, `bestBefore?`, `minimumAmount?`, `minimumAmountMode?`, `manageMinimumAmount?`, `storageLocationId?`, `listId?` | `GET` then `PUT …/pantryList/{itemId}` | Metadata only — use `reduce_pantry_amount` for stock. Fetches the current item first so omitted fields round-trip unchanged. Pass `null` to `brand`/`notes`/`bestBefore` to clear. `bestBefore` (`YYYY-MM-DD`) is written to every stock batch, so per-batch dates collapse into one. `minimumAmount` also switches `manageMinimumAmount` on unless that is passed as `false`. `storageLocationId` moves every stock batch there (dates kept); an id the list does not have is refused before the PUT. |
| `reserve_pantry_for_recipe` | `recipeId?` or `recipeName?`, `items[]` (`itemId`, `packages?`, `content?`), `listId?` | `PUT …/pantryList/{itemId}/reservations/{recipeUuid}` per item (+ `GET …/pantryList` with `recipeName`) | Sets stock aside in `pantrySettings.savedForRecipe` without booking it out. `recipeName` is for recipes outside Pantrist: it reuses the id that name is already reserved under in the pantry, else makes up a new one. `content` is in the item's own `unitId`. |
| `list_recipe_reservations` | `listId?` | `GET …/pantryList` | Reservations grouped by recipe: `[{ recipeId, recipeName?, items: [{ itemId, name, unitId, stock, contentVolume, amountSaved?, contentSaved? }] }]`. |
| `cook_recipe` | `recipeId`, `autoRestock?`, `listId?` | `POST …/pantryList/reservations/{recipeUuid}/cooked` | Books every reservation of the recipe out, the way the app does (open packages first, then whole ones, a remainder leaves a package open), and removes the reservations. Returns `{ items, unbooked }`. |
| `release_recipe_reservation` | `recipeId`, `itemId?`, `listId?` | `DELETE …/pantryList/{itemId}/reservations/{recipeUuid}` or `DELETE …/pantryList/reservations/{recipeUuid}` | Drops the reservations without touching the stock. |
| `search_recipes` | `searchString?`, `categories?`, `scope?`, `ownOnly?` (deprecated), `currentPage?` | `POST /recipe/filter/paginated` (+ `GET /user-management/me` unless `scope` is `all`) | `scope`: `all` (default) own, list-shared and public recipes; `household` own and list members' recipes, public or private, no one else's (`householdOnly`); `own` `authorUuid` = the signed-in user (`ownOnly: true` means the same). Up to 10 `RecipeDto`s per page, no totals: a short page is the last. |
| `find_recipes_by_link` | `urls[]` (1–500) | `POST /recipe/by-links` | `{ [url]: recipeUuid[] }` of the user's **own** recipes whose `link` or `source.originalUrl` matches after normalization (tracking params, `www.`, fragment, trailing slash ignored). For de-duplicating an import. |
| `get_recipe` | `recipeId` | `GET /recipe/{recipeId}` | Returns the full `RecipeDto`. |
| `delete_recipe` | `recipeId` | `DELETE /recipe/{recipeId}` | A recipe you don't own (also one shared through a list) answers 404 — surfaced verbatim. |
| `create_recipe` | `name`, `ingredients[]`, `steps[]`, `description?`, `language?`, `servings?`, `servingsUnit?`, `preparationTime?`, `cookingTime?`, `waitingTime?`, `totalTime?`, `categories?`, `link?`, `shouldBePublic?`, `collectionIds?` | `GET /user-management/me`, `POST /recipe`, then `PUT /recipe-collection/recipe/{recipeId}` | Always creates a new recipe (no duplicate check by name). Defaults like the app: private, author shown, 4 portions, `de-DE`; `totalTime` = sum of the parts. Ingredients `{ name, amount?=1, unit?="pieces", notes? }`, steps strings or `{ text, timerMinutes? }`. Ingredient names resolve against the shared ingredient catalog, never the article catalog. `collectionIds` are checked first: an unknown one fails before the recipe is saved. No `listId` — recipes belong to the user. Cover image via `imageUrl` or `imageBase64` + `mimeType`: after the save, `POST /files/recipe-image` stores it in Pantrist's file store and a `PUT /recipe` sets `imageUrl` (a Pantrist `/files?path=` URL is taken as is). A failed image leaves the recipe saved without one and adds `warnings`. |
| `update_recipe` | `recipeId` + any `create_recipe` field | `GET /recipe/{recipeId}` (+ `POST /files/recipe-image`) then `PUT /recipe` | Only passed fields change. `imageUrl: null` removes the image; a failed new image keeps the old one and adds `warnings`, the other changes are saved. `ingredients`, `steps`, `categories` and `collectionIds` replace, never merge. Read-only fields (`favorites`, `source`, match keys) are left out of the PUT. Another user's recipe is a 400 "You're not allowed to change the recipe". |
| `import_recipe_from_url` | `url`, `dryRun?`, `collectionIds?`, `language?`, `shouldBePublic?` | `POST /parse-recipe/collection` (`includeSources: true`), then per recipe what `create_recipe` does | The app's web/social import. Returns `{ recipes[], sources, warnings }`; a post can yield several recipes. `dryRun` returns drafts (no uuid, `hasImage` instead of the bytes). `sources`: raw `caption`, `usedCaption`, `usedNarration`, `transcript?`, `usedImages`, `imageTexts?`. No recipe → `recipes: []` + `no_recipe_found` warning. Errors are prefixed `unsupported_url` / `fetch_failed` / `rate_limited: retryAfter=Ns` / `ai_quota_exhausted` / `account_required`. One recipe failing to save becomes a `save_failed` warning, the others are kept. Each parse is one AI use (unlimited with Premium); a dry run's parse is kept in memory for 30 min per token, so the save with the same arguments right after reuses it instead of parsing (and paying) again. A save takes only the recipe's content from the parse (no `imageUrl`, `copiedFromReceiptUuid`, `createdAt`, …), `link` is always the imported URL, and of the parse's `source` only the author handle (`channelName`) goes along; origin, platform and `originalUrl` the API derives from `link`. |
| `import_recipe_from_images` | `imageUrls[]` (1–10), `caption?`, `link?`, `dryRun?`, `collectionIds?`, `language?`, `shouldBePublic?`, `coverImageIndex?` | `POST /parse-recipe/collection` with `imageUrls`, then as above | The API fetches the images (SSRF-guarded) and groups them by recipe. Every saved recipe gets `imageUrls[coverImageIndex]` as cover and `link` as its link. |
| `get_ai_quota` | — | `GET /ai-quota` | `{ unlimited, limit, used, remaining }`: AI uses left this month; `unlimited` with Premium. |
| `list_recipes_in_collection` | `collectionId`, `currentPage?` | `POST /recipe/filter/paginated` | Up to 10 `{ uuid, name, link, originalUrl }` per page. |
| `list_recipe_collections` | `searchText?` | `GET /recipe-collection` | Own collections plus the ones list members share: `{ uuid, name, shareInList, recipeCount }`. |
| `create_recipe_collection` | `name`, `shareInList?` | `POST /recipe-collection` | No duplicate check by name. `shareInList` defaults to false. |
| `add_recipe_to_collection` | `recipeId`, `collectionId` | `GET /recipe-collection/with-connected-recipe/{recipeId}` then `PUT /recipe-collection/recipe/{recipeId}` | Adds one collection, keeps the others. The assignment route replaces all, hence the read first. Unknown `collectionId` fails. |
| `remove_recipe_from_collection` | `recipeId`, `collectionId` | same as above | Removes one collection, keeps the others and the recipe. |
| `get_week_plan` | `from`, `to`, `listId?` | `GET /list/{listId}/weekPlan?from=&to=` | Dates `YYYY-MM-DD`. |
| `update_week_plan_day` | `date`, `list[]`, `listId?` | `PUT …/weekPlan/{date}` | `list` entries: `{ uuid?, name?, type?: recipe\|manual }`. Empty array clears the day. |

## Item shape

Item tools return the API's `ArticleDto` without empty fields and, unless
`includeDetails` is set, without pictures, nutrition values, prices per market,
shelf-life and automation settings. Lists come in pages of 200. The fields most
useful to a model:

```jsonc
{
  "uuid": "string",        // item id — pass as itemId to other tools
  "name": "string",
  "amount": 1,
  "unitId": "pieces",
  "categoryUuid": "string",
  "barcode": "string | string[] | null",
  "lastModified": 1700000000000  // epoch ms
  // …plus the pantry settings, minimum stock, price, notes, tags
}
```

> The tools intentionally pass the **whole** object through. This is simple and
> lossless but token-heavy for large lists — see
> [LIMITATIONS.md](./LIMITATIONS.md#large-responses).

## Adding a tool

1. Add a `server.tool(name, description, zodShape, handler)` in `src/tools.ts`.
2. Call the typed client: `client().GET('/path', { params, body })`, wrap with
   `unwrap()`.
3. If the endpoint isn't in `src/generated/pantrist-api.ts`, it isn't in the
   public OpenAPI spec — either it's app-specific (un-tag it in the backend) or
   you need to regenerate (see [ARCHITECTURE.md](./ARCHITECTURE.md#regenerating-the-client)).

Keep the set **curated** — exposing all ~70 endpoints would bloat the model's
tool context and hurt tool-selection accuracy.
