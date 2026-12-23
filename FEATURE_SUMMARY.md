# Twiggy Genie Feature Summary

## Implemented

- Angular chat-first food ordering interface
- JWT registration, login, demo login and evaluation tokens
- Restaurant discovery with city, cuisine, diet, price and rating filters
- 3,000-dish local dataset
- Natural-language constraints and follow-up dish references
- Persistent authenticated conversations
- Shared REST/MCP commerce operations
- Cart quantity update and removal
- Price, fee and tax calculations
- Preview-before-place order confirmation
- Single-use confirmation IDs and cart snapshot protection
- Order history and lifecycle status
- Jain, vegetarian, allergen and budget guardrails
- MCP Streamable HTTP tools
- Local deterministic fallback with optional OpenRouter-compatible provider
- Responsive desktop and mobile navigation
- Local curated food photography with fallback handling
- Structured food recommendation cards and meal-first filtering
- Small-screen cart drawer and stale-session recovery
- Production CORS support for the Vercel frontend

## Explicit limitations

- No live payment processing
- No real restaurant delivery tracking
- Order lifecycle is server-simulated
- Ingredient recipes and cross-contamination are not documented
- Voice, WebSocket tracking and group ordering are not implemented
- External AI responses require a provider key
- Free-tier Render SQLite is ephemeral; durable storage requires a paid persistent disk or managed PostgreSQL
