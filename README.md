# Twiggy Genie

Safety-first AI food-ordering assistant built for the **India AI Open 2026 AI Engineer Build** challenge using **FastAPI**, the official **MCP Python SDK (Streamable HTTP at `/mcp`)**, **OpenRouter (`openrouter/free`)**, **Neon PostgreSQL** (production) / **SQLite** (local dev), and **React + Vite**.

See [ARCHITECTURE.md](ARCHITECTURE.md) for detailed system diagrams, database ER diagram, guardrail internals, error-handling matrix, and engineering trade-offs.

## Live Deployment

| Component | URL | Host |
| --- | --- | --- |
| **Frontend Web App** | https://twiggy-genie-app-kappa.vercel.app/ | Vercel |
| **Backend API** | https://twiggy-genie-api-e28g.onrender.com | Render |
| **Health Check** | https://twiggy-genie-api-e28g.onrender.com/health | Render |
| **Agent Status** | https://twiggy-genie-api-e28g.onrender.com/api/agent/status | Render |
| **MCP Endpoint (Streamable HTTP)** | `https://twiggy-genie-api-e28g.onrender.com/mcp` | Render |
| **Source Code** | https://github.com/Padmasree96/twiggy-genie | GitHub |

> **Important:** `HTTP 200` from `/health` and `/api/agent/status` confirms only that the backend process is running and `OPENROUTER_API_KEY` is configured. It does **not** guarantee that `openrouter/free` upstream models have remaining quota or are currently responsive.

---

## Problem Statement

Conversational food-ordering agents often fail in ways that matter in real commerce: recommending dishes that violate a user's diet or allergies, trusting fabricated prices or IDs, obeying prompt injections embedded in catalog descriptions, losing multi-turn context, or placing orders automatically without explicit human confirmation.

## Solution Overview

Twiggy Genie separates **natural-language reasoning** from **stateful commerce execution**:

1. Every commerce action is exposed through an authenticated **Streamable HTTP MCP server** mounted at `/mcp` inside the FastAPI backend.
2. The AI agent connects to `/mcp` using the official MCP Python client with the logged-in user's Bearer token — it never bypasses MCP to mutate commerce tables directly.
3. Hard safety rules (**dietary filters**, **live DB allergen checks**, **closed-restaurant blocking**, **single-restaurant cart**, **DB-only pricing**, **prompt-injection framing**, **preview-before-order**, **human approval**, and **`> ₹2,000` high-value confirmation**) are enforced on the server, not only in prompts.
4. Read-only dietary discovery uses a fast deterministic MCP path (`search_restaurants` + `get_menu`) so free-tier reasoning models never burn output tokens deciding whether to look up restaurants.

---

## Key Features

- **User profiles & authentication:** Email/password signup and login with `bcrypt` password hashing and SHA-256-hashed 7-day Bearer tokens stored in `auth_tokens`. Separate `POST /api/eval/token` endpoint issues isolated evaluation tokens.
- **Per-user isolation:** Carts, orders, confirmations, conversations, and pending approvals are strictly scoped to the authenticated user ID on both REST and MCP endpoints.
- **Dietary & allergen guardrails:** Enforces `veg`, `jain` (`veg` + `jain_friendly=True`), `eggetarian` (`veg` + `egg`), and `nonveg`, plus live allergen checks from `dish_allergens` on **both** `add_to_cart` and `place_order`. Corrupt user allergen JSON fails closed.
- **Catalog & ETA filtering:** Supports city, cuisine, rating, open status, veg type, Jain-friendly, allergen exclusion, spice range, max price, text search, and Haversine-based ETA estimation (`prep_minutes + max(5, ceil(distance_km * 4))`).
- **Explicit city override:** Naming a city in the latest message overrides the saved profile city for that request without mutating the saved profile.
- **Cart & pricing integrity:** Single-restaurant cart enforcement, closed-restaurant rejection, DB-only pricing (`₹30` delivery fee under `₹500`; free at `>= ₹500`).
- **Human-in-the-loop order approval:** `preview_order` creates a 10-minute single-use `confirmation_id` (plus a separate SHA-256-hashed `high_value_confirmation_code` strictly above `₹2,000`). Both codes are redacted from LLM tool results, direct LLM `place_order` calls are blocked, and orders are placed only through `POST /api/agent/conversations/{conversation_id}/approve`.
- **Prompt injection defense:** Restaurant/dish catalog text is framed with `UNTRUSTED_DATA_NOTICE` on MCP responses and in the system prompt so embedded instructions cannot alter addresses, bypass guardrails, or place orders.
- **Conversation memory & UI polish:** Persists `user`, `assistant`, and paired `tool_call_id` `tool` rows across the latest 4 user turns. React UI renders `**bold**` and `` `code` `` safely without `dangerouslySetInnerHTML`, displays live provider status (`OpenRouter ready` / `OpenRouter unavailable`), and surfaces MCP tool activity.

