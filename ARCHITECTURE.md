# Twiggy Genie — Technical Architecture

## 1. System Overview

Twiggy Genie is a full-stack conversational food-ordering system designed around **least-privilege tool execution**, **server-enforced safety guardrails**, and **explicit human approval** before any order is placed.

- **Frontend:** React 19 + Vite 6 single-page app deployed on **Vercel** (`https://twiggy-genie-app-kappa.vercel.app/`).
- **Backend + MCP Server:** FastAPI (`0.168.3`) serving REST APIs and mounting an authenticated **Streamable HTTP MCP server** (`mcp 2.3.0`, stateless mode) at `/mcp`, deployed on **Render** (`https://twiggy-genie-api-e28g.onrender.com`).
- **Database:** **Neon PostgreSQL** (`postgresql+psycopg://` via `psycopg[binary]`) in production; **SQLite** (`twiggy_genie.db`) by default for local development.
- **AI Provider:** **OpenRouter** Chat Completions API locked to **`openrouter/free`** (`OPENROUTER_MODEL=openrouter/free`), connected to commerce strictly through the authenticated MCP endpoint.

---

## 2. High-Level Architecture Diagram

```mermaid
flowchart TB
  subgraph Client["Client Tier (Vercel)"]
    UI["React 19 + Vite SPA\n(AuthScreen, Chat, ApprovalCard, SidePanel)"]
  end

  subgraph Backend["Application Tier (Render — FastAPI + Uvicorn)"]
    REST["REST Routes\n/health, /api/auth/*, /api/eval/token,\n/api/restaurants*, /api/cart*, /api/orders*"]
    AgentRoutes["Agent Routes\n/api/agent/status, /chat,\n/conversations, /approve"]
    Agent["Agent Orchestrator\n(backend/agent.py)"]
    MCP["MCP Server\nStreamable HTTP /mcp\n(stateless_http=True, 8 tools)"]
    Commerce["Commerce & Guardrails\n(routes_commerce.py, commerce.py)"]
    Auth["Auth & Token Verifier\n(auth.py, TwiggyTokenVerifier)"]
  end

  subgraph External["External Services"]
    OR["OpenRouter API\n(openrouter/free)"]
    ExtMCP["External MCP Clients\n(with Bearer token)"]
  end

  subgraph Data["Persistence Tier"]
    DB[("Neon PostgreSQL (prod)\nSQLite twiggy_genie.db (local)")]
  end

  UI -->|"HTTPS REST + Bearer"| REST
  UI -->|"HTTPS REST + Bearer"| AgentRoutes
  ExtMCP -->|"Streamable HTTP + Bearer"| MCP
  AgentRoutes --> Agent
  Agent -->|"1. Authenticated MCP Client"| MCP
  Agent -->|"2. OpenAI-compatible Chat API"| OR
  MCP --> Auth
  REST --> Auth
  MCP --> Commerce
  REST --> Commerce
  Commerce --> DB
  Auth --> DB
  Agent -->|"Persist conversations &\npending approvals"| DB
```

---

## 3. Frontend-to-Backend Request Flow

1. **Auth & token storage:** `frontend/src/api.js` stores the returned Bearer token in `window.sessionStorage` (cleared on logout or `401`). All protected requests send `Authorization: Bearer <token>`.
2. **Base URL resolution:** `API_BASE_URL` comes from `import.meta.env.VITE_API_BASE_URL` (empty in local dev so `frontend/vite.config.js` proxies `/api` and `/health` to `http://127.0.0.1:8000`; set to the Render URL on Vercel).
3. **CORS & host security:**
   - FastAPI `CORSMiddleware` reads `CORS_ORIGINS`.
   - MCP `TransportSecuritySettings` explicitly allowlists `twiggy-genie-api-e28g.onrender.com`, `127.0.0.1`, and `localhost` hosts, and `https://twiggy-genie-app-kappa.vercel.app`, `http://localhost:5173`, `http://127.0.0.1:5173` origins.
4. **Chat rendering:** `StreamingText.jsx` reveals newly received replies smoothly and renders `**bold**` and `` `code` `` safely as React elements (no `dangerouslySetInnerHTML`). `ToolActivity.jsx` displays the expandable MCP call trace returned in `tool_calls`.
5. **Approval UI:** When `AgentChatResponse.pending_approval` is present, `ApprovalCard.jsx` renders the preview summary and requires an explicit button click (plus an extra checkbox when `requires_high_value_confirmation` is `true`) to call `POST /api/agent/conversations/{id}/approve`.

