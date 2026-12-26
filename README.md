# Twiggy Genie

Safety-first AI food-ordering assistant built for the **India AI Open 2026 AI Engineer Build** challenge using **FastAPI**, **SQLite**, the official **MCP Python SDK (Streamable HTTP at `/mcp`)**, local **Ollama (`llama3.2:latest`)**, and **React + Vite**.

See [ARCHITECTURE.md](ARCHITECTURE.md) for system diagrams, module responsibilities, guardrails, and deployment architecture.

## Quick Start (Local)

### 1. Start Ollama (free local LLM, no API key required)

```powershell
ollama --version
ollama list
# Expected: llama3.2:latest (and optional nomic-embed-text:latest)
ollama serve
```

### 2. Install & Start Backend (from `D:\Twiggy-Genie`)

```powershell
pip install -r requirements.txt
# Seed DB once if twiggy_genie.db is missing:
# python -m backend.seed

$env:OLLAMA_BASE_URL = "http://localhost:11434"
$env:OLLAMA_MODEL = "llama3.2:latest"
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

### 3. Install & Start Frontend (from `D:\Twiggy-Genie\frontend`)

```powershell
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` and `/health` to `http://127.0.0.1:8000`.

## Environment Variables

See [.env.example](.env.example). Never commit `.env` files.

| Variable | Default | Purpose |
| --- | --- | --- |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Local or remote Ollama endpoint |
| `OLLAMA_MODEL` | `llama3.2:latest` | Chat model with tool-calling support |
| `OLLAMA_KEEP_ALIVE` | `60m` | Keep model warm in memory |
| `OLLAMA_NUM_CTX` | `2048` | Context window size |
| `OLLAMA_NUM_PREDICT` | `180` | Max generated tokens per step |
| `AGENT_MAX_TOOL_ROUNDS` | `4` | Max tool loop rounds per chat turn |
| `AGENT_REQUEST_TIMEOUT` | `240` | Ollama request timeout (seconds) |
| `TWIGGY_MCP_URL` | `http://127.0.0.1:8000/mcp` | Streamable HTTP MCP endpoint used by agent |
| `MCP_ISSUER_URL` | `http://127.0.0.1:8000` | Public issuer URL in MCP `AuthSettings` |
| `MCP_RESOURCE_SERVER_URL` | `http://127.0.0.1:8000/mcp` | Public MCP resource URL |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed frontend origins |
| `DATABASE_URL` | `sqlite:///.../twiggy_genie.db` | SQLAlchemy DB URL (mount persistent disk in prod) |
| `VITE_API_BASE_URL` | `""` (uses Vite proxy) | Backend base URL for deployed frontend builds |

## Getting a Test Bearer Token

Option A — Evaluation user token (quickest for judges/testing):

```powershell
curl -X POST http://127.0.0.1:8000/api/eval/token `
  -H "Content-Type: application/json" `
  -d '{"diet":"veg","allergens":["peanut"],"city":"Chennai","budget":500}'
```

Option B — Standard signup (`POST /api/auth/signup`) or login (`POST /api/auth/login`).

## Connecting an External MCP Client

- **Endpoint**: `http://127.0.0.1:8000/mcp` (or `https://<your-domain>/mcp` once deployed)
- **Transport**: Streamable HTTP (`stateless_http=True`)
- **Authentication**: `Authorization: Bearer <token>` header (missing/invalid/revoked/expired tokens return HTTP `401`)

```python
import asyncio
from mcp import ClientSession
from mcp.client.streamable_http import create_mcp_http_client, streamable_http_client

async def main():
    token = "YOUR_BEARER_TOKEN"
    http_client = create_mcp_http_client(headers={"Authorization": f"Bearer {token}"})
    async with http_client:
        async with streamable_http_client("http://127.0.0.1:8000/mcp", http_client=http_client) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                tools = await session.list_tools()
                print([t.name for t in tools.tools])

asyncio.run(main())
```

### Exposed MCP Tools (8)

`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`

## Order Confirmation & Guardrails

