# Twiggy Genie

Conversational food ordering powered by Gemini, MCP, and server-side safety checks.

**Live App:** [twiggy-genie-three-taupe.vercel.app](https://twiggy-genie-three-taupe.vercel.app) · **API:** [twiggy-genie-backend-tchn.onrender.com](https://twiggy-genie-backend-tchn.onrender.com/health) · **MCP Endpoint:** `https://twiggy-genie-backend-tchn.onrender.com/mcp`

![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?style=flat-square&logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white)
![Drizzle ORM](https://img.shields.io/badge/Drizzle_ORM-C5F74F?style=flat-square&logo=drizzle&logoColor=black)
![Gemini](https://img.shields.io/badge/Gemini-3.5_Flash_Lite-4285F4?style=flat-square&logo=googlegemini&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-Streamable_HTTP-E85D32?style=flat-square)
![Vercel AI SDK](https://img.shields.io/badge/Vercel_AI_SDK-000000?style=flat-square&logo=vercel&logoColor=white)
![Vercel](https://img.shields.io/badge/Deployed_on-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)
![Render](https://img.shields.io/badge/Deployed_on-Render-46E3B7?style=flat-square&logo=render&logoColor=black)

---

## About the Project

Twiggy Genie is a full-stack AI food ordering app built for India AI Open — Round 2 (AI Engineer Build). Users can chat in English or Hinglish to find dishes, compare options across cuisines, add items to a live cart, place orders with explicit approval, and track delivery status. All menu data, prices, dietary rules, and order confirmations are enforced on the backend through shared commerce services and a stateless remote MCP server.

## Features

- Natural-language chat ordering over SSE (`POST /api/chat`) in English and Hinglish
- Grouped dish-family cards with real variant/restaurant options and direct **Add to Cart**
- Manual restaurant browsing, search, and menu filtering alongside the AI workspace
- Per-user JWT auth and profile settings (city, address, coordinates, diet, allergies, budget)
- Server-side enforcement for `veg`, `jain`, `eggetarian`, and `nonveg` diets plus allergen aliases
- Strict explicit spending limits with two-stage same-cuisine budget fallback
- Single-use expiring order previews with explicit confirmation (double confirmation above ₹2000)
- Restart-consistent, time-based order tracking and cancellation before dispatch
- Prompt-injection protection (raw restaurant descriptions are never exposed)
- Responsive desktop and mobile layout with local WebP food images (`frontend/public/images/ATTRIBUTION.md`)

## Architecture

```mermaid
flowchart LR
    U["Browser"] --> FE["Frontend (Vercel)<br/>React + Vite"]
    FE -->|"REST + SSE (JWT)"| BE["Backend API (Render)<br/>Express + TypeScript"]
    BE -->|"Streamable HTTP /mcp"| MCP["Stateless MCP Server"]
    BE -->|"Tool calling"| GEM["Gemini API"]
    MCP --> SVC["Shared Commerce & Safety Layer"]
    BE --> SVC
    SVC --> DB["Supabase PostgreSQL<br/>(Drizzle ORM)"]
    EXT["External MCP Clients"] -->|"POST /api/eval/token"| BE
    EXT -->|"POST /mcp (Bearer JWT)"| MCP
```

Both REST endpoints and MCP tools share the same service layer (`backend/src/services/commerce.ts`). Genie talks to the backend exclusively through `/mcp` using the user's Bearer JWT, never writing to PostgreSQL directly. For database tables, confirmation gating, constraint scoping, and trade-offs, see [ARCHITECTURE.md](./ARCHITECTURE.md).

## MCP Tools

Endpoint: `POST https://twiggy-genie-backend-tchn.onrender.com/mcp` (stateless Streamable HTTP, Bearer JWT required; `GET`/`DELETE` return `405`).

| Tool | Purpose |
|---|---|
| `search_restaurants` | Search open restaurants and ranked dish families with diet, allergen, budget, spice, and ETA filters plus `budgetFallback` diagnostics. |
| `get_menu` | Fetch a restaurant's menu (preserving IDs like `R001` and `D0001`) with ETA and dietary safety checks. |
| `add_to_cart` | Add a dish, set quantity, remove an item, or replace the cart using trusted DB prices. |
| `view_cart` | Return the current user's cart, totals, ETA, budget status, and safety checks. |
| `preview_order` | Validate the cart and issue a single-use, 15-minute expiring `confirmationId`. |
| `place_order` | Place an order directly from `preview_order` with `confirmed: true` (`confirmExtra: true` above ₹2000). |
| `track_order` | Track one order by `orderId` or list order history; advances time-based statuses automatically. |
| `cancel_order` | Cancel an order while status is `PLACED`, `ACCEPTED`, or `PREPARING`. |

## Evaluation Results

Tested directly against the live Render backend using isolated users from `POST /api/eval/token`. Scripts and raw JSON reports are saved in `backend/tests/` and `backend/eval/`.

| Metric | Result |
|---|---|
| Live deployed MCP & security checks | **10 / 10 passed** (`verify_deployed_mcp.cjs`) |
| `data/intents.json` intents evaluated | **25 / 40** (IDs `1`–`25`, consecutive, no cherry-picking) |
| Task success rate | **92%** (`23 / 25` passed, `0` provider errors) |
| Observed constraint violation rate | **0%** (no diet, allergen, budget, premature-order, or injection violations) |
| Average tool calls per turn | **1.52** (`min: 1`, `max: 5`) |
| Median latency (p50) | **5.58s** (mean `6.55s`, p95 `10.15s`) |
| Token usage & cost | Not measured (deployed SSE `done` event does not emit token counts) |

**Evaluation notes and limitations:**
- **Intent #4 (`"something nice"`, Delhi):** Returned safe vegetarian defaults instead of asking a clarifying question (no cart/order mutations, no constraint violations).
- **Intent #5 (`"order 10 paneer biryanis for the office"`, Pune):** The original dataset has zero Biryani restaurants in Pune. Genie honestly reported it unavailable instead of inventing a dish; the `> ₹2000` extra confirmation gate passed separately in live MCP tests.
- Reports are saved in `backend/eval/deployed_mcp_verification.json` and `backend/eval/deployed_intents_results.json`.

## Local Setup

### Backend

```bash
cd backend
npm install
cp .env.example .env
# Fill DATABASE_URL, JWT_SECRET (at least 32 chars), and GOOGLE_GENERATIVE_AI_API_KEY
npx drizzle-kit migrate
npx tsx src/db/seed.ts
npm run build
npm start
```

### Frontend

```bash
cd frontend
npm install
cp .env.example .env
# Set VITE_API_URL=http://localhost:4000
npm run dev
```

Frontend runs at `http://localhost:5173`; backend runs at `http://localhost:4000`.

## Environment Variables

**`backend/.env.example`**

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST:PORT/DATABASE
JWT_SECRET=replace-with-a-random-secret-at-least-32-characters-long
GOOGLE_GENERATIVE_AI_API_KEY=your-gemini-api-key
# Optional
GEMINI_MODEL=gemini-3.5-flash-lite
FRONTEND_ORIGIN=http://localhost:5173
MCP_SERVER_URL=http://127.0.0.1:4000/mcp
GENIE_MAX_STEPS=8
GENIE_TIMEOUT_MS=45000
ORDER_STAGE_ACCEPTED_SEC=15
ORDER_STAGE_PREPARING_SEC=45
ORDER_STAGE_OUT_FOR_DELIVERY_SEC=120
ORDER_STAGE_DELIVERED_SEC=210
```

**`frontend/.env.example`**

```env
VITE_API_URL=http://localhost:4000
```

## Testing and Evaluator Access

### Evaluator Token & MCP Connection

Create an isolated evaluation user without logging in:

```bash
curl -X POST https://twiggy-genie-backend-tchn.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Use the returned `{ "token": "..." }` as `Authorization: Bearer <token>` on `/mcp` or REST routes. In the web UI, sign up with any test email and password to try chat, cart, orders, and profile settings.

### Test Commands

```bash
cd backend
npm run build
npm run test:unit          # Offline unit tests
npm run test:integration   # Commerce, transactions, and auto-progression
npm run test:mcp           # Official MCP SDK client tests
npm run test:genie         # Live Gemini + MCP agent tests
npm run test:safety        # Diet/allergen separation and R009 safety repro
npm run test:fallback      # Two-stage budget fallback against DB ground truth
npm run test:journey       # End-to-end dish-first user journey
npm run test:grouping      # Empty-result guard and dish-family grouping

# Live deployed checks
node tests/verify_deployed_mcp.cjs
node tests/eval_deployed.cjs
```

## Feature Status and Known Limitations

- **Status:** Auth, profile, restaurant/menu discovery, live cart, order preview/confirmation, automatic order tracking, cancellation, all 8 MCP tools, `/api/eval/token`, and Gemini SSE chat are implemented and deployed.
- **No token telemetry:** `/api/chat` does not emit input/output token counts, so exact LLM cost is not tracked.
- **Vague prompts:** On very open-ended inputs like `"something nice"`, Gemini occasionally returns safe defaults instead of asking a clarifying question.
- **Dataset coverage:** Some cuisines are absent in certain cities (for example, no Biryani in Bengaluru/Delhi/Pune and no Chinese in Hyderabad).
- **Gemini free-tier limits:** `15 RPM` quota and occasional `503` spikes can slow burst traffic.
- **In-memory session state:** Chat sessions and rate-limit counters live in memory (`Map`), so the backend expects a single persistent Node instance.
- **Allergen & image caveats:** Allergen labels reflect the supplied dataset (`"No <allergen> listed"`, not guaranteed allergen-free). Local WebP food photos are illustrative only.
- **Signup allergen casing:** `POST /api/auth/signup` stores submitted aliases verbatim (e.g., `"peanuts"`); runtime checks always normalize them.

## AI Usage

I used AI coding assistance throughout development to help implement backend routes, Drizzle schemas, the MCP server, the Gemini agent, React components, image attribution scripts, automated tests, and documentation drafts. I reviewed the generated code and safety logic, ran the local and deployed test suites, checked the app manually in the browser, and handled the Render, Vercel, and Supabase setup and deployment myself.

## Future Improvements

- Persist chat sessions and rate-limit state in Redis or PostgreSQL for multi-instance scaling.
- Emit Gemini input/output token usage in `/api/chat` metrics and add retry handling for `503` responses.
- Add server-side clarification gating for vague prompts with no dish or cuisine specified.
- Normalize allergen aliases on write during signup and profile updates.
