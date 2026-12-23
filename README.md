# Twiggy Genie

Twiggy Genie is an AI-powered food ordering application built from the existing Angular FoodPoint source. It combines a premium Angular interface, Express commerce API, Prisma/SQLite development database, authenticated MCP Streamable HTTP endpoint, and tool-calling agent.

## Implemented

- User registration and JWT login
- Evaluation-token endpoint
- 120 official restaurants and 3,000 official dishes
- Restaurant search and menu retrieval
- Diet and allergen cart guardrails
- Live cart and price breakdown
- Preview and single-use confirmation IDs
- Order lifecycle simulation
- Ten authenticated MCP tools on `/mcp`, including cart quantity update and removal
- Persistent, per-user conversations with context and request-id deduplication
- Bounded OpenRouter tool-calling loop with validated commerce tools and a no-key deterministic fallback
- Explicit order-preview confirmation, shared backend cart state, and visible tool traces
- Premium dark responsive three-panel interface
- Curated local food photography with lazy-loaded images and graceful fallbacks
- Responsive menu cards with cuisine/diet details, search, filters, and incremental loading

The food photos in `public/food-photos/` are bundled from Unsplash and served locally, so the menu does not depend on a third-party image host at runtime.

## Technology

- Angular 20, TypeScript, RxJS
- Node.js, Express, Zod
- Prisma 6 and SQLite for local development
- Official `@modelcontextprotocol/sdk`
- JWT bearer authentication

## Prerequisites

- Node.js 20 or newer
- npm 10 or newer

## Windows setup

```powershell
Set-Location "C:\Users\lovel\Downloads\Telegram Desktop\TWIGGY GENIE\FoodPoint-main"
npm install
Copy-Item .env.example .env
npx prisma generate
npx prisma migrate dev --name init
npm run db:seed
```

## Run

Start the API:

```powershell
npm run server:start
```

Start the Angular frontend in another terminal:

```powershell
npm start
```

Open `http://localhost:4200`.

## Evaluation token

```powershell
$body = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:4000/api/eval/token" -ContentType "application/json" -Body $body
```

Use the returned `token` as `Authorization: Bearer <token>`.

## API examples

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/eval/token`
- `GET /api/restaurants`
- `GET /api/restaurants/:id/menu`
- `GET /api/cart`
- `POST /api/cart/items`
- `PATCH /api/cart/items/:dishId`
- `DELETE /api/cart/items/:dishId`
- `POST /api/orders/preview`
- `POST /api/orders/place`
- `GET /api/orders`
- `GET /api/orders/:orderId`
- `POST /api/orders/:orderId/cancel`
- `POST /api/agent/chat`
- `POST/GET/DELETE /mcp`

## MCP Inspector

Configure an MCP Streamable HTTP client with:

- URL: `http://localhost:4000/mcp`
- Transport: Streamable HTTP
- Authorization: `Bearer <evaluation token>`

Tools:

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `update_cart_item`
5. `remove_from_cart`
6. `view_cart`
7. `preview_order`
8. `place_order`
9. `track_order`
10. `cancel_order`

## Tests

```powershell
npm run test:agent
npm run test:security
npm run eval
npm run build
```

The evaluation script executes the official intents against the locally running API and writes its results to `evals/eval-report.json`. Results are run-specific; run the command again for current results. `npm run test:agent` covers context extraction, references, duplicate tool calls, provider failures, and the orchestration round limit.

The deterministic local fallback runs when `AI_API_KEY` is blank. To enable OpenRouter tool calling, set `AI_API_KEY` in the local `.env`; never put the key in source control or chat. `AI_BASE_URL` can point at an OpenAI-compatible endpoint for local mocked integration tests.

## Database

The local Prisma SQLite database is `prisma/dev.db`. Production PostgreSQL is supported by changing the Prisma datasource and `DATABASE_URL`; the migration and seed data preserve dataset IDs.

## Data and safety limits

- Dish ingredient details and cross-contamination data are not included. Empty allergen lists are unknown, not verified allergen-free. The agent reports that uncertainty and blocks order previews when explicit ingredient restrictions cannot be checked.
- Jain filtering uses the explicit `jain_friendly` dataset flag; it cannot verify onion, garlic, or root vegetables.
- Live model responses require a locally configured provider key. Unit tests use a mocked provider and do not claim a live model call was made.
- Voice, WebSocket live tracking, and group ordering are not implemented.

## Build notes

- The menu component stylesheet is 11.24 kB against Angular's 6 kB component-style warning budget (12 kB error budget). It is retained rather than split or moved into global CSS solely to silence the warning; refine it with visual regression coverage.
- `qrcode@1.5.4` provides a CommonJS entry and no ESM entry. It remains in use for order QR generation; Angular's optimization-bailout warning is expected until the QR implementation is replaced with an ESM-compatible alternative.
- The remote Poppins font import was removed from the landing page in favor of a system font stack, eliminating its CSS font-inlining budget warning.
- Deployment URLs and repository URLs require the user’s accounts and credentials.

## Verification summary

Verified on 23 December 2026:

- Angular production build: passed
- Angular component tests: 4/4 passed
- Agent unit tests: 7/7 passed
- Live security/API tests: passed
- MCP initialization and tools list: passed
- Live Render MCP initialize/tools/list: passed
- Live Render demo and normal demo-account login: passed
- Live Render CORS preflight for the Vercel frontend: passed
- Official evaluation: 40/40 passed
- Dietary violations: 0
- Allergen violations: 0
- Budget violations: 0
- Frontend production URL: `https://twiggy-genie-iota.vercel.app`
- Backend production URL: `https://twiggy-genie-api-de8l.onrender.com`
- MCP production URL: `https://twiggy-genie-api-de8l.onrender.com/mcp`

The fallback mode is active when no provider key is configured. The real OpenRouter-compatible tool-calling integration remains available through the documented environment variables.

### Production environment

Set `NODE_ENV=production`, `JWT_SECRET`, `DATABASE_URL`, and `CORS_ORIGIN` in the hosting
environment. The API exits with a configuration error when required production variables are
missing. Authentication endpoints are rate-limited, and API responses include basic security
headers. `AI_API_KEY` is optional; without it, the deterministic fallback remains available.

## Screenshots

- [Desktop Genie chat](public/screenshots/chat-desktop.png)
- [Mobile cart](public/screenshots/cart-mobile.png)

## Production deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for the Render Blueprint and setup instructions. The included free-tier service uses ephemeral SQLite storage; users, carts, conversations, and orders are not guaranteed to survive service restarts or redeploys. Use persistent storage before handling real customer data. The frontend and backend also need same-origin routing or a configured production API URL when hosted separately.

