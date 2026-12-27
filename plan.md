# TimeTrace AI - Deployment and Setup Plan

## Plan Overview

This plan outlines the complete setup, configuration, and deployment process for TimeTrace AI with separate frontend and backend directories. The goal is to ensure the project works correctly both locally and when deployed to the cloud (Render + Vercel), fixing the issue where turning off the PC disconnects the backend from the frontend.

---

## Step 1: Project Structure Organization ✅

**Status**: Complete

The project has been reorganized with separate directories:

```
TimeTraceAI/
├── backend/   # FastAPI backend application
│   ├── app.py
│   ├── requirements.txt
│   ├── .env
│   └── *.py (other backend modules)
└── frontend/  # React Vite frontend application
    ├── src/
    ├── package.json
    ├── .env
    └── vite.config.js
```

---

## Step 2: Backend Configuration

### 2.1 Update CORS in `backend/app.py`

The CORS middleware must read `FRONTEND_ORIGINS` from environment variables to support deployed origins:

```python
import os
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="TimeTrace AI")

# CORS configuration - read from environment
allowed_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
# Add deployed origins from environment variable
frontend_origins = os.getenv("FRONTEND_ORIGINS", "").split(",")
frontend_origins = [o.strip().rstrip("/") for o in frontend_origins if o.strip()]
allowed_origins.extend(frontend_origins)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["*"],
    allow_headers=["*"]
)
```

### 2.2 Set `FRONTEND_ORIGINS` in `backend/.env`

```dotenv
# For local development (local localhost)
FRONTEND_ORIGINS=http://localhost:5173,http://127.0.0.1:5173

# For production (deployed Vercel URL)
# FRONTEND_ORIGINS=https://timetrace-ai.vercel.app
```

### 2.3 Resilient Neo4j Connection (Never-Stop Backend)

To ensure the backend never crashes or stops if Neo4j Aura Free auto-pauses or is disabled:
- `backend/graph_db.py` uses a lazy, thread-safe `get_graph()` with a 60-second retry cooldown instead of failing at import/startup time.
- Set `USE_NEO4J=0` in `.env` (optional) to disable Neo4j completely, or leave `USE_NEO4J=1` so it automatically reconnects when Neo4j is running.
- `backend/graph_rag.py` and `backend/hybrid_rag.py` catch Neo4j errors and automatically expand Pinecone retrieval (`k=4` per year / `k=6` general) when Neo4j is unavailable.
- `backend/hybrid_answer.py` resolves `data/communications.csv` from both `backend/data/` and the repository root `data/` so full surrounding context is always recovered.
- `frontend/src/App.jsx` (`buildEvidenceGraph`) automatically renders the interactive Knowledge Graph from retrieved Pinecone evidence paths (`Year → Meeting → Document → Source`) whenever Neo4j graph sources are unavailable.

- `backend/app.py` uses per-session locks (instead of a global lock) so one user's request never blocks other users, and `/chat/stream` emits an immediate `status` NDJSON event to prevent mobile/proxy idle-stream timeouts (`network error`).
- `backend/model.py` uses a 45s per-provider timeout so stalled LLM calls fail over quickly to OpenRouter.

---

## Step 3: Frontend Configuration

### 3.1 Update `frontend/.env`

**For local development:**
```env
VITE_API_URL=http://127.0.0.1:8000
```

**For production (set on Vercel dashboard):**
```env
VITE_API_URL=https://your-render-service.onrender.com
```

### 3.2 Ensure `vite.config.js` supports production

The existing `vite.config.js` is already correct:
```js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true
  }
})
```

---

## Step 4: Local Development Setup

### 4.1 Start the Backend

```bash
cd TimeTraceAI/backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env  # Fill in credentials
python -m uvicorn app:app --host 0.0.0.0 --port 8000
```

Verify: http://127.0.0.1:8000/health should return `{"status": "ok"}`

### 4.2 Start the Frontend

```bash
cd TimeTraceAI/frontend
npm ci
cp .env.example .env  # Set VITE_API_URL=http://127.0.0.1:8000
npm run dev
```

Open: http://localhost:5173

Test: Send a message - should connect to backend and get a response.

---

## Step 5: Render Backend Deployment

### 5.1 Create Render Python Web Service