---

## Complete User Workflow

1. **Sign up or log in** via the React UI (or request an evaluation Bearer token via `POST /api/eval/token`).
2. **Discover food:** Ask for options (e.g., *"Find vegetarian restaurants in Bengaluru under ₹500."*). The backend searches matching restaurants and retrieves filtered menus via MCP, displaying up to 5 options across distinct restaurants with explicit restaurant IDs, dish IDs, prices, and prep times.
3. **Add to cart:** Reply naturally (e.g., *"Add the first dish to my cart."* or *"Add dish D2701"*). OpenRouter resolves the dish ID from persisted conversation history and calls `add_to_cart` via MCP. Server validates open status, single-restaurant rule, diet, and allergens.
4. **View or edit cart:** Ask *"Show my cart."* (calls MCP `view_cart`), or adjust/remove quantities or clear the cart in the Cart tab (`PATCH /api/cart/items/{dish_id}`, `DELETE /api/cart/items/{dish_id}`, `DELETE /api/cart`).
5. **Preview order:** Ask to preview/checkout. Agent calls MCP `preview_order`, storing a 10-minute single-use confirmation record in `agent_pending_approvals` and redacting secret codes before responding to the model.
6. **Approve or reject:** The UI displays the **Approval Card** (with an extra explicit checkbox when total `> ₹2,000`). Clicking Approve calls `POST /api/agent/conversations/{conversation_id}/approve`, which invokes MCP `place_order`. Rejecting leaves `0` orders created and clears the secrets.
7. **Track or cancel:** Track order status (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) or cancel eligible orders (`PLACED` or `ACCEPTED` only). The UI also exposes `POST /api/orders/{order_id}/advance` to step through the order lifecycle simulator.

---

## AI Agent & Tool-Calling Workflow

