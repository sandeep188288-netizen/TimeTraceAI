from rich import print
from vector_db import vector_store
from graph_db import get_graph
from graph_rag import graph_search
from query_parser import parse_query
from concurrent.futures import ThreadPoolExecutor
from time import perf_counter, monotonic
from collections import OrderedDict
from copy import deepcopy
from threading import Lock


# Cache retrieved evidence only, not generated answers.
CACHE_TTL = 600  # seconds (10 minutes)
CACHE_MAX_SIZE = 32
retrieval_cache = OrderedDict()
cache_lock = Lock()


def hybrid_search(question, query=None):

    if query is None:
        query = parse_query(question)

    print("Intent:", query.intent)
    print("Years:", query.years)
    print("Topic:", query.topic)

    # Use the resolved question and all retrieval constraints.
    key = (query.question, query.intent, tuple(query.years), query.topic)

    with cache_lock:
        now = monotonic()
        # Remove expired entries.
        for old_key in list(retrieval_cache):
            if retrieval_cache[old_key][0] <= now:
                del retrieval_cache[old_key]

        if key in retrieval_cache:
            _, cached_results = retrieval_cache[key]
            retrieval_cache.move_to_end(key)
            print("Retrieval cache: HIT")
            return deepcopy(cached_results)

    print("Retrieval cache: MISS")
    search_question = query.question
    topic = " ".join(query.topic.lower().split())
    policy_query = "monetary policy" in topic
    graph_topic = "monetary policy" if policy_query else topic

    if policy_query:
        search_question += (
            " federal funds rate target range "
            "rate hikes cuts tightening easing"
        )

    def vector_search():
        start = perf_counter()
        results = []
        neo4j_available = get_graph() is not None
        per_year_k = 2 if neo4j_available else 4
        no_year_k = 4 if neo4j_available else 6

        # Compute the embedding once and reuse it for each year.
        embedding = vector_store.embeddings.embed_query(search_question)

        if query.years:
            for year in query.years:
                filters = {"year": {"$eq": year}}

                if policy_query:
                    filters["Type"] = {"$eq": "Statement"}

                docs = vector_store.similarity_search_by_vector(
                    embedding=embedding,
                    k=per_year_k,
                    filter=filters
                )
                if policy_query and len(docs) < per_year_k:
                    extra_docs = vector_store.similarity_search_by_vector(
                        embedding=embedding, k=per_year_k, filter={"year": {"$eq": year}}
                    )
                    seen_content = {d.page_content for d in docs}
                    for d in extra_docs:
                        if d.page_content not in seen_content:
                            docs.append(d)
                            seen_content.add(d.page_content)
                        if len(docs) >= per_year_k:
                            break
                results.extend(docs)
        else:
            results = vector_store.similarity_search_by_vector(
                embedding=embedding,
                k=no_year_k
            )

        print("Pinecone time:", round(perf_counter() - start, 2), "sec")
        return results

    def neo4j_search():
        start = perf_counter()
        results = []

        try:
            if query.topic:
                for year in query.years:
                    matches = graph_search(graph_topic, year)
                    if not matches and graph_topic != topic:
                        matches = graph_search(topic, year)
                    results.extend(matches)
            print("Graph topic:", graph_topic)
        except Exception as error:
            print(f"[yellow]Neo4j search skipped: {error}[/yellow]")
            results = []

        print("Neo4j time:", round(perf_counter() - start, 2), "sec")
        return results

    # Keep Pinecone and Neo4j retrieval parallel.
    with ThreadPoolExecutor(max_workers=2) as executor:
        vector_future = executor.submit(vector_search)
        graph_future = executor.submit(neo4j_search)
        vector_results = vector_future.result()
        graph_results = graph_future.result()

    results = (vector_results, graph_results)

    # Do not cache exceptions or empty evidence.
    if vector_results or graph_results:
        with cache_lock:
            retrieval_cache[key] = (monotonic() + CACHE_TTL, deepcopy(results))
            retrieval_cache.move_to_end(key)
            while len(retrieval_cache) > CACHE_MAX_SIZE:
                retrieval_cache.popitem(last=False)

    return results


if __name__ == "__main__":
    while True:
        question = input("You: ").strip()
        if question.lower() == "exit":
            break
        if not question:
            continue
        vectors, graphs = hybrid_search(question)
        print("Vector results:", len(vectors))
        print("Graph results:", len(graphs))