1. Go to [render.com](https://render.com) and create an account
2. Click "New +" → "Web Service"
3. Connect your GitHub repository (TimeTraceAI)
4. Configure settings:

| Setting | Value |
| --- | --- |
| **Service Type** | Python |
| **Root Directory** | `backend` |
| **Build Command** | `pip install -r requirements.txt` |
| **Start Command** | `python -m uvicorn app:app --host 0.0.0.0 --port $PORT` |
| **Health Check Path** | `/health` |
| **Python Version** | 3.12 |

### 5.2 Set Environment Variables on Render

Add all the following environment variables:

```
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id
CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
CLOUDFLARE_MODEL=@cf/qwen/qwen3.8-27b
CLOUDFLARE_EMBEDDING_MODEL=@cf/baai/bge-small-en-v1.5
CLOUDFLARE_REASONING_EFFORT=low
OPENROUTER_API_KEY=your_openrouter_api_key
OPENROUTER_MODEL=nvidia/nemotron-3-ultra-550b-a55b:free
FORCE_BACKUP_API=0
PINECONE_API_KEY=your_pinecone_api_key
PINECONE_INDEX_NAME=timetrace-ai
NEO4J_URI=neo4j+s://your-neo4j-instance.databases.neo4j.io
NEO4J_USERNAME=your_neo4j_username
NEO4J_PASSWORD=your_neo4j_password
NEO4J_DATABASE=neo4j
FRONTEND_ORIGINS=https://your-vercel-app.vercel.app
```

**Important**: `FRONTEND_ORIGINS` must match your actual Vercel deployed URL.

### 5.3 Deploy and Test

1. Click "Create Web Service"
2. Wait for deployment to complete
3. Test health endpoint: `https://your-service.onrender.com/health`
4. Test API: `curl -X POST https://your-service.onrender.com/chat -H 'Content-Type: application/json' -d '{"question":"test"}'`

---

## Step 6: Vercel Frontend Deployment

### 6.1 Create Vercel Project

1. Go to [vercel.com](https://vercel.com) and create an account
2. Click "Add New..." → "Project"
3. Import the `frontend` directory
4. Configure settings:

| Setting | Value |
| --- | --- |
| **Framework Preset** | Vite |
| **Root Directory** | `frontend` (auto-detected) |
| **Build Command** | `npm run build` |
| **Output Directory** | `dist` |

### 6.2 Set Environment Variables on Vercel

Add the following environment variable:

```
VITE_API_URL=https://your-render-service.onrender.com
```

This must match the Render backend URL.

### 6.3 Deploy

1. Click "Deploy"
2. Wait for deployment to complete
3. Note the Vercel URL (e.g., `https://timetrace-ai.vercel.app`)

### 6.3 Update Render FRONTEND_ORIGINS

Go back to Render and update `FRONTEND_ORIGINS` to include your Vercel URL:

```
FRONTEND_ORIGINS=https://timetrace-ai.vercel.app
```

Then click "Trigger deploy" on Render to redeploy.

---

## Step 7: Post-Deployment Validation

### 7.1 Test Backend Health

```bash
curl https://your-render-service.onrender.com/health
# Expected: {"status": "ok"}
```

### 7.2 Test Frontend Connection

Open the Vercel URL in a browser: `https://timetrace-ai.vercel.app`

Try sending a message:
- "Compare inflation in 2008 and 2020."
- "How did interest rates change during 2008?"

### 7.3 Verify Mobile Responsiveness

Open on mobile browser - should work without issues since both services are cloud-hosted.

### 7.4 Test Turning Off PC

The key test: Turn off your local PC. The web service should still work because:
- Backend runs on Render's servers (always on)
- Frontend runs on Vercel (always on)
- No local dependencies required

---

## Step 8: Troubleshooting Guide

### 8.1 CORS Errors

**Symptom**: Frontend shows connection error or CORS policy blocked request.

**Fix**:
1. Verify `FRONTEND_ORIGINS` on Render includes the Vercel URL
2. Verify `VITE_API_URL` on Vercel points to the correct Render URL
3. Redeploy both services

### 8.2 Backend Won't Start

**Symptom**: Render deployment fails or shows errors.

**Fix**:
1. Check Render logs for import errors
2. Verify all env vars are set correctly (no typos)
3. Ensure Pinecone and Neo4j credentials are valid
4. Check that `requirements.txt` is in the `backend/` directory

### 8.3 Frontend Can't Connect

**Symptom**: Browser shows error connecting to API.

**Fix**:
1. Check `VITE_API_URL` in Vercel dashboard
2. Verify backend is running (check Render health endpoint)
3. Look at browser dev tools → Network tab for details

### 8.4 Database Connection Failed

**Symptom**: Errors about Pinecone or Neo4j connectivity.

**Fix**:
1. Verify Pinecone API key and index name
2. Verify Neo4j connection URI, username, password
3. Ensure databases are accessible from Render's network

### 8.5 Slow Response Times

**Symptom**: API responses are slow or time out.

**Fix**:
1. Check Cloudflare Workers AI quota/availability
2. Verify OpenRouter API key has sufficient credits
3. Consider enabling caching or fallback models

---

## Step 9: Maintenance and Updates

### 9.1 Regular Updates

- Monitor Render and Vercel dashboard for deployment logs
- Update API keys before they expire
- Check for dependency updates (`pip install -r requirements.txt` update, `npm update`)
- Redeploy after changing environment variables

### 9.2 Backup Strategy

- Chat history is stored in browser `localStorage` (persists locally)
- Backend conversation state is in memory (resets on restart)
- Pinecone and Neo4j data persists in their respective cloud services

### 9.3 Cost Monitoring

- Cloudflare Workers AI has usage quotas
- OpenRouter has free tier with limits
- Pinecone has instance-based pricing
- Neo4j Aura has free tier with limitations

---

## Quick Reference Commands

### Local Development

```bash
# Start backend
cd backend && source .venv/bin/activate && uvicorn app:app --host 0.0.0.0 --port 8000

# Start frontend (in separate terminal)
cd frontend && npm run dev

# Test backend
curl http://127.0.0.1:8000/health

# Test API
curl -X POST http://127.0.0.1:8000/chat -H 'Content-Type: application/json' -d '{"question":"test"}'
```

### Render Deployment

```bash
# Set env vars (via Render dashboard or CLI)
render services set-environment-variable --service <service-id> FRONTEND_ORIGINS=https://timetrace-ai.vercel.app

# Trigger redeploy
render services sync --service <service-id>
```

### Vercel Deployment

```bash
# Set env var via Vercel CLI
vercel env add VITE_API_URL production

# Or via dashboard
# Go to Project → Settings → Environment Variables
```

---

## Success Criteria

✅ Backend deployed to Render and accessible via URL
✅ Frontend deployed to Vercel and accessible via URL
✅ `FRONTEND_ORIGINS` on Render includes Vercel URL
✅ `VITE_API_URL` on Vercel points to Render URL
✅ Can send messages from browser (desktop & mobile)
✅ Turning off local PC does NOT affect the web service
✅ CORS headers allow cross-origin requests
✅ No "frontend disconnected from backend" errors