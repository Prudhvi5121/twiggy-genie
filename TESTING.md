# Twiggy Genie Testing Summary

## Verified commands

| Check | Result |
|---|---|
| `npm run build` | Passed |
| `npm test -- --watch=false --browsers=ChromeHeadless` | 4/4 passed |
| `npm run test:agent` | 7/7 passed |
| `npm run test:security` | Passed |
| `npm run eval` | 40/40 passed |

## Live API verification

- Health endpoint: passed
- JWT demo authentication: passed
- Evaluation-token authentication: passed
- Diet guardrail: passed
- Allergen guardrail: passed
- Cart update and remove: passed
- Order confirmation reuse protection: passed
- Persistent conversation restrictions: passed
- Request-ID deduplication: passed
- Conversational quantity and preview/order confirmation: passed
- Unknown ingredient restriction blocking: passed
- MCP initialization: passed
- MCP tools discovery: passed
- Live Render MCP initialize/tools/list: passed
- Live Render demo endpoint and normal demo credentials login: passed
- Live Render CORS preflight for the Vercel origin: passed
- Production security headers and authentication rate limiter: implemented; require deployed verification
- Production dependency audit: 25 production dependency findings reported by npm; force upgrades are not applied automatically

## Production persistence

The live Render Blueprint currently uses SQLite under `/tmp`; it is ephemeral on the free tier.
Data can be lost across restarts or redeploys. Durable production use requires a paid persistent
disk or migration to managed PostgreSQL.

## Evaluation

The official evaluator recorded:

- Total intents: 40
- Successful tasks: 40
- Dietary violations: 0
- Allergen violations: 0
- Budget violations: 0
- Average tool calls: 3.45
- Average latency: depends on isolated API environment
- Mode: deterministic fallback without an AI provider key

## MCP limitations

Live external-model behavior requires `AI_API_KEY`. The fallback is deterministic and uses the local commerce tools. No provider key was available during final verification.

## Dataset and safety limitations

The official dataset does not include ingredient-level recipes or cross-contamination evidence. Allergen lists and free-from claims are not treated as medical certification. Jain matches use the explicit `jainFriendly` dataset field only.
