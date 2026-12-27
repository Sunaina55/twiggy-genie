# Twiggy Genie

A conversational food ordering web app built with Gemini, MCP, and server-side safety checks.

Live App: [twiggy-genie-three-taupe.vercel.app](https://twiggy-genie-three-taupe.vercel.app)
API Health: [twiggy-genie-backend-tchn.onrender.com/health](https://twiggy-genie-backend-tchn.onrender.com/health)
MCP Endpoint: `https://twiggy-genie-backend-tchn.onrender.com/mcp`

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

## About

Twiggy Genie lets users order food through natural English or Hinglish chat, compare grouped dish options across cuisines, manage a live cart, and track deliveries. Dietary restrictions, allergen exclusions, spending limits, and order confirmations are enforced on the backend through shared services and a remote MCP server. The Gemini agent acts only through MCP tools and never writes to PostgreSQL directly.

## Features

- Streaming English and Hinglish chat ordering via SSE (`POST /api/chat`)
- Grouped dish-family cards with real variants, prices, ETAs, and direct Add to Cart
- Manual restaurant search and menu browsing alongside the AI chat workspace
- JWT authentication and profile preferences for city, address, diet, allergens, and budget
- Server-side checks for `veg`, `jain`, `eggetarian`, `nonveg`, allergen aliases, and strict budgets
- Order preview with explicit confirmation and a second confirmation step above INR 2000
- Automatic time-based order tracking, order history, and cancellation before dispatch
- Prompt-injection filtering that never exposes raw restaurant descriptions

## Architecture

```mermaid
flowchart LR
    U["Browser"] --> FE["Frontend (Vercel)<br/>React + Vite"]
    FE -->|"REST + SSE (JWT)"| BE["Backend (Render)<br/>Express + TypeScript"]
    BE -->|"Streamable HTTP /mcp"| MCP["Stateless MCP Server"]
    BE -->|"Tool calling"| GEM["Gemini API"]
    MCP --> SVC["Shared Commerce Layer"]
    BE --> SVC
    SVC --> DB["Supabase PostgreSQL<br/>(Drizzle ORM)"]
    EXT["External MCP Clients"] -->|"POST /api/eval/token"| BE
    EXT -->|"POST /mcp (Bearer JWT)"| MCP
```

Both REST routes and MCP tools call `backend/src/services/commerce.ts`. See [ARCHITECTURE.md](./ARCHITECTURE.md) for schema details, safety gating, constraint handling, and trade-offs.

## MCP Tools

Endpoint: `POST https://twiggy-genie-backend-tchn.onrender.com/mcp` (Bearer JWT required; `GET` and `DELETE` return `405`).

| Tool | Purpose |
|---|---|
| `search_restaurants` | Search open restaurants and ranked dish families with diet, allergen, budget, spice, ETA, and fallback filters |
| `get_menu` | Fetch a restaurant menu (`R001`, `D0001` IDs preserved) with ETA and dietary safety checks |
| `add_to_cart` | Add a dish, set quantity, remove an item, or replace the cart using database prices |
| `view_cart` | View the current cart, totals, ETA, budget status, and safety checks |
| `preview_order` | Validate the cart and issue a single-use, 15-minute expiring `confirmationId` |
| `place_order` | Place an order from a preview with `confirmed: true` (`confirmExtra: true` above INR 2000) |
| `track_order` | Track one order by `orderId` or list order history with automatic status updates |
| `cancel_order` | Cancel an order in `PLACED`, `ACCEPTED`, or `PREPARING` status |

## Evaluation Results

Run against the deployed Render backend using isolated users from `POST /api/eval/token`. Raw reports live in `backend/eval/`.

| Metric | Result |
|---|---|
| Deployed MCP and security checks | 10 / 10 passed (`deployed_mcp_verification.json`) |
| `data/intents.json` evaluated | 25 / 40 (consecutive IDs 1 to 25) |
| Task success rate | 92% (23 / 25 passed, 0 provider errors) |
| Observed constraint violation rate | 0% (diet, allergen, budget, premature order, injection) |
| Average tool calls per turn | 1.52 (min 1, max 5) |
| Median latency (p50) | 5.58s (mean 6.55s, p95 10.15s) |
| Token usage and cost | Not measured (SSE `done` event does not emit token counts) |

The two failed intents were intent #4 (`"something nice"`, Delhi), which returned safe vegetarian options instead of asking a clarifying question, and intent #5 (`"order 10 paneer biryanis for the office"`, Pune), which honestly reported that Pune has zero Biryani restaurants in the original dataset. The over-INR-2000 extra confirmation guard passed in the live MCP suite.

## Local Setup

Backend:

```bash
cd backend
npm install
cp .env.example .env
npx drizzle-kit migrate
npx tsx src/db/seed.ts
npm run build
npm start
```

Frontend:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Local defaults: frontend at `http://localhost:5173`, backend at `http://localhost:4000`.

## Environment Variables

`backend/.env.example`:

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST:PORT/DATABASE
JWT_SECRET=replace-with-a-random-secret-at-least-32-characters-long
GOOGLE_GENERATIVE_AI_API_KEY=your-gemini-api-key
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

`frontend/.env.example`:

```env
VITE_API_URL=http://localhost:4000
```

## Testing and Access

In the web app, sign up with any email and password to test chat, cart, orders, and profile settings. For MCP or API evaluation without creating a login account, request an isolated token:

```bash
curl -X POST https://twiggy-genie-backend-tchn.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Pass the returned token as `Authorization: Bearer <token>`.

```bash
cd backend
npm run build
npm run test:unit
npm run test:integration
npm run test:mcp
npm run test:genie
npm run test:safety
npm run test:fallback
npm run test:journey
npm run test:grouping
node tests/verify_deployed_mcp.cjs
node tests/eval_deployed.cjs
```

## Status and Known Limitations

Auth, profiles, restaurant/menu browsing, live cart, order previews/confirmations, automatic tracking, cancellation, all 8 MCP tools, `/api/eval/token`, and Gemini SSE chat are implemented and deployed.

- Token usage and cost are not emitted by `/api/chat`.
- Very vague prompts like `"something nice"` can return safe defaults instead of a clarifying question.
- Some cuisines do not exist in every city in the supplied dataset (no Biryani in Bengaluru, Delhi, or Pune; no Chinese in Hyderabad).
- Gemini free-tier rate limits (`15 RPM`) and occasional `503` spikes can slow burst traffic.
- Chat sessions and rate limits are stored in memory, so the backend expects a single persistent Node instance.
- Allergen tags come from the dataset (`"No <allergen> listed"`, not guaranteed allergen-free), and food images are illustrative local WebP assets (credits in `frontend/public/images/ATTRIBUTION.md`).
- `POST /api/auth/signup` stores submitted allergen strings verbatim (e.g., `"peanuts"`); runtime checks normalize aliases.

## AI Usage

AI coding tools assisted with backend routes, Drizzle schemas, MCP server setup, the Gemini agent, React components, image attribution scripts, automated tests, and documentation drafts. I reviewed the code and safety logic, ran local and deployed tests, checked the app manually in the browser, and handled Render, Vercel, and Supabase deployment.

## Contact

- LinkedIn: `[https://www.linkedin.com/in/sakshi-b77816388/]`
- Email: `[sakshi.student.che24@itbhu.ac.in]`

Feedback, suggestions, and ideas for improvement are always welcome.