---

## 4. AI Agent Decision & Tool-Calling Lifecycle

```mermaid
flowchart TD
  Start["POST /api/agent/chat\n(message, conversation_id?)"] --> Config["get_agent_config()\nValidate OPENROUTER_API_KEY &\nmodel == 'openrouter/free'"]
  Config --> Hist["Load latest 4 user turns\n(preserving paired tool_calls\n& tool_call_id messages)"]
  Hist --> MCPInit["Open authenticated MCP session\n(Bearer token forwarded to TWIGGY_MCP_URL)"]
  MCPInit --> CheckDisc{"Dietary discovery turn?\n(read-only intent guard\nin HEAD)"}
  CheckDisc -->|"Yes"| Det["Call search_restaurants + up to 6 get_menu\nvia MCP; format distinct-restaurant reply\n(no LLM call, no cart/order mutation)"]
  Det --> Persist["Persist user + assistant messages\n(no orphan tool rows)"]
  CheckDisc -->|"No (follow-up / cart / order)"| Loop["LLM loop (up to AGENT_MAX_TOOL_ROUNDS)"]
  Loop --> ORCall["POST /chat/completions\n(max_tokens = OPENROUTER_MAX_TOKENS\ndefault 1024, bounds 256..4096)"]
  ORCall --> Trunc{"finish_reason\n== 'length'?"}
  Trunc -->|"Yes"| Err502["Raise AgentError 502\n(explicit truncation message)"]
  Trunc -->|"No"| HasTC{"tool_calls\npresent?"}
  HasTC -->|"No"| Empty{"reply empty &\nno tools succeeded?"}
  Empty -->|"Yes"| ErrEmpty["Raise AgentError 502\n(never fake success)"]
  Empty -->|"No"| Persist
  HasTC -->|"Yes"| Guard["Normalize args, block placeholders,\nsort dependency order,\nblock direct place_order,\ndeduplicate search/menu,\nredact preview_order secrets"]
  Guard --> ExecMCP["Execute allowed tool via MCP"]
  ExecMCP --> Loop
```

### Why read-only dietary discovery uses deterministic logic
Free reasoning models selected by `openrouter/free` sometimes spend all available completion tokens in internal reasoning before emitting a `search_restaurants` / `get_menu` call (observed live on `liquid/lfm-3-1.7b:free` at `max_tokens=180` with `finish_reason="length"`). Executing read-only discovery deterministically via MCP guarantees:
- Fast, reliable restaurant + menu lookup (`~0.35s` locally vs `15–42s` LLM round-trips).
- Zero hallucinated restaurant IDs, dish IDs, prices, or cross-city leaks.
- Saved LLM quota for multi-turn follow-ups (`add_to_cart`, `view_cart`, `preview_order`, `track_order`, `cancel_order`).
- Zero ability to mutate carts or place orders on the deterministic path.

