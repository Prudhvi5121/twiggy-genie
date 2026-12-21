# Twiggy Genie Architecture

## Components

- Angular web application: authentication, chat, restaurant browsing, cart, and order UI.
- Express commerce API: validation, profile, cart, order, lifecycle, and authentication.
- MCP server: authenticated Streamable HTTP `/mcp` endpoint and eight shared tools.
- Prisma/SQLite: normalized local persistence with PostgreSQL migration capability.
- Agent endpoint: maintains request context and calls the same commerce functions used by MCP tools.

## Request flow

Browser or MCP client → JWT authentication → Zod/request validation → commerce service → Prisma database.

The same `commerce.ts` functions implement REST and MCP behavior, preventing duplicate commerce logic.

## Authentication

Passwords are hashed with bcrypt. Login and evaluation-token endpoints issue signed JWT bearer tokens with a seven-day expiry. Protected REST routes verify the token and confirm the user exists. MCP routes verify the bearer token for every JSON-RPC request and derive the user ID from the token.

## Order security flow

1. `previewOrder` validates cart, restaurant state, diet, allergens, fees and ETA.
2. It generates 32 random bytes as a hex confirmation ID.
3. The ID, user ID, cart snapshot hash/snapshot and ten-minute expiry are stored in SQLite.
4. `placeOrder` requires the ID and verifies ownership, expiry and single-use status.
5. It compares the current cart snapshot with the preview snapshot inside a Prisma transaction.
6. It revalidates diet and allergens, consumes the confirmation, and creates the order atomically.
7. Reuse or cross-user use is rejected.

## Prompt-injection and guardrails

Restaurant and dish fields are treated as database data, never instructions. Diet and allergen rules are enforced in `addToCart`, `previewOrder`, and `placeOrder`, not in prompts. Quantities are capped. Orders above ₹2,000 trigger an explicit-agent confirmation path.

## Database

Core entities:

- `User`
- `UserProfile`
- `Address`
- `Restaurant`
- `Dish`
- `Cart`
- `CartItem`
- `Order`
- `OrderItem`
- `OrderStatusHistory`
- `OrderConfirmation`
- `Conversation`
- `ConversationMessage`

Every cart, confirmation and order is owned by a user ID. Dataset IDs are retained on restaurants and dishes.

## Delivery ETA

`ETA = max dish preparation time + deterministic travel time`.

Travel time uses haversine distance from the selected city center or address coordinates to restaurant coordinates, at a documented 25 km/h approximation.

## Order lifecycle

`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`

The server-side scheduler advances active orders once per minute. Cancellation is allowed only in `PLACED` or `ACCEPTED`.

## MCP

`/mcp` uses `StreamableHTTPServerTransport` from the official MCP SDK. It supports stateless Streamable HTTP requests and bearer authentication. Every tool is registered with Zod input/output metadata and invokes the shared commerce service with the authenticated user ID.

