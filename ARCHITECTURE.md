# Twiggy Genie — System Architecture

Twiggy Genie is a safety-enforced, AI-native food ordering assistant built for India AI Open — Round 2 (AI Engineer Build). It combines a React + Vite frontend, a Node.js/Express/TypeScript commerce API, a stateless remote **Model Context Protocol (MCP)** server, a Gemini-powered streaming agent (Vercel AI SDK), and Supabase PostgreSQL managed with Drizzle ORM.

## Live Deployment Topology

```mermaid
flowchart LR
    U["User Browser"] --> FE["Frontend (Vercel)<br/>React 19 + Vite + Tailwind v4"]
    FE -->|"HTTPS REST + SSE<br/>Bearer JWT"| BE["Backend API (Render)<br/>Express 5 + TypeScript"]
    BE -->|"Streamable HTTP /mcp<br/>Per-user Bearer JWT"| MCP["Stateless MCP Server<br/>@modelcontextprotocol/sdk"]
    BE -->|"Streaming tool calling"| GEM["Gemini API<br/>gemini-3.5-flash-lite"]
    MCP --> SVC["Shared Commerce & Safety Layer<br/>services/commerce.ts"]
    BE --> SVC
    SVC --> DB["Supabase PostgreSQL<br/>Drizzle ORM"]
    EXT["External MCP Clients / Evaluators"] -->|"POST /api/eval/token"| BE
    EXT -->|"POST /mcp (Bearer JWT)"| MCP
```

- **Frontend:** `https://twiggy-genie-three-taupe.vercel.app` (Vercel static build; `VITE_API_URL` injected at build time)
- **Backend:** `https://twiggy-genie-backend-tchn.onrender.com` (Render persistent Node.js service; `FRONTEND_ORIGIN` locked to the Vercel origin)
- **Remote MCP Endpoint:** `https://twiggy-genie-backend-tchn.onrender.com/mcp` (stateless Streamable HTTP, `POST` only with JSON responses; `GET`/`DELETE` return `405`)

## Core Subsystems

### 1. Database Schema (Supabase PostgreSQL + Drizzle ORM)
Applied across 4 non-destructive Drizzle migrations:

| Table | Purpose | Key Notes |
|---|---|---|
| `restaurants` | Catalogue of 120 restaurants (`R001`–`R120`) | Preserves original IDs; 9 closed (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`). Raw `description` column is **never** returned to REST/MCP/LLM callers. |
| `dishes` | Catalogue of 3,000 dishes (`D0001`–`D3000`) | Preserves original IDs, 46 unique base dish names, spice `0`–`5`, `veg_type`, `jain_friendly`, and `allergens[]`. |
| `users` | Registered accounts & isolated eval users | Stores bcryptjs hashes (cost 12, `null` for eval users), `diet` (`veg`/`jain`/`eggetarian`/`nonveg`), `allergens[]`, `city`, optional `lat`/`lng`, and default `budget`. |
| `carts` & `cart_items` | Per-user single-restaurant live cart | Trusted database pricing only; client prices are never accepted. |
| `order_confirmations` | Single-use expiring order previews | Stores preview snapshot, `expires_at` (15 min TTL), optional strict `explicit_max_total`, and single-use consumption inside a DB transaction. |
| `orders` & `order_items` | Order history & immutable price snapshots | `order_items` snapshots dish prices at order time; `status_history` tracks full lifecycle. |

### 2. Shared Commerce & Safety Service Layer
REST endpoints and MCP tools call the exact same functions in `backend/src/services/`:

- **`commerce.ts`:**
  - **Two-stage search (`searchRestaurants`):**
    - *Stage A:* Applies city, cuisine, dish query, diet, allergen exclusions, open status, explicit `maxPrice`, spice, and `maxEta` across the full scoped catalog **before** pagination or ranking.
    - *Stage B (`budgetFallback`):* When Stage A returns `0` matches and `maxPrice` is set, re-scans dropping **only** `maxPrice` (preserving cuisine, dish, city, diet, allergens, availability, spice, and ETA) and returns the cheapest eligible over-budget options with exact rupee differences. Never mixes over-budget options into exact matches.
  - **Dish-family grouping (`dishFamilies`):** Collapses variant suffixes (`Regular`, `Special`, `Combo`, `Large`, `Small`, `Half`, `Full`, `Mini`) into compact family groups containing real restaurant/variant options and exact counts; maximizes cuisine variety for broad searches.
  - **Transactional ordering:** `placeOrder` runs inside a PostgreSQL transaction verifying single-use unexpired `confirmationId`, live restaurant availability (`is_open`), current user diet/allergen profile, strict `explicitMaxTotal`, and `confirmExtra` above **INR 2000**. Concurrent `place_order` attempts resolve deterministically (`1×201`, remaining rejected with `409`).
- **`foodTaxonomy.ts`:** Cross-cuisine category/synonym expansion (e.g. `rice` spans South Indian, Chinese, Biryani, Healthy, North Indian), simple plural stemming, strict multi-word dish matching (preventing silent partial substitutions like `Kadai Paneer` for `paneer biryani`), and relevance-first scoring.
- **`dietary.ts`:** Alias normalization (`peanuts → peanut`, `tree nuts → tree_nut`, `soya → soy`, `prawns/shrimp → shellfish`, `milk → dairy`, `wheat → gluten`, `eggs → egg`) and deterministic `checkDishSuitability`.
- **`eta.ts`:** Haversine distance travel estimate at assumed delivery speed `25 km/h` + dish `prep_minutes`. Uses user coordinates when present, otherwise a clearly marked estimated default city center (never misrepresented as an exact address).
- **`orderProgression.ts`:** Restart-consistent, time-based status progression (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` at default `15s / 45s / 120s / 210s` from `orders.created_at`) backfilled automatically on read and cancellation checks.

