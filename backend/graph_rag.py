from rich import print
from graph_db import get_graph, reset_graph


def graph_search(topic, year):
    graph = get_graph()
    if graph is None:
        return []

    try:
        results = graph.query("""
        MATCH (y:TTYear)-[:TT_HAS_MEETING]->(m:TTMeeting)
        -[:TT_HAS_DOCUMENT]->(d:TTDocument)
        -[r:TT_MENTIONS]->(t:TTTopic)

        WHERE y.year = $year
        AND toLower(t.name) CONTAINS toLower($topic)

        RETURN y.year AS year,
           toString(m.date) AS meeting_date,
           toString(d.release_date) AS release_date,
           d.type AS type,
           d.id AS document_id,
           t.name AS topic,
           r.evidence AS evidence

        ORDER BY m.date DESC
        LIMIT 3
        """, params={
            "topic": topic,
            "year": year
        })
        return results
    except Exception as error:
        print(f"[yellow]Neo4j query failed (continuing with vector results): {error}[/yellow]")
        reset_graph()
        return []


if __name__ == "__main__":

    topic = input("Enter topic: ")
    year = int(input("Enter year: "))

    results = graph_search(topic, year)

    for result in results:
        print(result)
