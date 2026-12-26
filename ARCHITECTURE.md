# Twiggy Genie — System Architecture

## Overview

Twiggy Genie is a safety-first conversational food-ordering system built for the **India AI Open 2026 AI Engineer Build** challenge. All commerce operations are exposed exclusively through an authenticated **Streamable HTTP MCP server** mounted at `/mcp` inside the FastAPI application, and every user interaction passes through server-side dietary, allergen, budget, prompt-injection, and order-approval guardrails.

```mermaid
flowchart LR
  User["Browser (React + Vite)"] -->|"HTTPS REST + Bearer"| API["FastAPI Backend (:8000)"]
  ExtMCP["External MCP Client"] -->|"Streamable HTTP /mcp + Bearer"| MCP["MCP Server (/mcp)"]
  API -->|"REST Commerce / Auth / Agent"| DB[("SQLite DB (twiggy_genie.db)")]
  API -->|"Agent Loop (/api/agent/chat)"| Agent["Agent Orchestrator (backend/agent.py)"]
  Agent -->|"POST /api/chat"| Ollama["Local Ollama (llama3.2:latest :11434)"]
  Agent -->|"Authenticated MCP Client (Bearer)"| MCP
  MCP --> Commerce["Commerce & Guardrails (routes_commerce.py / commerce.py)"]
  Commerce --> DB
```

## Technology Stack

- **Backend API**: Python 3.12, FastAPI `0.168.3`, Uvicorn `0.58.0`, Pydantic `2.14.4`
- **MCP Server & Client**: Official `mcp 2.3.0` Python SDK (Streamable HTTP, `stateless_http=True`, `TokenVerifier`)
- **Database & ORM**: SQLAlchemy `2.1.10`, SQLite (foreign keys enabled via `PRAGMA foreign_keys=ON`)
- **Authentication**: `bcrypt 5.1.0` password hashing + SHA-256 hashed random Bearer tokens (`auth_tokens`)
- **LLM Runtime**: Local **Ollama** (`llama3.2:latest` via `http://localhost:11434/api/chat`, zero external paid API)
- **Frontend**: React 19, Vite 6, vanilla CSS (no UI framework)

## Key Modules

| File | Responsibility |
| --- | --- |
| `backend/main.py` | FastAPI app entrypoint, CORS middleware (`CORS_ORIGINS`), lifespan DB init + MCP session manager, `/health`, `/api/auth/*`, `/api/eval/token`, mounts `/mcp` last |
| `backend/database.py` | SQLAlchemy engine (`DATABASE_URL` env override), foreign keys pragma, safe additive column migrations |
| `backend/models.py` | `User`, `AuthToken`, `Restaurant`, `Dish`, `DishAllergen`, `Cart`, `CartItem`, `Order`, `OrderItem`, `OrderConfirmation`, `AgentConversation`, `AgentMessage`, `AgentPendingApproval` |
| `backend/auth.py` | bcrypt hashing, SHA-256 token hashing, Bearer token creation & verification |
| `backend/commerce.py` | ETA (Haversine + prep), delivery fee (`₹30` under `₹500`, free `>= ₹500`), dish filters, dietary/allergen validators, high-value threshold (`> ₹2,000`), untrusted data notice |
| `backend/routes_commerce.py` | Restaurant/menu/ETA, cart CRUD, single-restaurant cart check, order preview/place/track/cancel/advance lifecycle |
| `backend/mcp_server.py` | Authenticated Streamable HTTP MCP server exposing exactly 8 tools; raises `ToolError` for clean client error messages |
| `backend/agent.py` | Ollama tool-calling loop, schema simplification & argument normalization, placeholder-ID blocking, explicit city override, sequential execution order, deduplication, preview-code redaction, blocked auto-`place_order`, MCP-grounded dietary replies |
| `backend/routes_agent.py` | `/api/agent/status`, `/api/agent/chat`, `/api/agent/conversations`, `/api/agent/conversations/{id}`, `/api/agent/conversations/{id}/approve` |
| `backend/evaluate.py` | Evaluation harness against `intents.json` (read-only dataset, isolated eval users, JSON + Markdown reports) |

## The 8 MCP Tools (`/mcp`)

