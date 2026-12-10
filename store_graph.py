import pandas as pd
from rich import print
from graph_db import graph

df = pd.read_csv("data/cleaned_communications.csv")

# Create constraints
graph.query("""
CREATE CONSTRAINT tt_year IF NOT EXISTS
FOR (y:TTYear) REQUIRE y.year IS UNIQUE
""")

graph.query("""
CREATE CONSTRAINT tt_meeting IF NOT EXISTS
FOR (m:TTMeeting) REQUIRE m.date IS UNIQUE
""")

graph.query("""
CREATE CONSTRAINT tt_document IF NOT EXISTS
FOR (d:TTDocument) REQUIRE d.id IS UNIQUE
""")

print("Constraints created")

records = []

for i, row in df.iterrows():

    records.append({
        "id": f"doc-{i}",
        "row": int(i),
        "year": int(row["Date"][:4]),
        "date": row["Date"],
        "release_date": row["Release Date"],
        "type": row["Type"]
    })

# Create nodes and relationships
graph.query("""
UNWIND $records AS record

MERGE (y:TTYear {year: record.year})

MERGE (m:TTMeeting {date: date(record.date)})

MERGE (d:TTDocument {id: record.id})

SET d.type = record.type,
    d.release_date = date(record.release_date),
    d.row = record.row

MERGE (y)-[:TT_HAS_MEETING]->(m)

MERGE (m)-[:TT_HAS_DOCUMENT]->(d)
""", params={"records": records})

print("Documents and meetings stored")

# Create chronological relationships
graph.query("""
MATCH (m:TTMeeting)
WITH m ORDER BY m.date
WITH collect(m) AS meetings

UNWIND range(0, size(meetings)-2) AS i

WITH meetings[i] AS first,
     meetings[i+1] AS second

MERGE (first)-[:TT_NEXT_MEETING]->(second)
""")

print("Temporal relationships created")

# Verify graph
result = graph.query("""
MATCH (n)
WHERE n:TTYear OR n:TTMeeting OR n:TTDocument
RETURN labels(n) AS label, count(n) AS total
""")

print(result)

print("Knowledge graph created successfully")