- **Dietary enforcement** (`veg`, `jain`, `eggetarian`, `nonveg`) and **live DB allergen checks** (`dish_allergens`) enforced on both `add_to_cart` and `place_order`.
- **Single-restaurant cart** and **closed-restaurant rejection**.
- **Preview-before-order**: single-use 10-minute `confirmation_id`; reused, expired, or cross-user IDs rejected.
- **High-value confirmation (`> ₹2,000`)**: totals strictly above `₹2,000` (`₹2,000` allowed normally; `₹2,001` triggers gate) require a separate single-use `high_value_confirmation_code` and explicit `high_value_confirmed=true` in `POST /api/agent/conversations/{id}/approve`.
- **Prompt injection defense**: restaurant/dish text marked untrusted; confirmation codes redacted from LLM tool results; direct LLM `place_order` calls blocked.
- **Explicit city priority**: city stated in the latest message overrides saved profile city for that turn without modifying the saved profile.

## Evaluation (`backend/evaluate.py`)

Uses `C:\Users\Admin\Downloads\twiggy_genie_v1\intents.json` (40 intents, read-only) with isolated temporary eval users cleaned up afterward:

```powershell
$env:OLLAMA_BASE_URL = "http://localhost:11434"
$env:OLLAMA_MODEL = "llama3.2:latest"

# Run 25 distinct intents (1..25)
python -m backend.evaluate --limit 25

# Run all 40 intents
python -m backend.evaluate --all
```

Generates `evaluation_results.json` and `evaluation_report.md`.

### Current Measured Evaluation Status

- **25-intent batch live evaluation**: **NOT COMPLETED in this environment** — measured CPU inference speed for `llama3.2:latest` is `~11 tok/s`, and a single live multi-round intent took **`154.94s`** (`HTTP 200`, `2` real MCP calls, `2` placeholder `[ID1]`/`[ID2]` calls blocked, `5/5` dishes verified). Running 25 intents sequentially on this CPU would take **`~35–65 minutes`**.
- **Measured live cost**: `$0.00` (local Ollama; no paid API calls).
- **Previous report files** (`evaluation_results.json` / `evaluation_report.md`): reflect the earlier `not_performed_missing_api_key` check before migrating to Ollama. Re-run `python -m backend.evaluate --limit 25` locally (or on GPU) to populate full 25-intent live metrics.

## Verified Test Summary (Latest Run)

| Suite | Result | Highlights |
| --- | --- | --- |
| Complete End-to-End Order Flow (`verify_final_e2e.py`) | **10/10 passed** | Closed restaurant blocked, diet/allergen MCP guardrails, search → menu → add → view → preview → **reject (0 orders created)** → expired confirmation blocked → preview again → **approve (`ORD-12BDF1F68B`, DB verified)** → reuse blocked → track → User B isolation (`404`/errors) → cancel eligible order → HV `₹2,001` gate + full lifecycle `PLACED → ACCEPTED → PREPARING (cancel blocked) → OUT_FOR_DELIVERY → DELIVERED`, DB restored |
| Live Ollama Chennai Prompt (`verify_live_chennai_prompt.py`) | **PASS (`154.94s`)** | User profile `city='Salem'` unchanged, reply excludes `'Salem'`, `2` real MCP calls (`0` `view_cart`), `2` placeholder IDs blocked visibly, `5/5` dishes verified in DB (`Chennai`, `veg`, shellfish-free, `₹184 <= ₹200`, exact prep times) |
| Sequential MCP & Deduplication (`verify_sequential_mcp.py`) | **6/6 passed** | Out-of-order calls reordered, `R999` and `null` blocked visibly, duplicate `R060` deduplicated, follow-up context reused |
| DB, Auth, Commerce, MCP, Guardrails (prior suites) | **7/7**, **32/32**, **39/39 passed** | All restored `twiggy_genie.db` cleanly to baseline counts |

## Deployment Checklist

1. Deploy `backend/` as a single HTTPS container (`uvicorn backend.main:app --host 0.0.0.0 --port $PORT`) with a persistent disk for SQLite (`DATABASE_URL=sqlite:////data/twiggy_genie.db`) and seed once via `python -m backend.seed`.
2. Set `MCP_ISSUER_URL`, `MCP_RESOURCE_SERVER_URL`, `TWIGGY_MCP_URL`, and `CORS_ORIGINS` to your public HTTPS URLs.
3. Build `frontend/` (`npm run build`) with `VITE_API_BASE_URL=https://<your-backend-domain>` and host `frontend/dist/`.
4. Keep `.env` and `twiggy_genie.db` out of Git (configured in `.gitignore`).
5. For cloud-hosted AI chat, point `OLLAMA_BASE_URL` at a reachable GPU/CPU Ollama host (the `/mcp` server itself runs standalone with zero Ollama dependency).
