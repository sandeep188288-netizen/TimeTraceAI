from typing import Literal
from pydantic import BaseModel
import instructor
from model import run_with_fallback
from openai import OpenAI


def structured_create(**options):
    def generate(sdk, model):
        # Separate SDK instance prevents Instructor patching plain text calls.
        with OpenAI(base_url=sdk.base_url, api_key=sdk.api_key,
                    timeout=90, max_retries=0) as structured_sdk:
            client = instructor.from_openai(
                structured_sdk, mode=instructor.Mode.MD_JSON
            )
            return client.chat.completions.create(model=model, **options)

    return run_with_fallback(generate)


class QueryInfo(BaseModel):
    question: str
    intent: Literal['search', 'comparison', 'timeline']
    years: list[int]
    topic: str


def parse_query(question):
    return structured_create(
        response_model=QueryInfo,
        messages=[
            {'role': 'system', 'content': (
                'Extract the standalone question, intent (search, comparison or timeline), '
                'relevant years and main economic topic in lowercase. '
                'Expand explicit year ranges inclusively. '
                'Do not invent years. If no year is clear, return an empty list. '
                'Use a short topic suitable for matching economic topics.'
            )},
            {'role': 'user', 'content': question},
        ],
        temperature=0,
        max_tokens=2048,
        max_retries=2,
    )


if __name__ == '__main__':
    question = input('You: ')
    print(parse_query(question))
