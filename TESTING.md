# Twiggy Genie Testing Summary

## Verified commands

| Check | Result |
|---|---|
| `npm run build` | Passed |
| `npm test -- --watch=false --browsers=ChromeHeadless` | 2/2 passed |
| `npm run test:agent` | 6/6 passed |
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

## Evaluation

The official evaluator recorded:

- Total intents: 40
- Successful tasks: 40
- Dietary violations: 0
- Allergen violations: 0
- Budget violations: 0
- Average tool calls: 3.45
- Average latency: 332.15 ms
- Mode: deterministic fallback without an AI provider key

## MCP limitations

Live external-model behavior requires `AI_API_KEY`. The fallback is deterministic and uses the local commerce tools. No provider key was available during final verification.

## Dataset and safety limitations

The official dataset does not include ingredient-level recipes or cross-contamination evidence. Allergen lists and free-from claims are not treated as medical certification. Jain matches use the explicit `jainFriendly` dataset field only.
