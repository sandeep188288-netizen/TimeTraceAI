# TimeTrace AI

**Temporal intelligence for historical economic research.**

TimeTrace AI is an AI-powered research assistant that explores historical Federal Reserve communications using temporal reasoning, semantic retrieval and knowledge graphs. It combines vector and graph evidence to answer questions about monetary policy, inflation, interest rates and economic events, with traceable source citations.

**Developed by Sandeep Kushwaha**

## Features

- Hybrid GraphRAG: Pinecone semantic search combined with Neo4j knowledge graph retrieval.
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
| Deployment target | Render (backend), Vercel (frontend) |

## Dataset and retrieval

The project uses historical Federal Open Market Committee (FOMC) communications, including statements and minutes. The interface describes the dataset as covering 2000–2026. The existing Pinecone production namespace, `timetrace-full`, contains 17,595 vectors as observed during local testing; a separate test namespace contains 1,741 vectors.

The graph represents relationships between years, meetings, documents and topics. Vector evidence and graph evidence are combined when relevant. The original CSV is also used to recover surrounding source context where an unambiguous match is available.

Federal Reserve source material: [FOMC calendars, statements and minutes](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm).

## Project structure

```text
TimeTraceAI/
├── app.py                 # FastAPI application and streaming endpoints
├── model.py               # Cloud LLM integration and fallback
├── embeddings.py          # Cloud embedding adapter
├── query_parser.py        # Structured temporal query parsing
├── hybrid_answer.py       # LangGraph workflow, answer and evidence review
├── hybrid_rag.py          # Hybrid retrieval
├── vector_db.py           # Pinecone connection
├── graph_db.py            # Neo4j connection
├── graph_rag.py           # Graph retrieval
├── temporal_rag.py        # Temporal retrieval utilities
├── ingestion.py          # Data ingestion utilities
├── extract_topics.py      # Topic extraction
├── store_graph.py         # Graph population utilities
├── store_vectors.py       # Vector population utilities
├── data/
│   ├── communications.csv
│   └── cleaned_communications.csv
├── frontend/
│   ├── src/
│   ├── public/
│   ├── package.json
│   └── .env.example
├── requirements.txt
├── .env.example
└── README.md
```

## Local setup

### Prerequisites

- Python 3.12 (tested locally)
- Node.js 24 and npm (tested locally)
- Cloudflare Workers AI credentials, an OpenRouter API key, Pinecone and Neo4j access
- An existing compatible Pinecone index and populated Neo4j database, or separately prepared databases

### 1. Clone the repository

```bash
git clone https://github.com/sandeep188288-netizen/TimeTraceAI.git
cd TimeTraceAI
```

### 2. Install backend dependencies

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

On Windows PowerShell, activate with `.venv\Scripts\Activate.ps1`.

### 3. Configure backend environment variables

Fill in your own credentials in `.env`:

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
FRONTEND_ORIGINS=
```

Model identifiers above reflect the tested configuration; provider availability may change. Use a compatible index with 384 dimensions, cosine similarity and the expected namespace. Do not rerun ingestion against an existing populated database unnecessarily. Never commit real credentials.

### 4. Start the backend

```bash
python -m uvicorn app:app --host 127.0.0.1 --port 8000
```

- Health check: http://127.0.0.1:8000/health
- API documentation: http://127.0.0.1:8000/docs

### 5. Start the frontend

In a second terminal, from the project root:

```bash
cd frontend
npm ci
cp .env.example .env
```

Set `VITE_API_URL=http://127.0.0.1:8000` in `frontend/.env`, then run:

```bash
npm run dev
```

Open http://localhost:5173. To verify the production build, run `npm run build` inside `frontend`.

## API endpoints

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

## Example research questions

- Compare Federal Reserve monetary policy in 2008 and 2022.
- How did interest rates change during 2008?
- What happened to monetary policy in 2020?
- Explain monetary policy changes from 2008 to 2010.
- Compare inflation-related policy discussions in 2008 and 2020.

## Deployment

The following is the intended cloud deployment configuration. Live deployment is not yet verified.

### Backend — Render

- Service type: Python web service
- Root directory: repository root
- Build command: `pip install -r requirements.txt`
- Start command: `python -m uvicorn app:app --host 0.0.0.0 --port $PORT`
- Health check path: `/health`
- Python version: use the tested Python 3.12 series
- Configure backend secrets as environment variables in the dashboard.

### Frontend — Vercel

- Root directory: `frontend`
- Framework: Vite
- Build command: `npm run build`
- Output directory: `dist`
- Environment variable: `VITE_API_URL` set to the deployed Render backend base URL.

Set `FRONTEND_ORIGINS` on Render to the actual Vercel frontend origin and redeploy if needed. Only put public configuration in Vite environment variables; never expose private API keys to the browser.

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
