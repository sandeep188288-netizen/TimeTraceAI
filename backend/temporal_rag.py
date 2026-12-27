from rich import print
from vector_db import vector_store
from model import ask_model
from query_parser import parse_query
from langchain_core.prompts import ChatPromptTemplate

template = ChatPromptTemplate.from_template("""
You are TimeTrace AI, a temporal knowledge assistant.

Instructions:
1. Answer using only the provided context.
2. Focus on the requested years.
3. Compare information when requested.
4. Include citations like [S1], [S2].
5. Do not invent information.
6. Mention if information is unavailable for any requested year.

Intent: {intent}
Years: {years}

Context:
{context}

Question: {question}
""")

while True:

    question = input("\nYou: ")

    if question.lower() == "exit":
        break

    # Automatic query understanding
    query = parse_query(question)

    print("Intent:", query.intent)
    print("Years:", query.years)

    results = []

    # Year-based retrieval
    if query.years:

        for year in query.years:

            docs = vector_store.similarity_search(
                query=query.question,
                k=5,
                filter={"year": {"$eq": year}}
            )

            results.extend(docs)

    else:

        results = vector_store.similarity_search(
            query=query.question,
            k=5
        )

    if not results:
        print("No relevant documents found")
        continue

    context = ""

    for i, doc in enumerate(results, start=1):

        context += f"""
[S{i}]
Meeting Date: {doc.metadata["Date"]}
Release Date: {doc.metadata["Release Date"]}
Type: {doc.metadata["Type"]}
Content: {doc.page_content}
"""

    prompt = template.format(
        intent=query.intent,
        years=query.years,
        context=context,
        question=question
    )

    response = ask_model(prompt)

    print("\nAI:", response)

    # Display sources
    print("\nSources:")

    for i, doc in enumerate(results, start=1):

        print(
            f"[S{i}] {doc.metadata['Type']} | "
            f"Meeting: {doc.metadata['Date']} | "
            f"Released: {doc.metadata['Release Date']}"
        )