### 3. Stateless Remote MCP Server (`/mcp`)
Built with `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`, stateless POST mode, JSON responses):
- Every request requires a per-user HS256 Bearer JWT (`Authorization: Bearer <token>`). Tokens from `POST /api/auth/signup`, `POST /api/auth/login`, and `POST /api/eval/token` work directly.
- Exposes the exact 8 mandatory tools with Zod v4 input and output schemas (`backend/src/mcp/schemas.ts`):
  `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- `place_order` works directly from a `preview_order` `confirmationId` with `confirmed: true` (no undocumented REST `/confirm` step required).

### 4. Genie AI Agent (`POST /api/chat` SSE)
Built with Vercel AI SDK (`ai@7.1.20` + `@ai-sdk/google@4.0.149`), defaulting to `gemini-3.5-flash-lite` (configurable via `GEMINI_MODEL`).

- Connects to the real `/mcp` endpoint over `StreamableHTTPClientTransport` using the authenticated user's Bearer JWT — never bypasses MCP to write directly to PostgreSQL.
- **SSE Events:** `meta`, `text`, `tool_call`, `tool_result`, `recommendations`, `approval_required`, `error`, `done`.
- **NLU & Constraint Scoping (`nlu.ts`, `chatStore.ts`):**
  - Supports English and Hinglish requests, chained allergen exclusions (`"without peanuts or dairy"`), ordinal follow-ups (`"the first one"`, `"make it two"`), and distinct intents (`search`, `add_to_cart`, `order`, `modify_cart`, `track`, `cancel`, `confirm`, `reject`, `clarify`).
  - Separates **persistent profile constraints** (diet, allergies, default city, default budget) from **request-specific constraints** (cuisine, dish query, explicit spending cap, spice, ETA), resetting request-specific constraints on new independent food requests to eliminate constraint leakage.
- **Single-turn deduplication:** Caches identical `search_restaurants` (`turnSearchCache`) and `add_to_cart` (`turnCartCache`) calls inside the same turn.
- **Deterministic empty-result guard (`validateOrReplaceEmptyResultReply`):** Buffers streamed text during `search_restaurants` turns and replaces any contradictory claim (e.g., claiming matches were found when `0` exist) with a truthful server-generated reply plus clickable safe follow-up suggestions.

### 5. Defense-in-Depth Safety Guards
1. **Order placement gating:** `place_order` is completely **hidden** from the LLM tool list until a **new raw human user message** passes server-side approval (`genieApproval.ts`). Above **INR 2000**, two separate affirmative human turns are required (`awaiting_initial → awaiting_extra → approved`). Model text or tool output is never accepted as approval.
2. **Recommendation-only gating:** Pure `search` turns omit `add_to_cart` and `preview_order`, ensuring recommendations never modify the cart.
3. **Cuisine & budget locks:** Server forces `args.cuisine = session.activeCuisine`, rejects wrong-cuisine `get_menu` responses (`CUISINE_MISMATCH`), and blocks `add_to_cart` on Stage B over-budget fallback dishes (`OVER_BUDGET`) until the user explicitly approves a higher budget.
4. **Prompt-injection isolation:** Raw `restaurants.description` (which contains injected instructions in `R023`, `R041`, `R058`, `R096`, `R111`, `R118`) is replaced with a structured summary (`"<cuisine> restaurant in <city>."`).
5. **User isolation & auth:** All cart, order, confirmation, chat, and MCP operations scope strictly to `req.user.id` verified from the JWT signature; client-supplied user IDs are ignored.
6. **Allergen wording:** Uses `"No <allergen> listed"` rather than guaranteed `"-free"` claims because allergen info comes solely from the dataset.

### 6. Frontend Architecture
React 19 + Vite 7 + TypeScript + Tailwind CSS v4:
- Renders assistant responses via a safe, zero-dependency `MarkdownMessage` component (no `dangerouslySetInnerHTML`).
- Populates chat recommendation cards **exclusively** from the server's authoritative `recommendations` SSE event (never raw intermediate MCP tool outputs).
- Uses compact `DishFamilyCard` components (one food photo, family name, total option count, expandable restaurant/variant options with direct **Add to Cart** buttons) and keeps raw MCP tool activity inside a compact expandable `ToolActivityList`.
- Stores 46/46 unique base dish WebP photos, 2 hero WebP banners, and a neutral SVG fallback locally under `frontend/public/images/` with attribution in `ATTRIBUTION.md`.

### 7. Known Architectural Trade-Offs
- **In-memory chat & rate-limit state:** `chatStore.ts` and `rateLimit.ts` use in-memory `Map` stores, suitable for a single persistent Node instance (Render) rather than serverless or multi-replica horizontal scaling.
- **LLM quota sensitivity:** Free-tier Gemini `15 RPM` limits and occasional `503 UNAVAILABLE` spikes can throttle concurrent evaluations.
