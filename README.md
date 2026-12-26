# Twiggy Genie

India AI Open — Round 2, AI Engineer (Build).

Backend food-commerce API and remote **Model Context Protocol (MCP)** server built with Node.js, Express, TypeScript, PostgreSQL (Supabase), Drizzle ORM, and `@modelcontextprotocol/sdk`.

## Setup

```bash
cd backend
npm install
cp .env.example .env   # Fill DATABASE_URL and a >=32-char JWT_SECRET
npx drizzle-kit migrate
npx tsx src/db/seed.ts
npm run build
npm start              # Listens on PORT (default 4000)
```

Optional order progression timing env vars (seconds from `orders.created_at`):

- `ORDER_STAGE_ACCEPTED_SEC` (default `15`)
- `ORDER_STAGE_PREPARING_SEC` (default `45`)
- `ORDER_STAGE_OUT_FOR_DELIVERY_SEC` (default `120`)
- `ORDER_STAGE_DELIVERED_SEC` (default `210`)

## Authentication & Eval Token

- `POST /api/auth/signup` / `POST /api/auth/login` — email/password JWT auth
- `GET /api/profile` / `PATCH /api/profile` — protected user profile
- `POST /api/eval/token` — creates a fresh isolated evaluation user and returns `{ "token": "..." }` (no login required):

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

## Remote MCP Server (`/mcp`)

- **Transport:** Stateless Streamable HTTP (`POST /mcp`, JSON responses enabled; `GET`/`DELETE` return `405`)
- **Authentication:** Per-user Bearer JWT required on every request (`Authorization: Bearer <token>`). Tokens from `POST /api/eval/token`, `POST /api/auth/signup`, and `POST /api/auth/login` all work directly.
- **Safety:**
  - All diet, allergen (alias-normalized), closed-restaurant, positive-quantity, and DB-price rules are enforced server-side inside `backend/src/services/commerce.ts`.
  - Raw restaurant `description` fields are **never** returned to REST or MCP clients (prompt-injection protection).
  - Explicit spending limits (`maxTotal`) are strict and cannot be overridden with `confirmOverBudget`.
  - Orders above **INR 2000** require additional explicit confirmation (`confirmExtra: true`).
  - **External MCP clients MUST present the `preview_order` summary and obtain explicit user approval before calling `place_order` with `confirmed: true` (and `confirmExtra: true` above INR 2000).**

### Tools Exposed

| Tool | Purpose |
|---|---|
| `search_restaurants` | Filter restaurants by city, cuisine, rating, price, diet, allergens, spice level, ETA, and open status. |
| `get_menu` | Retrieve a restaurant's menu (preserving IDs such as `R001` / `D0001`) with ETA and dietary safety checks. |
| `add_to_cart` | Add a dish (`action: "add"`), change quantity (`action: "set"`), remove a dish (`action: "remove"`), or replace cart (`action: "replace"` with `items[]`). |
| `view_cart` | View the current user's cart with trusted DB prices, ETA, budget check, and safety status. |
| `preview_order` | Validate the cart and generate an expiring, single-use `confirmationId` (supports strict optional `maxTotal`). |
| `place_order` | Place an order directly from a `preview_order` `confirmationId` with `confirmed: true` (no separate REST `/confirm` call required). |
| `track_order` | Track a single order (`orderId`) or list order history (omitting `orderId`). Automatically advances time-based statuses. |
| `cancel_order` | Cancel an order while in `PLACED`, `ACCEPTED`, or `PREPARING` status. |

### Connect with MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

1. Set transport to **Streamable HTTP**.
2. Set URL to `http://localhost:4000/mcp`.
3. Add header `Authorization: Bearer <TOKEN_FROM_/api/eval/token>`.
4. Click **Connect** and run **List Tools** / **Call Tool**.

### Connect with `@modelcontextprotocol/sdk`

```ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const client = new Client({ name: "my-client", version: "1.0.0" });
const transport = new StreamableHTTPClientTransport(
  new URL("http://localhost:4000/mcp"),
  {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  }
);
await client.connect(transport);
const { tools } = await client.listTools();
```

## Tests

```bash
cd backend
npm run build
npm run test:unit          # Fast offline unit tests
npm run test:integration   # REST & commerce integration tests (requires DB)
npm run test:mcp           # Real MCP SDK client integration tests (requires DB)
```
