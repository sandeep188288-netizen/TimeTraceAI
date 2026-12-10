from rich import print
from ingestion import docs, chunks
from vector_db import vector_store

print("Total documents:", len(docs))
print("Total chunks:", len(chunks))

batch_size = 100

for i in range(0, len(chunks), batch_size):

    batch = chunks[i:i + batch_size]

    ids = [
        f"chunk-{j}"
        for j in range(i, i + len(batch))
    ]

    vector_store.add_documents(
        documents=batch,
        ids=ids
    )

    print(f"Stored: {i + len(batch)}/{len(chunks)}")

print("Complete dataset stored successfully")