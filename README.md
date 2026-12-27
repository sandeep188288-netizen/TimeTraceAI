# TimeTrace AI

**Temporal intelligence for historical economic research.**

TimeTrace AI is an AI-powered research assistant that explores historical Federal Reserve communications using temporal reasoning, semantic retrieval and knowledge graphs. It combines vector and graph evidence to answer questions about monetary policy, inflation, interest rates and economic events, with traceable source citations.

**Developed by Sandeep Kushwaha**

## Features

- Hybrid GraphRAG: Pinecone semantic search combined with optional/resilient Neo4j knowledge graph retrieval (automatically continues with expanded Pinecone + CSV context if Neo4j is paused or disabled).
- Temporal query understanding: single-year research, multi-year comparisons and timelines.
- LangGraph agent for research routing and conversational follow-up questions.
- Cloudflare Workers AI for Qwen inference, with OpenRouter as an LLM fallback.
- Cloud-based BGE embeddings compatible with the existing 384-dimensional Pinecone index.
- Model-assisted evidence review and structural citation validation; unsupported or invalidly cited blocks are filtered.
- Clickable citations, retrieved source excerpts, interactive knowledge graph and evidence timeline.
- React chat interface with local chat history, dark/light mode and responsive layout.
- FastAPI streaming endpoint using newline-delimited JSON (NDJSON).
- Parallel vector and graph retrieval with an in-process retrieval cache.

## Architecture

```mermaid
flowchart TD
    U[User] --> UI[React + Vite]
    UI --> API[FastAPI]
    API --> A[LangGraph agent]
    A --> R{Research or chat?}
    R -->|Research| Q[Structured query parsing]
    Q --> H[Hybrid retrieval]
    H --> E[Cloudflare BGE embeddings]
    E --> P[(Pinecone)]
    H --> N[(Neo4j)]
    P --> C[Evidence assembly]
    N --> C
    C --> L[LLM answer generation]
    R -->|Chat| M[LLM conversation]
    L --> V[Evidence review and citation validation]
    V --> API
    M --> API
    L -.-> F[Cloudflare Qwen / OpenRouter fallback]
    V -.-> F
```

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS, Lucide React, React Markdown |
| Backend | Python 3.12, FastAPI, Uvicorn, Pydantic |
| AI orchestration | LangChain, LangGraph, Instructor |
| Language models | Cloudflare Workers AI Qwen, OpenRouter fallback |
| Embeddings | BGE-small-en-v1.5, 384 dimensions |
| Vector database | Pinecone |
| Graph database | Neo4j |
| Deployment | Backend: Render | Frontend: Vercel |

## Project Structure

The project is now organized with separate frontend and backend directories:

```text
TimeTraceAI/
├── backend/                 # Backend FastAPI application
│   ├── app.py              # FastAPI application and streaming endpoints
│   ├── requirements.txt    # Python dependencies
│   ├── .env               # Backend environment variables
│   ├── .env.example        # Backend env vars template
│   ├── model.py            # Cloud LLM integration and fallback
│   ├── embeddings.py       # Cloud embedding adapter
│   ├── query_parser.py     # Structured temporal query parsing
│   ├── hybrid_answer.py    # LangGraph workflow, answer and evidence review
│   ├── hybrid_rag.py       # Hybrid retrieval
│   ├── vector_db.py        # Pinecone connection
│   ├── graph_db.py         # Neo4j connection
│   ├── graph_rag.py        # Graph retrieval
│   ├── temporal_rag.py     # Temporal retrieval utilities
│   ├── ingestion.py        # Data ingestion utilities
│   ├── extract_topics.py   # Topic extraction
│   ├── store_graph.py      # Graph population utilities
│   └── store_vectors.py    # Vector population utilities
│
├── frontend/               # Frontend React application
│   ├── src/               # React source files
│   │   ├── App.jsx        # Main application component
│   │   ├── main.jsx       # Entry point
│   │   └── ...            # Other components
│   ├── public/            # Public assets
│   ├── package.json       # Node dependencies
│   ├── vite.config.js     # Vite configuration
│   ├── .env               # Frontend environment variables
│   └── .env.example       # Frontend env vars template
│
├── data/                  # Dataset files
│   ├── communications.csv
│   └── cleaned_communications.csv
│
├── README.md              # Project documentation
└── plan.md               # Deployment and setup plan
```

## Local Setup

### Prerequisites

- Python 3.12 (tested locally)
- Node.js 20+ and npm (tested locally)
- Cloudflare Workers AI credentials, an OpenRouter API key, Pinecone and Neo4j access
- An existing compatible Pinecone index and populated Neo4j database, or separately prepared databases

### 1. Backend Setup

