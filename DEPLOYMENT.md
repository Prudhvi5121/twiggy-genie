# Deployment preparation

## Deployment topology

- Angular frontend: Vercel
- Express API and MCP server: Render
- Current deployment database: SQLite on the Render free instance's ephemeral filesystem

The committed `render.yaml` is a Render Blueprint for the API. It builds the project, applies
Prisma migrations, seeds the official catalog without deleting user/order data, and checks
`/api/health`.

### Deploy the API

1. Push the repository to GitHub.
2. In Render, choose **New → Blueprint** and connect `Prudhvi5121/twiggy-genie`.
3. Review the `twiggy-genie-api` service and authorize deployment.
4. After the deploy becomes live, verify `https://<render-service>.onrender.com/api/health`.
5. MCP is available at `https://<render-service>.onrender.com/mcp`.

Render will generate `JWT_SECRET` for the service. No AI provider key is needed for startup; the
agent uses its deterministic local fallback until `AI_API_KEY` is configured.

**Free-tier persistence warning:** this Blueprint stores SQLite at `/tmp/twiggy-genie.db`. The
free Render filesystem is ephemeral and the service can sleep. User accounts, carts, conversations,
and orders can be lost when the service restarts, sleeps, or redeploys. The catalog is reseeded at
startup. Do not use this configuration for durable or production customer data.

To retain application data, use a paid Render service with an attached persistent disk or move to
PostgreSQL and create/deploy provider-specific migrations. The current checked-in migrations are
SQLite migrations and must not be used against PostgreSQL.

The Angular production build calls `https://twiggy-genie-api-de8l.onrender.com` directly, while
local development keeps using the `/api` proxy in `proxy.conf.json`. The Render Blueprint restricts
CORS to `https://twiggy-genie-iota.vercel.app`; update `CORS_ORIGIN` if the production frontend
domain changes.

## Backend environment variables

Set these in the backend hosting provider:

```text
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require
JWT_SECRET=<long-random-secret>
PORT=10000
CORS_ORIGIN=https://YOUR-FRONTEND-DOMAIN
AI_PROVIDER=openrouter
AI_API_KEY=<provider-key-only-at-runtime>
AI_MODEL=openai/gpt-4o-mini
API_URL=https://YOUR-BACKEND-DOMAIN
```

Never commit a real `JWT_SECRET`, database password or AI API key.

## Prisma production change

Before PostgreSQL deployment, change `prisma/schema.prisma` from SQLite to PostgreSQL:

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

Create and deploy a PostgreSQL migration, then seed the official dataset:

```powershell
npx prisma migrate deploy
npm run db:seed
```

The existing `prisma/migrations` directory is a SQLite local-development migration and must be replaced with PostgreSQL migrations before production use.

## Render backend configuration

- Build command: `npm ci && npx prisma generate`
- Start command: `npm run db:deploy && npm run server:start`
- Health check: `/api/health`
- Node runtime: 20 or newer
- Repository root: `.`
- Blueprint: `render.yaml`

MCP public URL:

```text
https://YOUR-BACKEND-DOMAIN/mcp
```

## Vercel frontend configuration

- Framework: Angular
- Root directory: `FoodPoint-main`
- Build command: `npm run build`
- Output directory: `dist/twiggy-genie/browser`

The production API URL is set in `src/environments/environment.prod.ts`. Vercel deployments must
build from the repository after that change is merged; no Vercel API proxy is required.