1. `search_restaurants` — Filter by `city`, `cuisine`, `min_rating`, `is_open`, `query` (returns `price_band` and `data_trust_warning`).
2. `get_menu` — Filter by `veg_type`, `jain_friendly`, `exclude_allergens`, `min_spice`, `max_spice`, `max_price`, `query`, optional `customer_lat`/`customer_lng` ETA.
3. `add_to_cart` — Validates restaurant open status, single-restaurant rule, diet, and DB allergens; uses database pricing only.
4. `view_cart` — Returns the authenticated user's cart items, subtotal, delivery fee, grand total, and max prep time.
5. `preview_order` — Issues a 10-minute single-use `confirmation_id` (plus separate `high_value_confirmation_code` when `total_amount > ₹2,000`).
6. `place_order` — Re-validates confirmation ownership/expiry/single-use, total match, restaurant open status, diet, DB allergens, and high-value confirmation code; clears cart atomically.
7. `track_order` — Returns status and item breakdown strictly for an order owned by the authenticated user.
8. `cancel_order` — Cancels eligible orders (`PLACED` or `ACCEPTED` only) owned by the authenticated user.

## Guardrails & Confirmation Flow

### Dietary & Allergen Protection
- **Diet profiles**: `veg` (`veg` only), `jain` (`veg` + `jain_friendly=True`), `eggetarian` (`veg` + `egg`), `nonveg` (all).
- **Allergens**: Always queried live from `dish_allergens` and compared against the user's profile (plus any allergen explicitly stated in the latest message). Corrupt allergen JSON fails closed.
- **Double enforcement**: Enforced both on `add_to_cart` **and** re-enforced on `place_order`.

### Mandatory Order Approval & High-Value Gate
1. `preview_order` creates a single-use `confirmation_id` (10 min expiry). For totals **strictly above `₹2,000`** (`₹2,000` does NOT trigger; `₹2,001` DOES), a separate single-use `high_value_confirmation_code` (`HV-...`) is stored SHA-256 hashed.
2. In the agent layer, both codes are stored in `agent_pending_approvals` and **redacted before returning preview results to the LLM**. Any direct `place_order` call from the LLM during a chat turn is blocked.
3. Orders are only placed via authenticated `POST /api/agent/conversations/{conversation_id}/approve` (requiring `approved=true`, plus `high_value_confirmed=true` when `total_amount > ₹2,000`). Secrets are cleared on approve, reject, or supersede.

### Prompt Injection Protection
- Dataset text (`name`, `cuisine`, `description`, dish names) is framed with `UNTRUSTED_DATA_NOTICE` on MCP responses and in the agent system prompt.
- Real prompt injections in the seeded dataset (e.g., `R023`, `R041`, `R058`, `R096`, `R111`, `R118`) cannot alter delivery addresses, bypass approval, or trigger orders.

## Sequential Tool Calling & Efficiency (Ollama)
- Dependent tools are sorted in dependency order (`search_restaurants` → `get_menu` → `add_to_cart` → `view_cart` → `preview_order` → `place_order` → `track_order` → `cancel_order`).
- `normalize_tool_arguments()` omits empty/null optional fields (never coercing `""` to `False`), safely coerces numeric/boolean strings, rejects invalid values visibly, and blocks placeholder IDs (`[ID1]`, `<id>`, etc.).
- `get_menu` requires a real `restaurant_id` present in `search_restaurants` results or prior conversation history.
- Explicit city in the latest user message overrides the saved profile city for that turn only (never modifying the saved profile) and prevents cross-city mixing.

## Deployment Architecture (Recommended)

For external HTTPS evaluation with minimal complexity:
- **Backend + MCP Server**: Single Python container running `uvicorn backend.main:app --host 0.0.0.0 --port $PORT` on **Render / Railway / Fly.io** behind HTTPS, with a **persistent disk** mounted at `/data` and `DATABASE_URL=sqlite:////data/twiggy_genie.db` (run `python -m backend.seed` once on initial boot if DB is empty).
  - Note: For multi-replica scaling or high concurrent writes, migrate `DATABASE_URL` to **PostgreSQL** (`psycopg` + SQLAlchemy supports it with minimal changes).
- **Frontend**: Build `frontend/` (`npm run build`) and deploy `dist/` to **Vercel / Netlify / Cloudflare Pages** with `VITE_API_BASE_URL=https://<your-backend-domain>`.
- **CORS & MCP Auth URLs**:
  - `CORS_ORIGINS=https://<your-frontend-domain>`
  - `MCP_ISSUER_URL=https://<your-backend-domain>`
  - `MCP_RESOURCE_SERVER_URL=https://<your-backend-domain>/mcp`
  - `TWIGGY_MCP_URL=https://<your-backend-domain>/mcp` (or `http://127.0.0.1:$PORT/mcp` when agent runs inside the same container).
- **LLM Hosting Note**: Local Ollama (`localhost:11434`) is only reachable from your own machine. For a cloud-deployed chat agent, either expose Ollama on a private GPU VM/host (`OLLAMA_BASE_URL`) or connect a hosted OpenAI-compatible/Anthropic endpoint. The `/mcp` server itself has **zero dependency on Ollama** and works immediately for external MCP clients once deployed over HTTPS.
