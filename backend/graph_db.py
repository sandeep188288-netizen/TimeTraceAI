from dotenv import load_dotenv
load_dotenv()

import os
from threading import Lock
from time import monotonic
from rich import print
from langchain_neo4j import Neo4jGraph

_graph = None
_last_failure_at = 0.0
_RETRY_COOLDOWN = 60.0  # seconds before retrying a failed Neo4j connection
_graph_lock = Lock()


def get_graph():
    """Return a connected Neo4jGraph, or None if Neo4j is disabled or unavailable."""
    global _graph, _last_failure_at

    if os.getenv("USE_NEO4J", "1").strip().lower() in ("0", "false", "no"):
        return None

    uri = os.getenv("NEO4J_URI", "").strip()
    if not uri:
        return None

    with _graph_lock:
        if _graph is not None:
            return _graph

        now = monotonic()
        if _last_failure_at and (now - _last_failure_at) < _RETRY_COOLDOWN:
            return None

        try:
            _graph = Neo4jGraph(
                url=uri,
                username=os.getenv("NEO4J_USERNAME"),
                password=os.getenv("NEO4J_PASSWORD"),
                database=os.getenv("NEO4J_DATABASE")
            )
            _last_failure_at = 0.0
            print("[green]Neo4j connected successfully[/green]")
            return _graph
        except Exception as error:
            _last_failure_at = now
            print(f"[yellow]Neo4j unavailable (continuing without graph): {error}[/yellow]")
            return None


def reset_graph():
    """Clear the cached Neo4jGraph so a future call can reconnect."""
    global _graph, _last_failure_at
    with _graph_lock:
        _graph = None
        _last_failure_at = monotonic()


# Backwards-compatible module attribute (None if Neo4j is currently unavailable).
graph = get_graph()

if __name__ == "__main__":
    active_graph = get_graph()
    if active_graph is None:
        print("[yellow]Neo4j is unavailable.[/yellow]")
    else:
        result = active_graph.query("RETURN 1 AS connection")
        print(result)