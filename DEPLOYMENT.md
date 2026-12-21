# Deployment preparation

## Deployment topology

- Angular frontend: Vercel
- Express API and MCP server: Render or another Node.js HTTPS host
- Database: Neon or Supabase PostgreSQL

The frontend calls `/api/*` and `/mcp`; therefore, public production hosting must route those paths to the backend or the frontend must use an environment-backed absolute API URL.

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

- Build command: `npm install && npx prisma generate`
- Start command: `npm run server:start`
- Health check: `/api/health`
- Node runtime: 20 or newer
- Deploy the project subdirectory `FoodPoint-main`

MCP public URL:

```text
https://YOUR-BACKEND-DOMAIN/mcp
```

## Vercel frontend configuration

- Framework: Angular
- Root directory: `FoodPoint-main`
- Build command: `npm run build`
- Output directory: `dist/foodpoint/browser`

Configure an API reverse proxy or change the Angular API calls to use `environment.apiUrl`. The current source uses same-origin `/api` paths and is intentionally compatible with the local `proxy.conf.json`.