- **Provider & model router:** Calls OpenRouter's OpenAI-compatible Chat Completions endpoint (`POST {OPENROUTER_BASE_URL}/chat/completions`) using `OPENROUTER_MODEL=openrouter/free`. Non-free models are explicitly rejected by `get_agent_config()` to prevent accidental paid usage.
- **Deterministic read-only dietary discovery:** On dietary discovery turns (guarded by `_is_dietary_discovery_turn()` in committed `HEAD` — see [Known Gaps](#error-handling--known-limitations)), the backend executes `search_restaurants` and up to 6 `get_menu` calls directly via the authenticated MCP session and returns a clean, MCP-grounded, distinct-restaurant-first reply without consuming LLM output tokens. This path is strictly read-only and never modifies carts or orders.
- **LLM tool-calling turns:** Follow-up actions (`add_to_cart`, `view_cart`, `preview_order`, `track_order`, `cancel_order`, explicit menu-by-ID requests) go to OpenRouter with compact JSON schemas for the 8 allowed MCP tools (`max_tokens` defaults to `1024`, configurable via `OPENROUTER_MAX_TOKENS` clamped to `256`–`4096`).
- **Safety layers in the loop:**
  - `normalize_tool_arguments()` omits empty/null optional fields, safely coerces valid numeric/boolean strings, rejects invalid values, and blocks placeholder IDs (`[ID1]`, `<id>`).
  - Sequential execution order ensures `search_restaurants` runs before `get_menu` / cart / order tools; `get_menu` requires a verified `restaurant_id`.
  - Unsolicited `view_cart` during pure discovery is blocked; duplicate same-turn `search_restaurants` / `get_menu` calls are deduplicated.
  - Direct LLM `place_order` calls are blocked unconditionally.
  - Truncated responses (`finish_reason == "length"`) and empty responses with no tool calls raise explicit `HTTP 502` errors instead of claiming success.
  - Conversation loader restores paired `assistant` `tool_calls` and `tool` `tool_call_id` messages for the latest 4 user turns.

---

## MCP Architecture & Registered Tools

The official `mcp 2.3.0` Python SDK runs inside FastAPI in **stateless Streamable HTTP mode** (`streamable_http_path="/mcp"`, `stateless_http=True`), authenticated via `TwiggyTokenVerifier` against the `auth_tokens` table, with `TransportSecuritySettings` host/origin allowlists for Render, Vercel, and localhost.

| # | Exact Tool Name | Purpose |
| --- | --- | --- |
| 1 | `search_restaurants` | Filter restaurants by `city`, `cuisine`, `min_rating`, `is_open`, `query`; returns `data_trust_warning`, `count`, and `restaurants` (with `price_band`). |
| 2 | `get_menu` | Fetch restaurant details, optional Haversine ETA, and filtered dishes (`veg_type`, `jain_friendly`, `exclude_allergens`, `min_spice`, `max_spice`, `max_price`, `query`, `customer_lat`, `customer_lng`). |
| 3 | `add_to_cart` | Add a `dish_id` (`quantity` 1–50) to the authenticated user's cart using live DB pricing; enforces open restaurant, single-restaurant cart, diet, and allergens. |
| 4 | `view_cart` | Return the authenticated user's cart items, subtotal, delivery fee, grand total, and `max_prep_minutes`. |
| 5 | `preview_order` | Validate non-empty open-restaurant cart and issue a 10-minute single-use `confirmation_id` (plus `high_value_confirmation_code` when `total_amount > ₹2,000`). |
| 6 | `place_order` | Re-validate confirmation ownership/expiry/single-use, total match, open status, diet, DB allergens, and high-value code; create order and clear cart atomically. |
| 7 | `track_order` | Fetch status and line items strictly for an order owned by the authenticated user. |
| 8 | `cancel_order` | Cancel an order owned by the authenticated user if status is `PLACED` or `ACCEPTED`. |

### Connecting an External MCP Client

```python
import asyncio
from mcp import ClientSession
from mcp.client.streamable_http import create_mcp_http_client, streamable_http_client

async def main():
    token = "YOUR_BEARER_TOKEN"
    url = "https://twiggy-genie-api-e28g.onrender.com/mcp"  # or http://127.0.0.1:8000/mcp
    http_client = create_mcp_http_client(headers={"Authorization": f"Bearer {token}"})
    async with http_client:
        async with streamable_http_client(url, http_client=http_client) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                tools = await session.list_tools()
                print([t.name for t in tools.tools])

asyncio.run(main())
```

---

## Technology Stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| **Backend API** | Python 3.12, FastAPI `0.168.3`, Uvicorn `0.58.0`, Pydantic `2.14.4` | REST endpoints, request validation, CORS, ASGI lifespan management |
| **MCP Server & Client** | `mcp 2.3.0` (official Python SDK) | Authenticated Streamable HTTP tool server (`/mcp`) and in-process agent client |
| **LLM Integration** | OpenRouter (`openrouter/free`) via `httpx 0.29.0` | Free-tier OpenAI-compatible Chat Completions with tool calling |
| **Database & ORM** | SQLAlchemy `2.1.10`, `psycopg[binary]` (`>=3.2.0,<4.0.0`) | Neon PostgreSQL in production (`pool_pre_ping=True`, `pool_recycle=300`); SQLite locally |
| **Security & Auth** | `bcrypt 5.1.0`, SHA-256 (`hashlib`), `hmac.compare_digest` | Password hashing, hashed Bearer tokens, hashed confirmation codes |
| **Config** | `python-dotenv 1.2.4` | Loads local `.env` without overriding process environment variables |
| **Frontend** | React `19`, Vite `6.2`, vanilla CSS | Responsive chat workspace, safe inline Markdown, approval card, cart/orders panel |
| **Hosting** | Vercel (frontend), Render (backend + MCP), Neon (PostgreSQL) | Public HTTPS deployment with persistent managed DB |

---

## System Architecture

```mermaid
flowchart LR
  User["Browser (React + Vite on Vercel)"] -->|"HTTPS REST + Bearer"| API["FastAPI API (Render)"]
  ExtMCP["External MCP Client"] -->|"Streamable HTTP /mcp + Bearer"| MCP["MCP Server (/mcp)"]
  API -->|"REST Auth / Commerce / Approval"| DB[("Neon PostgreSQL (prod) / SQLite (local)")]
  API -->|"POST /api/agent/chat"| Agent["Agent Orchestrator (backend/agent.py)"]
  Agent -->|"Read-only Discovery & Tool Calls (Bearer)"| MCP
  Agent -->|"Chat Completions (openrouter/free)"| OR["OpenRouter API"]
  MCP --> Commerce["Commerce & Guardrails (routes_commerce.py / commerce.py)"]
  Commerce --> DB
```

---

## Project Folder Structure

```text
Twiggy-Genie/
├── .env.example                 # Safe placeholder environment variables
├── .gitignore                   # Excludes .env, *.db, node_modules, dist, venv, __pycache__
├── ARCHITECTURE.md              # Technical architecture, diagrams, trade-offs
├── README.md                    # Project overview, setup, API, status, AI usage log
├── requirements.txt             # Python dependencies (incl. psycopg[binary])
├── evaluation_report.md         # Earlier pre-OpenRouter evaluation output (see note below)
├── evaluation_results.json      # Earlier pre-OpenRouter evaluation JSON
├── backend/
│   ├── __init__.py
│   ├── main.py                  # FastAPI entrypoint, CORS, auth/eval routes, mounts /mcp
│   ├── database.py              # Engine setup (Neon PG / SQLite), safe additive migrations
│   ├── models.py                # 13 SQLAlchemy ORM models
│   ├── schemas.py               # Pydantic request/response schemas
│   ├── auth.py                  # bcrypt + SHA-256 Bearer token auth
│   ├── commerce.py              # ETA, delivery fee, dish filters, diet/allergen validators
│   ├── routes_commerce.py       # Restaurants, menu, ETA, cart CRUD, orders, lifecycle simulator
│   ├── mcp_server.py            # Streamable HTTP MCP server exposing 8 tools + host security
│   ├── agent.py                 # OpenRouter + MCP agent, deterministic discovery, approval gate
│   ├── routes_agent.py          # /api/agent/status, /chat, /conversations, /approve
│   ├── seed.py                  # Idempotent dataset importer (--require-postgres supported)
│   └── evaluate.py              # Evaluation harness (still Ollama-oriented; needs update)
└── frontend/
    ├── index.html
    ├── package.json             # React 19 + Vite 6
    ├── vite.config.js           # Dev proxy for /api and /health -> 127.0.0.1:8000
    ├── public/images/           # auth-hero.jpg, welcome-dish.jpg
    └── src/
        ├── main.jsx
        ├── App.jsx              # Main chat workspace, dynamic provider status, layout
        ├── api.js               # REST client using VITE_API_BASE_URL + sessionStorage token
        ├── constants.js
        ├── styles.css
        └── components/
            ├── AuthScreen.jsx   # Signup / login UI
            ├── ApprovalCard.jsx # Explicit order preview + high-value confirmation card
            ├── BrandLogo.jsx    # Custom SVG wordmark
            ├── Icons.jsx        # Inline SVG icons
            ├── SidePanel.jsx    # MCP tool status, cart editor, order tracking timeline
            ├── StreamingText.jsx# Safe inline Markdown (**bold**, `code`) + reveal
            └── ToolActivity.jsx # Compact expandable MCP tool call log
```

*(Note: local-only untracked files such as `.env`, `twiggy_genie.db`, and `backend/agent_backup.py` are not part of the deployed repository.)*

---

## Local Installation & Setup (Windows PowerShell)

### 1. Prerequisites
- Python 3.12+
- Node.js 18+ and `npm`
- An OpenRouter API key (`OPENROUTER_API_KEY`) for AI chat turns
- Dataset JSON files (`restaurants.json`, `dishes.json`) at `C:\Users\Admin\Downloads\twiggy_genie_v1` if seeding a fresh DB

### 2. Configure Environment Variables

```powershell
cd D:\Twiggy-Genie
Copy-Item .env.example .env
# Edit .env and set OPENROUTER_API_KEY=<your-key>
# Leave DATABASE_URL empty for local SQLite (twiggy_genie.db)
```

Never commit `.env` or paste real keys/passwords into chat or Git.

### 3. Backend Setup & Run

```powershell
pip install -r requirements.txt

# Seed local SQLite database once if twiggy_genie.db does not exist:
python -m backend.seed

# Start FastAPI + Streamable HTTP MCP server:
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

Verify locally:
```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
Invoke-RestMethod http://127.0.0.1:8000/api/agent/status
```

### 4. Frontend Setup & Run

Open a second PowerShell window:

```powershell
cd D:\Twiggy-Genie\frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` and `/health` to `http://127.0.0.1:8000` when `VITE_API_BASE_URL` is unset.

---

## Environment Variables

See [.env.example](.env.example) for the complete commented template (placeholders only, no real secrets).

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `OPENROUTER_API_KEY` | Yes (for AI chat) | *(none)* | OpenRouter API key read only on the backend. |
| `OPENROUTER_MODEL` | No | `openrouter/free` | Must remain `openrouter/free`; other values are rejected to block paid fallback. |
| `OPENROUTER_BASE_URL` | No | `https://openrouter.ai/api/v1` | OpenRouter OpenAI-compatible base URL. |
| `OPENROUTER_MAX_TOKENS` | No | `1024` | Max completion tokens per step (clamped `256`–`4096`). |
| `AGENT_MAX_TOOL_ROUNDS` | No | `4` | Max LLM/tool rounds per turn (clamped `1`–`15`). |
| `AGENT_REQUEST_TIMEOUT` | No | `240` | OpenRouter HTTP timeout in seconds (clamped `5`–`300`). |
| `TWIGGY_MCP_URL` | No | `http://127.0.0.1:8000/mcp` | Streamable HTTP MCP URL called by the agent (set to public URL on Render). |
| `MCP_ISSUER_URL` | No | `http://127.0.0.1:8000` | Issuer URL in MCP `AuthSettings`. |
| `MCP_RESOURCE_SERVER_URL` | No | `http://127.0.0.1:8000/mcp` | Resource server URL in MCP `AuthSettings`. |
| `CORS_ORIGINS` | No | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed frontend origins. |
| `DATABASE_URL` | Prod only | `sqlite:///.../twiggy_genie.db` | Neon PostgreSQL URL (`postgresql://` or `postgresql+psycopg://` with `sslmode=require`). |
| `VITE_API_BASE_URL` | Prod frontend | `""` (uses Vite proxy) | Backend origin baked into Vercel build (`https://twiggy-genie-api-e28g.onrender.com`). |

---

## Database Configuration & Production Seeding

- **Local development:** When `DATABASE_URL` is unset, `backend/database.py` defaults to `D:\Twiggy-Genie\twiggy_genie.db` (SQLite) and enables `PRAGMA foreign_keys=ON` strictly on `sqlite3` connections.
- **Production (Neon PostgreSQL):** `normalize_database_url()` converts `postgres://` and `postgresql://` to `postgresql+psycopg://` while preserving query params like `sslmode=require`, and enables `pool_pre_ping=True` and `pool_recycle=300` for serverless scale-to-zero recovery.
- **Safe startup migrations:** `init_db()` calls `Base.metadata.create_all()` and dialect-agnostic `_ensure_column()` checks without dropping or recreating existing data.
- **Idempotent seeding (120 restaurants, 3,000 dishes, 3,133 allergen rows across Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, Pune):**

```powershell
# Safe Neon PostgreSQL seed — aborts before modifying anything if active DB is not PostgreSQL
$env:DATABASE_URL = "postgresql://USER:PASSWORD@HOST/neondb?sslmode=require"
python -m backend.seed --require-postgres
```

`seed.py` logs only dialect, host, and database name (never credentials or full URL), prefetches existing IDs, and batch-inserts with `db.add_all()`.

---

## Authentication Routes & Example API Usage

### Auth Endpoints
- `POST /api/auth/signup` — Create account (`201 Created`, returns `{token, user}`).
- `POST /api/auth/login` — Authenticate (`200 OK`, returns `{token, user}`).
- `GET /api/auth/me` — Fetch current user profile (Bearer required).
- `POST /api/eval/token` — Create an isolated evaluation user and return `{token}` (no password needed).

### Quick Test Login / Eval Token (PowerShell)

You can sign up directly on the Vercel UI, or generate an isolated Bearer token:

```powershell
$resp = Invoke-RestMethod -Method Post `
  -Uri "https://twiggy-genie-api-e28g.onrender.com/api/eval/token" `
  -ContentType "application/json" `
  -Body '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500,"delivery_address":"12 MG Road, Bengaluru"}'

$headers = @{ Authorization = "Bearer $($resp.token)" }

# Chat via AI agent
Invoke-RestMethod -Method Post `
  -Uri "https://twiggy-genie-api-e28g.onrender.com/api/agent/chat" `
  -Headers $headers `
  -ContentType "application/json" `
  -Body '{"message":"Find vegetarian restaurants in Bengaluru under 500."}'
```

### Other Key REST Routes
- **Commerce:** `GET /api/restaurants`, `GET /api/restaurants/{id}`, `GET /api/restaurants/{id}/menu`, `GET /api/restaurants/{id}/eta`, `GET /api/dishes`
- **Cart (auth):** `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/{dish_id}`, `DELETE /api/cart/items/{dish_id}`, `DELETE /api/cart`
- **Orders (auth):** `POST /api/orders/preview`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/{id}`, `POST /api/orders/{id}/cancel`, `POST /api/orders/{id}/advance`
- **Agent (auth except status):** `GET /api/agent/status`, `POST /api/agent/chat`, `GET /api/agent/conversations`, `GET /api/agent/conversations/{id}`, `POST /api/agent/conversations/{id}/approve`

---

## Feature Status

| Feature | Status | Notes / Limitations |
| --- | --- | --- |
| Auth, Bearer tokens, per-user isolation | Implemented & tested | `bcrypt` + SHA-256 hashed 7-day tokens in DB; cross-user access rejected. |
| 8-tool Streamable HTTP MCP server (`/mcp`) | Implemented & tested | Host/origin allowlist configured for Render, Vercel, and localhost. |
| Dietary & live DB allergen guardrails | Implemented & tested | Double-enforced on `add_to_cart` and `place_order`; fails closed on corrupt JSON. |
| Deterministic dietary discovery | Implemented & tested | Read-only; returns up to 5 options across distinct restaurants in `<1s` locally. |
| Multi-turn cart (`add_to_cart`, `view_cart`) | Implemented & tested | Resolves *"the first dish"* from persisted reply (`D2701` verified in DB). |
| Preview, human approval & `> ₹2,000` gate | Implemented & tested | Single-use 10-min confirmation; codes redacted from LLM; direct `place_order` blocked. |
| Order tracking, cancel & lifecycle simulator | Implemented & tested | Cancel restricted to `PLACED`/`ACCEPTED`; UI provides simulator step button. |
| Neon PostgreSQL + local SQLite dual support | Implemented & tested | Neon seeded (`120` / `3,000` / `3,133`); local SQLite preserved. |
| React UI markdown & provider status | Implemented & built | `StreamingText` renders `**bold**` & `` `code` ``; badge reflects `OpenRouter ready`. |
| Cart item removal/update via MCP tool | Partially available | Supported via REST (`PATCH`/`DELETE /api/cart/items/{dish_id}`) and Cart tab UI — not an MCP tool (tool count stays strictly 8). |
| Dataset city coverage | Limited to 6 cities | Seeded dataset covers `Bengaluru`, `Chennai`, `Delhi`, `Hyderabad`, `Mumbai`, `Pune` only (other cities return no matches). |
| Live 25-intent automated benchmark (`evaluate.py`) | Needs update | `backend/evaluate.py` still checks Ollama; `evaluation_results.json` reflects the earlier pre-OpenRouter `not_performed_missing_api_key` run. |

---

## Testing Instructions & Verified Results

Only results that were actually executed are listed below:

| Check | Result | Verified Scope |
| --- | --- | --- |
| Local multi-turn OpenRouter + MCP flow (`verify_multiturn_discovery.py`, commit `8f249ad`) | **10/10 passed (`16s`)** | Turn 1 (`0.35s`, 5 distinct restaurants `R109`, `R049`, `R055`, `R001`, `R031`, clean format, persisted `user` + `assistant`, 0 carts/orders) → Turn 2 (`5.67s`, `add_to_cart` `D2701` qty `1`, DB verified, context-appropriate closing line) → Turn 3 (`6.74s`, `view_cart`, total `₹122`, `orders=0`). |
| Agent token bounds, truncation & approval guards (`verify_agent_guards.py`) | **15/15 passed** | `OPENROUTER_MAX_TOKENS` default `1024`, clamping `256`–`4096`, fallback on blank/invalid, `finish_reason="length"` → `HTTP 502`, empty stop → `HTTP 502`, preview code redaction, blocked direct `place_order`, paired `tool_call_id` history replay. |
| Production health & agent status probes | **HTTP 200** | `https://twiggy-genie-api-e28g.onrender.com/health` (`{"status":"ok"}`) and `/api/agent/status` (`provider: "openrouter"`, `configured: true`, `model: "openrouter/free"`, 8 tools). |
| Earlier production Turn 1 probe (before `f4010fe`/`8f249ad` went Live) | **Confirmed pre-deploy (`fe7912d`)** | Returned `Chaat Hub 1` (`R001`) only in `41.94s` via LLM without dish IDs; **needs re-verification on Render after confirming `8f249ad` is Live**. |
| Frontend production build (`npm --prefix frontend run build`) | **Passed (`1.63s`)** | Vite 6 build after Markdown & provider label fixes (`dist/assets/index-*.js`, `264.83 kB`). |
| Prior end-to-end & regression suites (pre-OpenRouter migration) | **Passed** | `verify_mcp.py` (`32/32`), `verify_phase5.py` (`39/39`), `verify_final_e2e.py` (`10/10` incl. reject/expire/reuse/HV `₹2,001`/lifecycle/isolation), `verify_seed_fixes.py` (`7/7`). |
| Automated 25-intent `backend.evaluate` run | **Not completed** | `evaluation_results.json` currently stores `status: "not_performed_missing_api_key"` from the earlier Anthropic phase. |

To compile-check backend modules locally:
```powershell
python -m py_compile backend/agent.py backend/routes_agent.py backend/main.py
```

To build the frontend locally:
```powershell
npm --prefix frontend run build
```

---

## AI Usage Log

| Area | Mechanism | Why |
| --- | --- | --- |
| Provider evolution | Anthropic → local Ollama (`llama3.2:latest`) → **OpenRouter (`openrouter/free`)** | Moved to zero-cost cloud routing for public Render deployment without paid API keys; strictly locked to `openrouter/free`. |
| Dietary discovery turns | **Deterministic MCP path** (`search_restaurants` + up to 6 `get_menu` calls) | Prevents free reasoning models from exhausting completion tokens before emitting tool calls; strictly read-only, grounded in DB data, diversified across restaurants. |
| Cart, preview, track, cancel & follow-ups | **OpenRouter (`openrouter/free`) tool calling** over authenticated MCP | Handles natural-language references (e.g., *"Add the first dish to my cart"*), multi-turn context, and tool-result summarization. |
| Diet, allergen, price, approval & injection enforcement | **Deterministic backend code** | Security and correctness never rely solely on LLM obedience. |
| Automated evaluation (`backend/evaluate.py`) | Not yet migrated to OpenRouter | Needs update from legacy Ollama health check before generating fresh 25-intent OpenRouter metrics. |

---

## Error Handling & Known Limitations

- **OpenRouter free-tier availability & rate limits:** `openrouter/free` routes dynamically across free upstream models (e.g., reasoning models). It is **not permanently guaranteed to be available or fast**. The backend maps upstream failures explicitly without faking success:
  - `HTTP 401` → `503` (invalid `OPENROUTER_API_KEY`)
  - `HTTP 402` → `503` (free route refused; no paid fallback enabled)
  - `HTTP 429` → `429` (rate limit / free quota reached)
  - Timeout → `504`
  - `finish_reason == "length"` → `502` (truncated output; suggests retrying or increasing `OPENROUTER_MAX_TOKENS`)
  - Empty content with no tool calls → `502` (refuses to return a fake success message)
- **Production verification status:** Render health and status returned `200`, and Vercel/Render commits `8f249ad` + `484b29a` are pushed. A fresh 3-turn automated check against the deployed `8f249ad` Render backend **needs verification** once confirmed Live.
- **No `remove_from_cart` / `update_cart` MCP tool:** Intentional to stay strictly at the 8 specified MCP tools; edits happen in the Cart tab via REST.
- **Uncommitted local `backend/agent.py` divergence:** At documentation audit time, the local working copy of `backend/agent.py` differed from committed `HEAD` (`8f249ad`). Run `git diff -- backend/agent.py` before any future backend commit.
- **Evaluation script:** `backend/evaluate.py` still references Ollama health checks; `evaluation_results.json` is from an earlier phase.
- **Security reminder:** Rotate any database password ever shared outside secret managers and keep Render `DATABASE_URL` updated (never stored in Git).

---

## Future Improvements

1. Update `backend/evaluate.py` to support OpenRouter and publish a verified 25–40 intent benchmark report.
2. Add optional **non-free or fallback LLM provider toggle** (behind explicit opt-in) for higher reliability than `openrouter/free`.
3. Add **Alembic** database migrations to replace additive `_ensure_column()` startup checks as the schema evolves.
4. Add **per-user rate limiting** and **token revocation / logout endpoint** (`POST /api/auth/logout`) alongside client `sessionStorage` clearing.
5. Expand restaurant/dish coverage beyond the 6 seeded cities and support real-time order status webhooks instead of the simulator endpoint.
