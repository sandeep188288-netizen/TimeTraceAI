import os
from pathlib import Path
from dotenv import load_dotenv
from openai import OpenAI

load_dotenv(Path(__file__).resolve().parent / '.env')

ACCOUNT_ID = os.getenv('CLOUDFLARE_ACCOUNT_ID')
API_TOKEN = os.getenv('CLOUDFLARE_API_TOKEN')
MODEL_NAME = os.getenv('CLOUDFLARE_MODEL', '@cf/qwen/qwen3.8-27b')
BACKUP_MODEL = os.getenv('OPENROUTER_MODEL', 'openrouter/free')
BACKUP_KEY = os.getenv('OPENROUTER_API_KEY')
FORCE_BACKUP = os.getenv('FORCE_BACKUP_API', '0') == '1'

raw_client = OpenAI(
    base_url=f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1',
    api_key=API_TOKEN, timeout=60, max_retries=0,
) if ACCOUNT_ID and API_TOKEN else None

backup_client = OpenAI(
    base_url='https://openrouter.ai/api/v1',
    api_key=BACKUP_KEY, timeout=60, max_retries=0,
) if BACKUP_KEY else None


def run_with_fallback(operation):
    providers = []
    if raw_client is not None and not FORCE_BACKUP:
        providers.append(('Cloudflare', raw_client, MODEL_NAME))
    if backup_client is not None:
        providers.append(('OpenRouter', backup_client, BACKUP_MODEL))
        if BACKUP_MODEL != 'openrouter/free':
            providers.append(('OpenRouter-free', backup_client, 'openrouter/free'))
    if not providers:
        raise RuntimeError('No enabled LLM provider. Check API keys and FORCE_BACKUP_API.')

    last_error = None
    for name, sdk, model in providers:
        try:
            result = operation(sdk, model)
        except Exception as error:
            last_error = error
            print(f'{name} failed: {type(error).__name__}; trying next configured provider.')
            continue
        print(f'LLM provider: {name}')
        return result
    raise RuntimeError('All enabled LLM providers failed.') from last_error


def ask_model(question, on_token=None):
    def generate(sdk, model):
        options = {}
        if sdk is raw_client and model == "@cf/qwen/qwen3.8-27b":
            options["extra_body"] = {"reasoning_effort": os.getenv("CLOUDFLARE_REASONING_EFFORT", "low")}
        response = sdk.chat.completions.create(
            model=model,
            messages=[
                {'role': 'system', 'content': 'You are a helpful and accurate AI assistant.'},
                {'role': 'user', 'content': question},
            ],
            temperature=0.2,
            max_tokens=4096,
            **options,
        )
        answer = response.choices[0].message.content or ''
        print("Model:", response.model)
        print("Finish reason:", response.choices[0].finish_reason)
        print("Token usage:", response.usage)
        if response.choices[0].finish_reason == 'length':
            raise RuntimeError('Model output truncated by token limit.')
        if not answer.strip():
            raise RuntimeError('Model returned no answer.')
        return answer

    answer = run_with_fallback(generate)
    # Emit only the successful complete response; never mix provider outputs.
    if on_token is not None:
        on_token(answer)
    return answer


if __name__ == '__main__':
    print(ask_model('What is inflation? Answer in one line.'))
