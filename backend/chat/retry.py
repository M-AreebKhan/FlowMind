"""Retrying a model call that failed only because it arrived too quickly.

OpenAI answers a tokens-per-minute overrun with a 429 that says how long to wait ("Please try again in 3.672s").
That is the one model error worth retrying: the request was well-formed, the key is valid, and the service has
named the moment it will accept it. Every other failure (bad key, unknown model, malformed tool call) repeats
identically, and retrying only spends the wait twice.

The OpenAI client already retries once on its own (OPENAI_MAX_RETRIES); this covers a busier minute on top of
that, and only while nothing has been shown to the student yet.
"""

import re

import openai

RETRY_AFTER = re.compile(r"try again in\s+([\d.]+)\s*(ms|s)\b", re.IGNORECASE)

ATTEMPTS = 3  # including the first
FALLBACK_WAIT_SECONDS = 2.0
# Ceiling on any single wait: a person is watching the chat.
MAX_WAIT_SECONDS = 8.0


def _message(error: BaseException) -> str:
    return str(error) if error else ""


def is_rate_limited(error: BaseException) -> bool:
    if isinstance(error, openai.RateLimitError):
        return True
    status = getattr(error, "status_code", None) or getattr(error, "status", None)
    message = _message(error)
    return status == 429 or "429" in message or re.search(r"rate limit", message, re.IGNORECASE) is not None


def retry_after_seconds(error: BaseException) -> float | None:
    """The wait the service asked for, or None when it named none."""
    match = RETRY_AFTER.search(_message(error))
    if not match:
        return None
    value = float(match.group(1))
    if value < 0:
        return None
    return value / 1000 if match.group(2).lower() == "ms" else value


def wait_before_retry(error: BaseException, attempt: int) -> float:
    """A little past what was asked for: returning at the exact moment the window opens invites a second 429."""
    asked = retry_after_seconds(error)
    wait = asked + 0.25 if asked is not None else FALLBACK_WAIT_SECONDS * attempt
    return min(wait, MAX_WAIT_SECONDS)
