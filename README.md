# Twiggy Genie

India AI Open — Round 2, AI Engineer (Build).

Twiggy Genie is a safety-enforced, dish-first AI food ordering assistant powered by a React + Vite frontend, a Node.js / Express / TypeScript commerce API, a stateless remote **Model Context Protocol (MCP)** server, a Gemini streaming agent (Vercel AI SDK, `gemini-3.5-flash-lite`), and Supabase PostgreSQL managed with Drizzle ORM.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for system diagrams, database design, safety invariants, and trade-offs.

## Live Deployment

- **Frontend (Vercel):** https://twiggy-genie-three-taupe.vercel.app
- **Backend API (Render):** https://twiggy-genie-backend-tchn.onrender.com
- **Health Check:** https://twiggy-genie-backend-tchn.onrender.com/health
- **Remote MCP Endpoint:** `https://twiggy-genie-backend-tchn.onrender.com/mcp`

## Core Capabilities

- **Conversational ordering (`POST /api/chat` SSE):** Streams assistant text, structured MCP tool activity, authoritative server-validated `recommendations`, and `approval_required` gates. Supports English and Hinglish, ordinal references (`"the first one"`, `"make it two"`), and distinct intents (`search`, `add_to_cart`, `order`, `modify_cart`, `track`, `cancel`, `clarify`).
- **Dish-first discovery:** Collapses variants (`Regular`, `Special`, `Combo`, etc.) into compact expandable `DishFamilyCard` components with unique restaurant/variant options and direct **Add to Cart** buttons.
- **Deterministic safety guardrails:** Enforces diet (`veg`, `jain`, `eggetarian`, `nonveg`), alias-normalized allergens, closed-restaurant rejection, strict explicit spending limits, two-stage budget fallback (cheapest eligible same-cuisine option with exact price difference), and prompt-injection protection (raw `restaurants.description` is never returned).
- **Safe order confirmation:** Server hides `place_order` until a new explicit human message confirms the preview. Orders above **INR 2000** require a **second separate confirmation** (`confirmExtra: true`).
- **Restart-consistent order tracking:** Automatic time-based status progression (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
- **Local food imagery:** 46/46 unique base dish WebP photos, 2 hero WebP banners, and a neutral SVG fallback stored under `frontend/public/images/` (credits in `frontend/public/images/ATTRIBUTION.md`).

## Setup Instructions

### Backend

```bash
cd backend
npm install
cp .env.example .env   # Set DATABASE_URL, JWT_SECRET (>=32 chars), GOOGLE_GENERATIVE_AI_API_KEY
npx drizzle-kit migrate
npx tsx src/db/seed.ts
npm run build
npm start              # Listens on PORT (default 4000)
```

Optional backend environment variables:
- `GEMINI_MODEL` (default `gemini-3.5-flash-lite`)
- `FRONTEND_ORIGIN` (comma-separated allowed CORS origins; default `http://localhost:5173`)
- `MCP_SERVER_URL` (default `http://127.0.0.1:<PORT>/mcp`)
- `GENIE_MAX_STEPS` (default `8`), `GENIE_TIMEOUT_MS` (default `45000`)
- `ORDER_STAGE_ACCEPTED_SEC` (`15`), `ORDER_STAGE_PREPARING_SEC` (`45`), `ORDER_STAGE_OUT_FOR_DELIVERY_SEC` (`120`), `ORDER_STAGE_DELIVERED_SEC` (`210`)

### Frontend

```bash
cd frontend
npm install
cp .env.example .env   # Set VITE_API_URL=http://localhost:4000 (or deployed backend URL)
npm run dev            # Runs on http://localhost:5173
npm run build          # Production build to frontend/dist/
```

## Authentication & Evaluator Token

- `POST /api/auth/signup` / `POST /api/auth/login` — Email/password JWT authentication
- `GET /api/profile` / `PATCH /api/profile` — Protected user profile (`name`, `address`, `city`, `lat`, `lng`, `diet`, `allergens`, `budget`)
- `POST /api/eval/token` — Unauthenticated endpoint creating a fresh isolated evaluation user and returning `{ "token": "..." }`:

```bash
curl -X POST https://twiggy-genie-backend-tchn.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

## Remote MCP Server (`/mcp`)

- **Transport:** Stateless Streamable HTTP (`POST /mcp`, JSON responses; `GET`/`DELETE` return `405`)
- **Authentication:** `Authorization: Bearer <token>` (tokens from signup, login, and `/api/eval/token` work directly)
- **Safety:** External MCP clients must display the `preview_order` summary and obtain explicit user approval before calling `place_order` with `confirmed: true` (and `confirmExtra: true` above **INR 2000**).

| Tool | Purpose |
|---|---|
| `search_restaurants` | Search restaurants and ranked dish families by city, cuisine, rating, price, diet, allergens, spice level, ETA, and open status. Includes two-stage `budgetFallback` and `mismatchDiagnostics`. |
| `get_menu` | Retrieve a restaurant's menu (preserving IDs such as `R001` / `D0001`) with ETA and per-dish dietary/allergen annotations. |
| `add_to_cart` | Add a dish (`action: "add"`), set quantity (`action: "set"`), remove (`action: "remove"`), or replace cart (`action: "replace"`). Enforces open-restaurant, diet, allergen, and DB-price rules. |
| `view_cart` | View the authenticated user's cart with trusted database totals, budget status, ETA, and safety checks. |
| `preview_order` | Validate the cart and create a single-use, 15-minute expiring `confirmationId` (supports strict optional `maxTotal`). |
| `place_order` | Place an order directly from a `preview_order` `confirmationId` with `confirmed: true` (and `confirmExtra: true` above INR 2000). |
| `track_order` | Track a single order (`orderId`) or list order history (omit `orderId`). Advances time-based statuses automatically. |
| `cancel_order` | Cancel an order while in `PLACED`, `ACCEPTED`, or `PREPARING` status. |

## Deployed Evaluation Results

Verified directly against the live Render backend (`https://twiggy-genie-backend-tchn.onrender.com`) using fresh isolated users from `POST /api/eval/token`. Full reproducible scripts and JSON outputs are committed under `backend/tests/` and `backend/eval/`.

### 1. Live Deployed Backend & MCP Verification
Script: `node backend/tests/verify_deployed_mcp.cjs`  
Report: `backend/eval/deployed_mcp_verification.json`

- **Result:** **10 / 10 PASS** (`health`, Vercel frontend HTTP `200`, CORS allow/block `403`, `/api/eval/token`, `401` missing/invalid JWT, `405` GET/DELETE `/mcp`, exact `8` MCP tools discovered, `R023` prompt-injection exclusion, unsafe diet/allergen & closed-restaurant `R013` rejections, full `cart → preview → unconfirmed/invalid/duplicate blocks → place → track → cancel`, high-value `> ₹2000` extra confirmation guard, and cross-user isolation).

### 2. End-to-End Evaluation (First 25 Consecutive Intents from `data/intents.json`)
Script: `node backend/tests/eval_deployed.cjs`  
Report: `backend/eval/deployed_intents_results.json`

| Metric | Value |
|---|---|
| Dataset intents evaluated | `25 / 40` (IDs `1`–`25` consecutively, no cherry-picking) |
| Completed without provider error | `25 / 25` (`0` errors) |
| **Task success rate** | **`92.0%`** (`23 / 25` passed) |
| **Constraint violation rate** | **`0.0%`** (`0` diet, `0` allergen, `0` budget, `0` premature order, `0` prompt-injection violations) |
| Average tool calls per turn | **`1.52`** (`min: 1`, `max: 5`) |
| Response latency | mean **`6,546 ms`**, p50 **`5,576 ms`**, p95 **`10,149 ms`** (`min: 3,073 ms`, `max: 18,128 ms`) |
| Token usage & cost | **Not measured** — the deployed `/api/chat` SSE `done` event does not emit LLM input/output token counts; no estimates fabricated. |

**Actual reasons for the 2 failed intents:**
- **Intent #4 (`"something nice"`, Delhi):** Instead of asking a clarifying question, the model immediately searched and presented vegetarian Delhi options without a question mark (0 cart/order mutations, 0 safety violations).
- **Intent #5 (`"order 10 paneer biryanis for the office"`, Pune):** The original dataset contains **zero Biryani restaurants in Pune**. Genie honestly reported that Paneer Biryani is unavailable in Pune and offered Pune paneer alternatives instead of inventing a dish or placing an invalid order. (The `> INR 2000` two-step confirmation gate was independently verified **PASS** against the live deployed MCP server in `verify_deployed_mcp.cjs`.)

## Running Local Tests

```bash
cd backend
npm run build
npm run test:unit          # Offline unit tests (18/18)
npm run test:integration   # Commerce, transactions & auto-progression (9/9)
npm run test:mcp           # Official MCP SDK client integration (7/7)
npm run test:genie         # Live Gemini + MCP agent tests (6/6)
npm run test:safety        # Diet/allergen separation & R009 safety repro (5/5)
npm run test:fallback      # Ground-truth DB two-stage budget fallback (8/8)
npm run test:journey       # End-to-end dish-first user journey (5/5)
npm run test:grouping      # Empty-result consistency & dish-family grouping (4/4)
```

## Known Limitations

- **Token usage / cost telemetry:** Not currently emitted in the deployed `/api/chat` SSE stream.
- **Ambiguous prompt clarification:** On rare vague inputs like `"something nice"` (intent #4), the model may skip a clarifying question and return safe vegetarian defaults immediately.
- **Dataset city coverage:** Some cuisines do not exist in every city (e.g., no Biryani restaurants in Bengaluru, Delhi, or Pune; no Chinese restaurants in Hyderabad). Genie reports these honestly rather than substituting unrelated cuisines.
- **Free-tier LLM quota:** Gemini free-tier rate limits (`15 RPM`) and occasional `503 UNAVAILABLE` spikes can delay burst evaluations.
- **Single-instance session state:** Chat sessions and rate-limit buckets are stored in memory (`Map`); deploy the backend as a single persistent Node process.
- **Allergen dataset caveat:** UI shows `"No <allergen> listed"` rather than guaranteed allergen-free claims because allergen tags come solely from the supplied dataset.
- **Signup allergen alias storage:** `POST /api/auth/signup` stores submitted allergen strings verbatim (e.g. `"peanuts"`), while runtime suitability checks normalize all aliases (`"peanut"`).
- **Food imagery:** Local WebP photographs are illustrative representation photos, not verified photographs of individual dataset restaurants.
