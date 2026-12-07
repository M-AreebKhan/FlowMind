// Talking to the AI study coach (POST /chat on the backend).
//
// The backend streams its reply as Server-Sent Events, so the answer appears
// word by word. Each event looks like:
//
//   event: delta
//   data: {"text": "Start with "}
//
// (see backend/chat/service.py for the list of events)

import { API_URL } from "./api";
import type { ChatMessage, Dependency } from "./types";

export type ChatEvent =
  | { type: "start" }
  | { type: "delta"; text: string }
  | { type: "replace"; text: string }
  | { type: "done"; changed: boolean }
  | { type: "error"; text: string };

/** Error before the reply starts, e.g. 503 "not set up". `notConfigured` lets the panel show setup help. */
export class ChatSetupError extends Error {
  notConfigured: boolean;

  constructor(message: string, notConfigured: boolean) {
    super(message);
    this.notConfigured = notConfigured;
  }
}

export async function streamChat(
  messages: ChatMessage[],
  dependencies: Dependency[],
  onEvent: (event: ChatEvent) => void
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages, dependencies }),
    });
  } catch {
    throw new ChatSetupError("Cannot reach the backend. Make sure FastAPI is running on port 8000.", false);
  }

  if (!response.ok || !response.body) {
    let detail = `Request failed (${response.status}).`;
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") detail = body.detail;
    } catch {
      // not JSON: keep the generic message
    }
    throw new ChatSetupError(detail, response.status === 503);
  }

  // Read the stream piece by piece; events are separated by a blank line.
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      handleBlock(block, onEvent);
      boundary = buffer.indexOf("\n\n");
    }
  }
}

function handleBlock(block: string, onEvent: (event: ChatEvent) => void) {
  let name = "";
  let data = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("event: ")) name = line.slice(7).trim();
    if (line.startsWith("data: ")) data += line.slice(6);
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = data ? JSON.parse(data) : {};
  } catch {
    return;
  }
  const text = typeof payload.text === "string" ? payload.text : "";

  if (name === "start") onEvent({ type: "start" });
  else if (name === "delta") onEvent({ type: "delta", text });
  else if (name === "replace") onEvent({ type: "replace", text });
  else if (name === "done") onEvent({ type: "done", changed: payload.changed === true });
  else if (name === "error") onEvent({ type: "error", text });
}
