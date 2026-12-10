from dotenv import load_dotenv
load_dotenv()

import os
from rich import print
from pinecone import Pinecone
from embeddings import embeddings
from langchain_pinecone import PineconeVectorStore

# Connect Pinecone
pc = Pinecone(
    api_key=os.getenv("PINECONE_API_KEY")
)

index_name = os.getenv("PINECONE_INDEX_NAME")

# Check existing index
if not pc.has_index(index_name):
    raise RuntimeError("Pinecone index not found")

print("[green]Index already exists[/green]")

# Connect existing index
index = pc.Index(index_name)

# Display index statistics
print(index.describe_index_stats())

# Initialize vector store with Cloudflare embeddings
vector_store = PineconeVectorStore(
    index=index,
    embedding=embeddings,
    namespace="timetrace-full"
)

print("[green]Pinecone connected successfully[/green]")
print("[green]Cloudflare embeddings integrated successfully[/green]")

# Retrieval testing
if __name__ == "__main__":

    query = "Why did the Federal Reserve increase interest rates in 2022?"

    results = vector_store.similarity_search_with_score(
        query,
        k=3
    )

    for i, (doc, score) in enumerate(results, start=1):

        print(f"\n[cyan]Result {i}[/cyan]")
        print("Similarity Score:", score)
        print("Metadata:", doc.metadata)
        print("Content:", doc.page_content[:500])
        print("-" * 60)