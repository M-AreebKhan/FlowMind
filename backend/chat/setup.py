"""Connect the Agents SDK to OpenAI once, at start-up.

The key comes from our settings (.env through pydantic), not from the process environment the SDK would read on
its own, so it is handed over explicitly, on a client with a bounded timeout and a single retry: a person is
waiting on every chat reply.

Nothing is configured in mock mode: no client is created, so nothing can be sent or spent.
Tracing (the OpenAI dashboard of runs) is off unless CHAT_TRACING=true, and even then message contents are left out
(see RunConfig in service.py).
"""

from agents import set_default_openai_client, set_tracing_disabled
from openai import AsyncOpenAI

from chat.config import get_settings


def configure_openai() -> bool:
    settings = get_settings()
    set_tracing_disabled(not settings.chat_tracing)
    if settings.is_mock_mode:
        return False
    client = AsyncOpenAI(
        api_key=settings.openai_api_key,
        timeout=settings.openai_timeout_seconds,
        max_retries=settings.openai_max_retries,
    )
    set_default_openai_client(client, use_for_tracing=settings.chat_tracing)
    return True
