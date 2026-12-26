# Twiggy Genie 🍽️

### AI-Powered Food Ordering with Model Context Protocol (MCP)

Twiggy Genie is an AI-powered food ordering application that allows users to discover restaurants, explore menus, customize food orders, and track deliveries using natural language.

Built with **FastAPI, React, PostgreSQL, and Model Context Protocol (MCP)**, the application connects an AI agent to a commerce backend through structured tools, while enforcing user authentication, dietary preferences, allergen restrictions, and order confirmation.

---

## ✨ Key Features

- **Natural Language Food Ordering:** Find restaurants and dishes through conversational requests.
- **Restaurant Discovery:** Search and filter restaurants based on city, cuisine, ratings, price, and availability.
- **Menu Exploration:** View dishes, prices, preparation times, dietary types, and allergen information.
- **Smart Cart Management:** Add, review, and modify items before ordering.
- **Order Preview & Confirmation:** Review order details before placing an order.
- **Order Tracking:** Follow the order lifecycle from placement to delivery.
- **User Authentication:** Secure registration, login, and user-specific data access.
- **Dietary Guardrails:** Enforce vegetarian, Jain, eggetarian, non-vegetarian, and allergen restrictions.

## 🧠 MCP Integration

Twiggy Genie uses the Model Context Protocol to expose commerce operations as structured tools to an AI agent.

The MCP server uses Streamable HTTP transport and exposes exactly eight tools:

| MCP Tool | Purpose |
|---|---|
| `search_restaurants` | Discover restaurants |
| `get_menu` | Retrieve restaurant menus |
| `add_to_cart` | Add dishes to the cart |
| `view_cart` | Review cart contents |
| `preview_order` | Generate an order preview |
| `place_order` | Place a confirmed order |
| `track_order` | Track order status |
| `cancel_order` | Cancel an eligible order |

**MCP Endpoint:** `/mcp`

The server uses bearer-token authentication to associate tool requests with individual users.

## 🔐 Safety & Order Validation

The application implements backend-enforced safeguards:

- User-specific carts and orders.
- Dietary preference validation.
- Allergen checks before order placement.
- Explicit confirmation before placing an order.
- Confirmation ID validation with expiration and single-use enforcement.
- Additional confirmation for orders exceeding ₹2,000.
- Closed restaurants cannot accept new orders.
- Restaurant-provided text is treated as untrusted data.

These checks are enforced by the backend rather than relying only on AI-generated instructions.

## 🏗️ Architecture

```text
              React Frontend
                    |
                    v
             FastAPI Backend
                    |
          +---------+---------+
          |                   |
          v                   v
     AI Agent             Commerce API
          |                   |
          v                   v
     MCP Client          PostgreSQL
          |
          v
   MCP Streamable HTTP
          |
          v
   Eight Commerce Tools
          |
          v
     Database Layer
```

The AI agent interacts with commerce operations through MCP tools instead of directly accessing the database.

## 🛠️ Technology Stack

**Frontend**
- React
- Vite
- JavaScript
- CSS

**Backend**
- Python
- FastAPI
- SQLAlchemy
- Pydantic

**Database**
- SQLite for local development
- PostgreSQL for cloud database deployment

**AI & Integration**
- Ollama
- Llama 3.2
- Model Context Protocol (MCP)
- Streamable HTTP transport

**Tools**
- Git and GitHub
- PowerShell
- REST APIs

## 📊 Dataset

The project uses a food-ordering dataset containing:

| Dataset | Records |
|---|---:|
| Restaurants | 120 |
| Dishes | 3,000 |
| Dish Allergens | 3,133 |
| Sample User Intents | 40 |

The restaurant dataset covers six Indian cities:
- Bengaluru
- Mumbai
- Delhi
- Hyderabad
- Chennai
- Pune

## 🚀 Local Setup

### Prerequisites

- Python 3.12+
- Node.js and npm
- Git
- Ollama (for local AI agent functionality)

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_GITHUB_USERNAME/twiggy-genie.git
cd twiggy-genie
```

### 2. Install backend dependencies

```bash
python -m pip install -r requirements.txt
```

### 3. Configure environment variables

Create a `.env` file using `.env.example` as a reference.

Configure the database URL and other required application settings.

For local development, SQLite is supported by default.

For PostgreSQL, configure your PostgreSQL connection string through `DATABASE_URL`.

**Never commit `.env` or database credentials.**

### 4. Load the dataset

For local SQLite development:

```bash
python -m backend.seed
```

For PostgreSQL:

```bash
python -m backend.seed --require-postgres
```

Make sure the correct database URL is configured before running the seed command.

### 5. Start the backend

```bash
uvicorn backend.main:app --reload
```

Backend API documentation:

```text
http://localhost:8000/docs
```

### 6. Start the frontend

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the local URL displayed by Vite.

### 7. Configure the local AI model

Install and run Ollama with the `llama3.2:latest` model for local agent functionality.

The AI agent requires a reachable Ollama service. A locally running Ollama instance is not automatically accessible to a cloud-hosted backend.

## 📁 Project Structure

```text
twiggy-genie/
│
├── backend/
│   ├── main.py
│   ├── database.py
│   ├── models.py
│   ├── schemas.py
│   ├── auth.py
│   ├── seed.py
│   ├── commerce.py
│   ├── routes_commerce.py
│   ├── mcp_server.py
│   ├── agent.py
│   ├── routes_agent.py
│   └── evaluate.py
│
├── frontend/
│   ├── public/
│   ├── src/
│   └── package.json
│
├── requirements.txt
├── .env.example
├── .gitignore
├── ARCHITECTURE.md
└── README.md
```

## 🧪 Evaluation

The project includes an evaluation framework designed to test food-ordering intents and measure agent performance, tool usage, latency, and safety violations.

Live evaluation results will be documented here after running the evaluation suite against the configured AI model and MCP server.

## 🔮 Future Improvements

- Cloud-hosted AI model integration.
- Voice-based food ordering.
- Group ordering and shared carts.
- Real-time delivery location updates.
- Multilingual conversational ordering.
- Expanded agent evaluation and optimization.

## 👩‍💻 Author

**Padma Sree Rajavel**

B.Tech – Artificial Intelligence and Data Science

- GitHub: [@Padmasree96](https://github.com/Padmasree96)
- LinkedIn: [Padma Sree Rajavel](https://www.linkedin.com/in/padmasreer/)

---

*Twiggy Genie — Making food ordering conversational, intelligent, and safer.*
