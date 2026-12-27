
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from pydantic import BaseModel, Field
from langchain_core.messages import HumanMessage
from hybrid_answer import agent

from uuid import uuid4
from threading import Lock
from collections import defaultdict
from contextlib import closing
import json
import os
from dotenv import load_dotenv

load_dotenv()


app = FastAPI(title="TimeTrace AI")


# CORS configuration
allowed_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
allowed_origins.extend(
    origin.strip().rstrip("/")
    for origin in os.getenv("FRONTEND_ORIGINS", "").split(",")
    if origin.strip()
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["*"],
    allow_headers=["*"]
)


# Per-session lock so concurrent requests on different sessions never block each other.
_session_locks = defaultdict(Lock)
_locks_guard = Lock()


def get_session_lock(session_id: str) -> Lock:
    with _locks_guard:
        return _session_locks[session_id]


# Request model
class ChatRequest(BaseModel):

    question: str = Field(min_length=1)
    session_id: str | None = None


# Home endpoint
@app.get("/")
def home():

    return {
        "name": "TimeTrace AI",
        "status": "running"
    }


@app.get("/health")
def health():
    return {"status": "ok"}


# Normal chat endpoint
@app.post("/chat")
def chat(request: ChatRequest):

    session_id = request.session_id or str(uuid4())

    config = {
        "configurable": {
            "thread_id": session_id
        }
    }

    try:

        with get_session_lock(session_id):

            result = agent.invoke(
                {
                    "messages": [
                        HumanMessage(content=request.question)
                    ]
                },
                config=config
            )

        return {
            "question": request.question,
            "answer": result["messages"][-1].content,
            "action": result["action"],
            "resolved_question": result["question"],
            "session_id": session_id
        }

    except Exception as e:

        print("Error:", e)

        raise HTTPException(
            status_code=500,
            detail="Answer generation failed"
        )


# Streaming chat endpoint
@app.post("/chat/stream")
def chat_stream(request: ChatRequest):

    session_id = request.session_id or str(uuid4())

    config = {
        "configurable": {
            "thread_id": session_id
        }
    }

    def encode(data):

        return json.dumps(
            data,
            ensure_ascii=False
        ) + "\n"

    def stream_response():

        action = ""
        resolved_question = request.question
        answer = None

        # Emit an immediate status event so proxies/mobile browsers keep the stream open.
        yield encode({
            "type": "status",
            "message": "Processing request..."
        })

        try:

            with get_session_lock(session_id):

                with closing(agent.stream(
                    {
                        "messages": [
                            HumanMessage(
                                content=request.question
                            )
                        ]
                    },
                    config=config,
                    stream_mode=["custom", "updates"]
                )) as events:

                    for mode, data in events:

                        # Stream generated tokens
                        if mode == "custom":

                            yield encode(data)

                        # LangGraph state updates
                        elif mode == "updates":

                            if "decide" in data:

                                decision = data["decide"]

                                action = decision["action"]
                                resolved_question = decision["question"]

                                yield encode({
                                    "type": "meta",
                                    "action": action,
                                    "resolved_question": resolved_question
                                })

                            node = (
                                data.get("research")
                                or data.get("chat")
                            )

                            if node:

                                answer = node["messages"][-1].content

                if answer is None:

                    raise RuntimeError(
                        "No answer generated"
                    )

                # Final response
                yield encode({
                    "type": "done",
                    "answer": answer,
                    "action": action,
                    "resolved_question": resolved_question,
                    "session_id": session_id
                })

        except Exception as e:

            print("Streaming error:", e)

            yield encode({
                "type": "error",
                "message": "Answer generation failed"
            })

    return StreamingResponse(
        stream_response(),
        media_type="application/x-ndjson",
        headers={
            "Cache-Control": "no-cache"
        }
    )
