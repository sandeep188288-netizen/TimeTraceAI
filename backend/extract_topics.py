import pandas as pd
import time
from rich import print
from pydantic import BaseModel, Field
from query_parser import client
from graph_db import graph

df = pd.read_csv("data/cleaned_communications.csv")


class Topic(BaseModel):
    name: str
    evidence: str


class TopicList(BaseModel):
    topics: list[Topic] = Field(max_length=5)


def extract_topics(text):

    response = client.chat.completions.create(
        model="mlx-community/Qwen3-4B-Instruct-2507-4bit",
        response_model=TopicList,
        messages=[
            {
                "role": "system",
                "content": """
Extract up to 5 important economic topics.

Use consistent lowercase topic names.
Examples: inflation, interest rates,
employment, economic growth, energy prices.

Provide an exact supporting quote from the text
for every topic. Do not invent information.
"""
            },
            {
                "role": "user",
                "content": text
            }
        ],
        temperature=0,
        seed=42,
        max_tokens=700,
        max_retries=2
    )

    return response

graph.query("""
CREATE CONSTRAINT tt_topic IF NOT EXISTS
FOR (t:TTTopic) REQUIRE t.name IS UNIQUE
""")

# Select all statements
selected = df[df["Type"] == "Statement"]

# Check previously processed documents
completed = graph.query("""
MATCH (d:TTDocument)
WHERE d.topics_extracted = true
RETURN d.id AS id
""")

completed_ids = {doc["id"] for doc in completed}

print("Total statements:", len(selected))

for i, row in selected.iterrows():

    doc_id = f"doc-{i}"

    if doc_id in completed_ids:
        continue

    print("Processing:", row["Date"])

    text = row["Text"][:6000]

    try:
        result = extract_topics(text)

        topics = []

        for topic in result.topics:

            name = topic.name.lower().strip()

            if name and topic.evidence.strip() and topic.evidence in text:

                topics.append({
                    "name": name,
                    "evidence": topic.evidence
                })

        if not topics:
            print("No verified topics found")
            continue

        graph.query("""
        MATCH (d:TTDocument {id: $id})

        UNWIND $topics AS topic

        MERGE (t:TTTopic {name: topic.name})

        MERGE (d)-[r:TT_MENTIONS]->(t)

        SET r.evidence = topic.evidence,
            d.topics_extracted = true
        """, params={
            "id": doc_id,
            "topics": topics
        })

        print("Topics stored:", len(topics))
        time.sleep(5)

    except Exception as e:
        print("Error:", str(e))
        print("Extraction stopped. Progress saved.")
        break

print("Topic extraction completed")