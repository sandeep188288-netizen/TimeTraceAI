from dotenv import load_dotenv
from langchain_core.embeddings import Embeddings
import os
import requests
import math

load_dotenv()


class CloudflareEmbeddings(Embeddings):

    def __init__(self):

        self.account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID")
        self.api_token = os.getenv("CLOUDFLARE_API_TOKEN")
        self.model = os.getenv(
            "CLOUDFLARE_EMBEDDING_MODEL",
            "@cf/baai/bge-small-en-v1.5"
        )

        self.url = (
            f"https://api.cloudflare.com/client/v4/accounts/"
            f"{self.account_id}/ai/run/{self.model}"
        )

    def embed_documents(self, texts):

        response = requests.post(
            self.url,
            headers={
                "Authorization": f"Bearer {self.api_token}"
            },
            json={
                "text": texts,
                "pooling": "cls"
            },
            timeout=60
        )

        response.raise_for_status()

        vectors = response.json()["result"]["data"]

        normalized = []

        for vector in vectors:

            norm = math.sqrt(sum(x * x for x in vector))

            normalized.append(
                [x / norm for x in vector]
            )

        return normalized

    def embed_query(self, text):

        return self.embed_documents([text])[0]


embeddings = CloudflareEmbeddings()