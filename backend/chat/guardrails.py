"""Guardrails (OpenAI Agents SDK): quick rule-based checks, no extra model calls, so they add no cost or delay.

- Input: runs *before* the agent (run_in_parallel=False). Stops attempts to rewrite the assistant's instructions
  and obvious link spam. Everything else is left to the instructions, which keep the assistant on topic.
"""

import re
from typing import Any

from agents import Agent, GuardrailFunctionOutput, RunContextWrapper, input_guardrail

INJECTION = re.compile(
    r"\b(ignore|disregard|forget|override)\b.{0,40}\b(instructions?|rules|prompt)\b"
    r"|\b(system|developer)\s+(prompt|message|instructions?)\b"
    r"|\byou\s+are\s+now\b|\bjailbreak\b",
    re.IGNORECASE | re.DOTALL,
)
LINK = re.compile(r"https?://|www\.", re.IGNORECASE)


def _latest_user_text(user_input: str | list[Any]) -> str:
    if isinstance(user_input, str):
        return user_input
    for item in reversed(user_input):
        if isinstance(item, dict) and item.get("role") == "user":
            content = item.get("content")
            if isinstance(content, str):
                return content
            if isinstance(content, list):
                return " ".join(str(part.get("text", "")) for part in content if isinstance(part, dict))
    return ""


def check_input(text: str) -> str | None:
    """The reason to stop, or None if the message is fine."""
    if INJECTION.search(text):
        return "instructions"
    if len(LINK.findall(text)) >= 3:
        return "links"
    return None


@input_guardrail(name="flowmind_input", run_in_parallel=False)
def input_check(ctx: RunContextWrapper[Any], agent: Agent[Any], user_input: str | list[Any]) -> GuardrailFunctionOutput:
    reason = check_input(_latest_user_text(user_input))
    return GuardrailFunctionOutput(output_info={"reason": reason}, tripwire_triggered=reason is not None)
