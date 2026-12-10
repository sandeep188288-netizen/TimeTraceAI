from dotenv import load_dotenv
load_dotenv()

import pandas as pd
import re
from ftfy import fix_text
from rich import print
from langchain_community.document_loaders import CSVLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter

# Dataset loading
df = pd.read_csv("data/communications.csv")

# Remove missing values
df = df.dropna(subset=["Text"])

# Text cleaning
print("Text cleaning started...")

df["Text"] = df["Text"].apply(fix_text)

df["Text"] = df["Text"].apply(
    lambda text: re.sub(r"\s+", " ", text).strip()
)

# Save cleaned dataset
df.to_csv("data/cleaned_communications.csv", index=False)

# Document loading
loader = CSVLoader(
    file_path="data/cleaned_communications.csv",
    content_columns=["Text"],
    metadata_columns=["Date", "Release Date", "Type"],
    encoding="utf-8"
)

docs = loader.load()

# Temporal metadata
for doc in docs:
    doc.metadata["year"] = int(doc.metadata["Date"][:4])
    doc.metadata["release_year"] = int(
        doc.metadata["Release Date"][:4]
    )

print("Total documents:", len(docs))

# Chunking
text_splitter = RecursiveCharacterTextSplitter(
    chunk_size=800,
    chunk_overlap=100
)

chunks = text_splitter.split_documents(docs)

print("Total chunks:", len(chunks))