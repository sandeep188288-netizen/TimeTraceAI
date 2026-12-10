from dotenv import load_dotenv
load_dotenv()

import os
from rich import print
from langchain_neo4j import Neo4jGraph

graph = Neo4jGraph(
    url=os.getenv("NEO4J_URI"),
    username=os.getenv("NEO4J_USERNAME"),
    password=os.getenv("NEO4J_PASSWORD"),
    database=os.getenv("NEO4J_DATABASE")
)

if __name__ == "__main__":
    result = graph.query("RETURN 1 AS connection")
    print(result)