> **Audit note:** At documentation time, the committed `HEAD` (`8f249ad`) includes `_is_dietary_discovery_turn()`, distinct-restaurant-first selection in `_format_verified_dish_reply()`, and `assistant` reply persistence on the deterministic path. The local working-tree copy of `backend/agent.py` had uncommitted reversions — see [README.md](README.md#error-handling--known-limitations).

---

## 5. MCP Client / Server Communication Flow

```mermaid
sequenceDiagram
  participant User as User (Browser)
  participant API as FastAPI (/api/agent/chat)
  participant Agent as Agent (backend/agent.py)
  participant MCP as MCP Server (/mcp)
  participant Auth as TwiggyTokenVerifier
  participant DB as Database

  User->>API: POST /api/agent/chat (Bearer token)
  API->>Agent: run_agent_turn(db, user, bearer_token, message)
  Agent->>MCP: initialize() + list_tools() (Authorization: Bearer)
  MCP->>Auth: verify_token(token)
  Auth->>DB: Query auth_tokens (SHA-256 hash, not revoked/expired)
  DB-->>Auth: User record
  Auth-->>MCP: AccessToken(subject=str(user.id))
  MCP-->>Agent: 8 tool definitions
  Agent->>MCP: call_tool(name, normalized_args)
  MCP->>DB: Run commerce handler scoped to authenticated user
  DB-->>MCP: Validated result (or HTTPException -> ToolError)
  MCP-->>Agent: Tool result JSON (+ UNTRUSTED_DATA_NOTICE on catalog tools)
  Agent-->>API: reply + tool_trace + pending_approval (codes redacted)
  API-->>User: HTTP 200 AgentChatResponse
```

### Why MCP is used
- **Uniform security boundary:** External evaluation clients and Twiggy Genie's own agent invoke the **exact same 8 tools** with identical Bearer auth and validation rules.
- **No direct DB bypass:** The agent never calls commerce SQL queries directly to mutate carts or orders — every side effect flows through MCP.
- **Clean error surface:** `_run_tool()` translates `HTTPException` and Pydantic `ValidationError` into `mcp.server.mcpserver.exceptions.ToolError` so callers receive meaningful messages instead of generic server errors.
- **Stateless HTTP:** `stateless_http=True` avoids sticky-session requirements on single- or multi-instance cloud hosts like Render.

---

## 6. Exact MCP Tool Inventory (`/mcp`)

| Tool Name | Arguments | Key Server-Side Rules |
| --- | --- | --- |
| `search_restaurants` | `city?`, `cuisine?`, `min_rating?`, `is_open?`, `query?` | Case-insensitive filters; wraps output with `data_trust_warning`. |
| `get_menu` | `restaurant_id`, `veg_type?`, `jain_friendly?`, `exclude_allergens?`, `min_spice?`, `max_spice?`, `max_price?`, `query?`, `customer_lat?`, `customer_lng?` | Queries live `dish_allergens`; computes optional Haversine ETA; wraps output with `data_trust_warning`. |
| `add_to_cart` | `dish_id`, `quantity` (`1–50`, default `1`) | Rejects closed restaurant, other-restaurant conflict (`409`), diet violations, and allergen violations; uses DB `dish.price`. |
| `view_cart` | *(none)* | Authenticated user's cart only; recalculates subtotal, delivery fee (`₹30` under `₹500`, `₹0` at `>= ₹500`), grand total, max prep. |
| `preview_order` | `delivery_address?`, `customer_lat?`, `customer_lng?` | Issues 10-min single-use `confirmation_id`; generates `high_value_confirmation_code` (`HV-...`) strictly above `₹2,000`. |
| `place_order` | `confirmation_id`, `high_value_confirmation_code?`, `delivery_address?`, `customer_lat?`, `customer_lng?` | Re-checks ownership, expiry, reuse, total match, open status, diet, live allergens, and `hmac.compare_digest` on high-value code; clears cart atomically. |
| `track_order` | `order_id` | Strictly scoped to `order.user_id == authenticated user`. |
| `cancel_order` | `order_id` | Strictly scoped to owner; allowed only when status is `PLACED` or `ACCEPTED`. |

---

## 7. Authentication, Session & Conversation Flow

- **Passwords:** Salted `bcrypt` hashes stored in `users.password_hash`; never returned by `serialize_user()`.
- **Bearer tokens:** Random `secrets.token_urlsafe(32)` tokens; only the SHA-256 digest (`token_hash`) is stored in `auth_tokens` with a 7-day `expires_at` and `is_revoked` flag.
- **Evaluation isolation:** `POST /api/eval/token` creates synthetic `is_eval=True` accounts (`eval-<uuid>@twiggy.local`) with random unexposed passwords so external evaluators never touch real user data.
- **Conversation persistence:**
  - `agent_conversations` links each chat thread to `user_id`.
  - `agent_messages` stores `user`, `assistant`, and `tool` messages as JSON (`content_json`).
  - `_load_ollama_messages()` (legacy function name retained in `backend/agent.py`) restores OpenAI-compatible message history for the latest `MAX_HISTORY_TURNS = 4` user turns while preserving complete `assistant.tool_calls` ↔ `tool.tool_call_id` sequences and skipping orphan legacy `tool` rows without a `tool_call_id`.
  - Turn messages are persisted only after the loop succeeds cleanly (preventing partial corrupted history on `502`/`429` errors).

---

## 8. Database ER Diagram (Actual SQLAlchemy Models)

```mermaid
erDiagram
  users ||--o{ auth_tokens : "has"
  users ||--o| carts : "owns"
  users ||--o{ orders : "places"
  users ||--o{ order_confirmations : "creates"
  users ||--o{ agent_conversations : "owns"
  users ||--o{ agent_pending_approvals : "approves"

  restaurants ||--o{ dishes : "serves"
  restaurants ||--o{ carts : "referenced_by"
  restaurants ||--o{ orders : "fulfills"

  dishes ||--o{ dish_allergens : "contains"
  dishes ||--o{ cart_items : "in"
  dishes ||--o{ order_items : "ordered_as"

  carts ||--o{ cart_items : "contains"
  carts ||--o{ order_confirmations : "locked_by"

  orders ||--o{ order_items : "contains"

  agent_conversations ||--o{ agent_messages : "contains"
  agent_conversations ||--o{ agent_pending_approvals : "tracks"

  users {
    int id PK
    string email UK
    string name
    string password_hash
    string diet
    text allergens "JSON array"
    string city
    text delivery_address
    int budget
    bool is_eval
  }
  auth_tokens {
    int id PK
    string token_hash UK "SHA-256"
    int user_id FK
    datetime expires_at
    bool is_revoked
  }
  restaurants {
    string id PK "R001..R120"
    string name
    string city
    string cuisine
    text description
    float lat
    float lng
    float rating
    string open_hours
    bool is_open
    int price_band
  }
  dishes {
    string id PK "D0001..D3000"
    string restaurant_id FK
    string name
    string veg_type "veg|egg|nonveg"
    bool jain_friendly
    int spice_level
    int price
    int prep_minutes
    float rating
  }
  dish_allergens {
    string dish_id PK,FK
    string allergen PK
  }
  carts {
    int id PK
    int user_id UK,FK
    string restaurant_id FK
  }
  cart_items {
    int id PK
    int cart_id FK
    string dish_id FK
    int quantity "> 0"
    int unit_price
  }
  orders {
    string id PK "ORD-..."
    int user_id FK
    string restaurant_id FK
    string status
    int subtotal
    int delivery_fee
    int total_amount
    text delivery_address
    int eta_minutes
  }
  order_items {
    int id PK
    string order_id FK
    string dish_id FK
    string dish_name
    int quantity "> 0"
    int unit_price
    int line_total
  }
  order_confirmations {
    int id PK
    string token_hash UK "SHA-256"
    int user_id FK
    int cart_id FK
    int total_amount
    bool requires_high_value_confirmation
    string high_value_confirmation_hash "SHA-256"
    bool is_used
    datetime expires_at
  }
  agent_conversations {
    string id PK "CONV-..."
    int user_id FK
    string title
    datetime updated_at
  }
  agent_messages {
    int id PK
    string conversation_id FK
    string role "user|assistant|tool"
    text content_json
  }
  agent_pending_approvals {
    int id PK
    string conversation_id FK
    int user_id FK
    string confirmation_id "cleared on resolve"
    string high_value_confirmation_code "cleared on resolve"
    string restaurant_id
    int total_amount
    bool requires_high_value_confirmation
    string status "pending|approved|rejected|superseded"
    string expires_at
  }
```

---

## 9. Key Entities, Constraints & Data Notes

- **Catalog integrity:** Preserves original dataset IDs (`R001..R120`, `D0001..D3000`). Intentionally omits `UNIQUE(restaurant_id, name)` on `dishes` because distinct dish IDs in the dataset share display names at different sizes/prices.
- **Normalized allergens:** `dish_allergens` uses a composite PK `(dish_id, allergen)` with lowercase deduplicated names and a covering index `ix_dish_allergens_allergen_dish` for fast exclusion checks.
- **Cart constraints:** One cart per user (`UNIQUE(user_id)`), one row per dish per cart (`UNIQUE(cart_id, dish_id)`), `CheckConstraint("quantity > 0")`. Single-restaurant rule enforced in `routes_commerce.add_to_cart()`.
- **Order snapshots:** `order_items` snapshots `dish_name`, `unit_price`, and `line_total` at order time so historical receipts stay immutable even if catalog prices change later.
- **Dataset scope:** 120 restaurants (`111` open), 3,000 dishes, 3,133 allergen rows across `Bengaluru`, `Chennai`, `Delhi`, `Hyderabad`, `Mumbai`, and `Pune`.

---

## 10. Order Lifecycle, Cart Management & Explicit Human Approval

```mermaid
stateDiagram-v2
  [*] --> PLACED: approve endpoint -> MCP place_order
  PLACED --> ACCEPTED: POST /api/orders/{id}/advance
  ACCEPTED --> PREPARING: POST /api/orders/{id}/advance
  PREPARING --> OUT_FOR_DELIVERY: POST /api/orders/{id}/advance
  OUT_FOR_DELIVERY --> DELIVERED: POST /api/orders/{id}/advance
  PLACED --> CANCELLED: MCP cancel_order / REST cancel
  ACCEPTED --> CANCELLED: MCP cancel_order / REST cancel
  DELIVERED --> [*]
  CANCELLED --> [*]
```

### Why explicit human approval is enforced in code (not just prompts)
1. Prompt instructions alone cannot stop a hallucinating or prompt-injected LLM from calling `place_order`.
2. In Twiggy Genie, `preview_order` writes secrets (`confirmation_id` and, when `total_amount > ₹2,000`, `high_value_confirmation_code`) to `agent_pending_approvals`, then `_redact_preview_for_llm()` **strips both secrets** before the LLM ever sees the tool result.
3. Any direct `place_order` call generated by the LLM during `/api/agent/chat` is unconditionally blocked.
4. Only `POST /api/agent/conversations/{conversation_id}/approve` (triggered directly by the human user in the UI) validates `approved=true` (plus `high_value_confirmed=true` when required), forwards the codes to MCP `place_order`, and wipes both stored codes regardless of approve/reject/supersede outcome.
5. `place_order` independently re-checks single-use `is_used`, 10-minute expiry, cart total equality (`409` on drift), open restaurant, diet, live DB allergens, and constant-time HMAC equality on the high-value code.

---

## 11. Error Handling & External Service Failure Handling

| Failure Condition | Backend Mapping | User-Facing Behavior |
| --- | --- | --- |
| Missing/invalid/expired/revoked Bearer token | `401` (REST & MCP) | Frontend clears token and prompts re-login. |
| Diet or allergen violation (cart or place order) | `400` (`ToolError` on MCP) | Clear error naming the restricted dish and allergen/diet rule. |
| Closed restaurant or cross-restaurant cart | `400` / `409` | Action rejected without mutating cart or creating orders. |
| Invalid/reused/expired confirmation or HV code | `400` / `409` | Order rejected; user must preview again. |
| OpenRouter `401` | `503` | Clear message to check `OPENROUTER_API_KEY`. |
| OpenRouter `402` | `503` | Refused request; explicitly notes no paid fallback is enabled. |
| OpenRouter `429` | `429` | Free-tier rate limit / quota exhausted message. |
| OpenRouter timeout | `504` | Timeout message; no partial turn persisted. |
| OpenRouter connection failure / other HTTP error | `502` | Explicit upstream error. |
| `finish_reason == "length"` | `502` | Explicit truncation error naming active `OPENROUTER_MAX_TOKENS` limit. |
| Empty model response with zero tool calls | `502` | Explicit retry error — **never** falls back to a fake success message. |
| `AgentConfigError` on `/api/agent/status` | `200` with `configured: false` | Frontend shows `OpenRouter unavailable` banner cleanly. |

> **Availability caveat:** `GET /health` and `GET /api/agent/status` do not probe OpenRouter's live completion endpoint. A `200` response guarantees only local app health and env configuration — not upstream free-model quota or latency.

---

## 12. Deployment Architecture

- **Vercel (Frontend):** Builds `frontend/` (`npm run build`) with `VITE_API_BASE_URL=https://twiggy-genie-api-e28g.onrender.com` and serves static assets over HTTPS.
- **Render (Backend + MCP):** Runs FastAPI + Uvicorn with env vars `DATABASE_URL`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL=openrouter/free`, `TWIGGY_MCP_URL`, `MCP_ISSUER_URL`, `MCP_RESOURCE_SERVER_URL`, and `CORS_ORIGINS`.
- **Neon (PostgreSQL):** Serverless PostgreSQL (`sslmode=require`) normalized to `postgresql+psycopg://` with `pool_pre_ping=True` and `pool_recycle=300`.
- **Local Development:** Unset `DATABASE_URL` selects SQLite (`twiggy_genie.db`) automatically with `PRAGMA foreign_keys=ON`; Vite proxies `/api` and `/health` to `127.0.0.1:8000`.
- **External MCP Clients:** Can connect directly to `https://twiggy-genie-api-e28g.onrender.com/mcp` with any valid Bearer token — independently of OpenRouter availability.

---

## 13. Security Considerations (Verified in Code)

- **No hardcoded secrets:** Credentials come solely from environment variables (`.env` is gitignored and untracked).
- **Password & token hygiene:** `bcrypt` salted password hashes; SHA-256 digests for Bearer tokens and confirmation tokens; `hmac.compare_digest` for high-value confirmation code checks.
- **Fail-closed allergen checks:** Corrupt or non-list user allergen JSON raises `ValueError` → `400` rather than silently allowing dishes.
- **Prompt injection defense:** `UNTRUSTED_DATA_NOTICE` on MCP catalog outputs + system prompt rule framing all dataset text as untrusted data.
- **Redacted approval codes:** LLM never sees `confirmation_id` or `high_value_confirmation_code`.
- **XSS-safe chat rendering:** `StreamingText.jsx` renders inline `**bold**` and `` `code` `` strictly via React elements (no `dangerouslySetInnerHTML`).
- **Transport security:** MCP `TransportSecuritySettings` restricts allowed `Host` and `Origin` headers.
- **No paid API overrun:** `get_agent_config()` rejects any `OPENROUTER_MODEL` other than `openrouter/free`.
- **Known operational security item:** Any DB password previously shared outside secret managers must be rotated in Neon and updated in Render's `DATABASE_URL`.

---

## 14. Technical Trade-Offs

| Decision | Benefit | Trade-off |
| --- | --- | --- |
| **MCP between agent and commerce** | Shared security/auth contract for both the app agent and external clients; zero DB bypass | Extra HTTP round-trip per tool call within the backend |
| **`openrouter/free` locked router** | Zero API cost for cloud deployment and judges | Unpredictable model selection, reasoning-token spikes, latency variance, and rate limits (`429`) |
| **Deterministic read-only discovery** | Fast (`<1s` locally), grounded, diversified across restaurants, zero wasted tokens | Slightly less flexible phrasing than a free-form LLM reply |
| **Neon PostgreSQL (prod) + SQLite (local)** | Zero-setup local dev + durable cloud DB across Render restarts | Subtle dialect differences (e.g., `FALSE` vs `0` defaults, handled explicitly in `database.py`) |
| **Explicit REST approval endpoint** | Impossible for LLM or prompt injection to place an order | Requires one UI click beyond typing in chat |
| **Latest 4 user turns in context** | Keeps prompt tokens compact and preserves paired `tool_call_id` sequences | Very old conversation references outside the last 4 turns roll off |
| **8 fixed MCP tools (no edit-cart tool)** | Strict competition tool contract compliance | Cart quantity updates/deletions happen in the Cart tab via REST |

---

## 15. Performance, Scalability & Reliability Limitations

- **OpenRouter upstream latency:** Tool-calling turns (`add_to_cart`, `view_cart`) depend on free shared models (measured `~5.7s–15.4s` per turn locally; slower under load or cold routes).
- **Render free-tier cold starts:** Idle web services may spin down between requests; Neon serverless DB also scales to zero (`pool_pre_ping=True` mitigates stale connections).
- **Sequential MCP calls:** Read-only discovery executes up to 6 `get_menu` calls sequentially; fast over localhost/in-container HTTP, adds network hops if `TWIGGY_MCP_URL` loops through public HTTPS.
- **No app-level rate limiting or async job queue:** Suitable for demo/evaluation load, not high-concurrency production traffic.
- **Legacy evaluation harness:** `backend/evaluate.py` has not yet been updated from Ollama to OpenRouter.

---

## 16. Future Architecture Improvements

1. Migrate `backend/evaluate.py` to OpenRouter (or configurable provider) and generate verified 25–40 intent metrics.
2. Adopt **Alembic** migrations and a structured logging/tracing layer (OpenTelemetry / correlation IDs).
3. Add configurable **circuit breaker / fallback provider** option for guaranteed SLA outside `openrouter/free`.
4. Parallelize independent read-only `get_menu` calls via `asyncio.gather` (keeping dependent calls strictly sequential).
5. Add token revocation (`POST /api/auth/logout`), refresh tokens, and rate limiting on `/api/auth/*`, `/api/eval/token`, and `/api/agent/chat`.
6. Replace the in-app `advance` order simulator with event-driven delivery status updates.
