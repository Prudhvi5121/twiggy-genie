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
- Eight MCP tools on `/mcp`
- Agent chat endpoint with real tool calls and visible traces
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
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

## Tests

```powershell
npm run test:security
npm run eval
npm run build
```

## Evaluation result

The result is generated at [evals/eval-report.json](evals/eval-report.json).

The latest local run executed 25 official intents:

- 25 successful
- 0 failed
- 100% task success
- 0 dietary violations
- 0 allergen violations
- 0 budget violations
- 1.36 average tool calls
- 331.28 ms average latency
- $0 estimated external model cost

The local agent uses actual commerce/MCP services and real dataset operations. It does not require or fabricate a paid AI-provider response. An external OpenAI-compatible provider can be added through environment variables, but is not required to execute the implemented commerce flow.

## Database

The local Prisma SQLite database is `prisma/dev.db`. Production PostgreSQL is supported by changing the Prisma datasource and `DATABASE_URL`; the migration and seed data preserve dataset IDs.

## Known limitations

- The local agent is rule/tool orchestrated rather than a continuously streamed provider-model tool loop.
- Voice, WebSocket live tracking, and group ordering are not implemented.
- Deployment URLs and repository URLs require the user’s accounts and credentials.

## Production deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for the verified deployment configuration. Deployment is not automatic and requires a hosted PostgreSQL database plus separately configured frontend and backend URLs.