```bash
cd TimeTraceAI/backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

Fill in your credentials in `backend/.env`:
```dotenv
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_MODEL=@cf/qwen/qwen3.8-27b
CLOUDFLARE_EMBEDDING_MODEL=@cf/baai/bge-small-en-v1.5
CLOUDFLARE_REASONING_EFFORT=low
OPENROUTER_API_KEY=
OPENROUTER_MODEL=nvidia/nemotron-3-ultra-550b-a55b:free
FORCE_BACKUP_API=0
PINECONE_API_KEY=
PINECONE_INDEX_NAME=timetrace-ai
NEO4J_URI=
NEO4J_USERNAME=
NEO4J_PASSWORD=
NEO4J_DATABASE=neo4j
USE_NEO4J=1
FRONTEND_ORIGINS=
```

> **Note:** If Neo4j is paused or unavailable (e.g., AuraDB Free auto-pause), the backend automatically continues using expanded Pinecone vector search + full CSV context and retries Neo4j every 60 seconds. Set `USE_NEO4J=0` to disable Neo4j completely.

### 2. Start the Backend

```bash
python -m uvicorn app:app --host 0.0.0.0 --port 8000
```

- Health check: http://127.0.0.1:8000/health
- API docs: http://127.0.0.1:8000/docs

### 3. Frontend Setup

```bash
cd TimeTraceAI/frontend
npm ci
cp .env.example .env
```

Set the API URL in `frontend/.env`:
- **Local development**: `VITE_API_URL=http://127.0.0.1:8000`
- **Production**: `VITE_API_URL=https://your-render-url.onrender.com`

### 4. Start the Frontend

```bash
npm run dev
```

Open http://localhost:5173 to access the application.

## API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/` | Service information |
| GET | `/health` | Health check |
| POST | `/chat` | Standard JSON response |
| POST | `/chat/stream` | NDJSON streaming response with evidence events |
| GET | `/docs` | Interactive API documentation |

Example request:

```bash
curl -X POST http://127.0.0.1:8000/chat \
  -H 'Content-Type: application/json' \
  -d '{"question":"Compare Federal Reserve monetary policy in 2008 and 2022.","session_id":"demo-session"}'
```

## Deployment

### Backend — Render

1. Create a new Python web service on Render
2. **Root Directory**: `backend` folder
3. **Build Command**: `pip install -r requirements.txt`
4. **Start Command**: `python -m uvicorn app:app --host 0.0.0.0 --port $PORT`
5. **Health Check Path**: `/health`
6. **Python Version**: 3.12

**Environment Variables on Render:**
```
CLOUDFLARE_ACCOUNT_ID=your_account_id
CLOUDFLARE_API_TOKEN=your_api_token
CLOUDFLARE_MODEL=@cf/qwen/qwen3.8-27b
CLOUDFLARE_EMBEDDING_MODEL=@cf/baai/bge-small-en-v1.5
CLOUDFLARE_REASONING_EFFORT=low
OPENROUTER_API_KEY=your_openrouter_key
OPENROUTER_MODEL=nvidia/nemotron-3-ultra-550b-a55b:free
FORCE_BACKUP_API=0
PINECONE_API_KEY=your_pinecone_key
PINECONE_INDEX_NAME=timetrace-ai
NEO4J_URI=neo4j+s://your.neo4j.instance
NEO4J_USERNAME=your_neo4j_username
NEO4J_PASSWORD=your_neo4j_password
NEO4J_DATABASE=neo4j
FRONTEND_ORIGINS=https://your-vercel-app.vercel.app
```

### Frontend — Vercel

1. Import the `frontend` directory as a new Vercel project
2. **Framework**: Vite
3. **Build Command**: `npm run build`
4. **Output Directory**: `dist`

**Environment Variable on Vercel:**
```
VITE_API_URL=https://your-render-service-url.onrender.com
```

### Critical CORS Configuration

The backend reads `FRONTEND_ORIGINS` from environment to allow cross-origin requests. Make sure to:

1. Set `FRONTEND_ORIGINS` on Render to your Vercel app URL
2. Example: `FRONTEND_ORIGINS=https://timetrace-ai.vercel.app`
3. Redeploy both services after changing environment variables

## API Usage

### Chat (Streaming)

```bash
curl -X POST http://127.0.0.1:8000/chat/stream \
  -H 'Content-Type: application/json' \
  -d '{"question":"Compare inflation in 2008 and 2020."}'
```

### Health Check

```bash
curl http://127.0.0.1:8000/health
```

## Example Research Questions

- Compare Federal Reserve monetary policy in 2008 and 2022.
- How did interest rates change during 2008?
- What happened to monetary policy in 2020?
- Explain monetary policy changes from 2008 to 2010.
- Compare inflation-related policy discussions in 2008 and 2020.

## Limitations and responsible use

- Results depend on the available historical documents and retrieval quality; evidence timelines are not complete historical records.
- Model-assisted review and citation validation reduce unsupported output but do not guarantee factual accuracy. Inspect source excerpts before relying on an answer.
- Free cloud services may have quotas, cold starts, model availability changes or interruptions. The fallback applies to LLM inference, not to every external dependency.
- Backend conversation state and retrieval cache are in memory and may reset on restart. Browser chat history is stored locally.
- Public deployment should include appropriate abuse prevention and rate limits before broad production use.
- Intended for research and educational purposes, not financial advice.

## Author

**Sandeep Kushwaha**  
GitHub: [sandeep188288-netizen](https://github.com/sandeep188288-netizen)

---

*Explore history. Understand change.*
