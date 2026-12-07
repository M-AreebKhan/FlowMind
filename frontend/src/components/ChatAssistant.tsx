"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Bot, KeyRound, Loader2, SendHorizontal, Sparkles, Trash2, X } from "lucide-react";
import { ChatSetupError, streamChat } from "@/lib/chat-stream";
import { useDependencies } from "@/lib/dependency-store";
import type { ChatMessage } from "@/lib/types";
import { useTasks } from "./TasksProvider";
import { button } from "./ui";

/**
 * The AI study coach: a floating button that opens a chat panel.
 *
 * The browser keeps the conversation and sends it (with the prerequisites)
 * to the backend on every message. The backend asks OpenAI, using the
 * student's assignments and the plan from the DSA engine, and streams the
 * reply back word by word. The OpenAI key never reaches the browser.
 */

type Bubble = ChatMessage & { failed?: boolean };

const SUGGESTIONS = [
  "What should I work on next?",
  "Which deadlines are coming up?",
  "Explain recursion simply",
  "How does my critical path work?",
];

export function ChatAssistant() {
  const { refresh } = useTasks();
  const dependencies = useDependencies();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Bubble[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [setupProblem, setSetupProblem] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const inputId = useId();

  // Keep the newest message in view while the reply streams in.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, open]);

  // Close with the Escape key.
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  /** Replace the text of the last (assistant) bubble. */
  function updateLast(change: (bubble: Bubble) => Bubble) {
    setMessages((current) => [...current.slice(0, -1), change(current[current.length - 1])]);
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || sending) return;

    // Only real exchanges go to the model (failed replies are left out).
    const earlier: ChatMessage[] = messages
      .filter((m) => !m.failed && m.content)
      .map(({ role, content: body }) => ({ role, content: body }));
    const history: ChatMessage[] = [...earlier, { role: "user", content }];
    setMessages((current) => [...current, { role: "user", content }, { role: "assistant", content: "" }]);
    setDraft("");
    setSending(true);
    setSetupProblem("");

    try {
      await streamChat(history, dependencies, (event) => {
        if (event.type === "delta") updateLast((b) => ({ ...b, content: b.content + event.text }));
        if (event.type === "replace") updateLast((b) => ({ ...b, content: event.text }));
        if (event.type === "error") updateLast((b) => ({ ...b, content: event.text, failed: true }));
        // The coach changed an assignment (e.g. "I submitted the essay"): reload the data on every page.
        if (event.type === "done" && event.changed) void refresh();
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Something went wrong.";
      if (error instanceof ChatSetupError && error.notConfigured) setSetupProblem(message);
      updateLast((b) => ({ ...b, content: message, failed: true }));
    } finally {
      setSending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(draft);
  }

  return (
    <>
      {/* Floating button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open the AI study coach"
          className="fade-up fixed bottom-4 right-4 z-40 flex h-12 w-12 items-center justify-center gap-2 rounded-full bg-linear-to-r from-accent to-accent-2 text-sm font-semibold text-on-accent shadow-xl shadow-accent/30 transition hover:brightness-110 sm:bottom-6 sm:right-6 sm:w-auto sm:pl-4 sm:pr-5"
        >
          <Sparkles size={18} />
          {/* Just the icon on phones, so the button covers less of the page */}
          <span className="hidden sm:inline">Ask AI</span>
        </button>
      )}

      {/* Side panel */}
      {open && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="AI study coach"
          className="fade-up fixed inset-0 z-50 flex flex-col border-line bg-panel shadow-2xl shadow-black/40 sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[400px] sm:border-l"
        >
          {/* Header */}
          <div className="h-1 shrink-0 bg-linear-to-r from-accent to-accent-2" />
          <div className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-accent to-accent-2 text-on-accent">
              <Bot size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-fg">Study coach</p>
              <p className="truncate text-[11px] text-subtle">AI by OpenAI · knows your assignments and plan</p>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                disabled={sending}
                aria-label="Clear the conversation"
                title="Clear the conversation"
                className={button.icon}
              >
                <Trash2 size={16} />
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className={button.icon}>
              <X size={18} />
            </button>
          </div>

          {/* Messages */}
          <div ref={listRef} className="thin-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {messages.length === 0 && (
              <div className="pt-6 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/12 text-accent-fg">
                  <Sparkles size={22} />
                </span>
                <p className="mt-3 text-sm font-semibold text-fg">Hi! I&apos;m your study coach.</p>
                <p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-muted">
                  Ask what to work on next, about your deadlines, or to explain course content. Tell me when you submit an assignment
                  and I&apos;ll mark it done.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((text) => (
                    <button
                      key={text}
                      type="button"
                      onClick={() => void send(text)}
                      className="rounded-full border border-line bg-raised px-3 py-1.5 text-xs text-fg-soft transition hover:border-accent/50 hover:text-fg"
                    >
                      {text}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message, index) => (
              <div key={index} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`wrap-anywhere max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-6 ${
                    message.role === "user"
                      ? "rounded-br-md bg-linear-to-br from-accent to-accent-2 text-on-accent"
                      : message.failed
                        ? "rounded-bl-md border border-danger/30 bg-danger/[0.08] text-danger-fg"
                        : "rounded-bl-md bg-raised text-fg"
                  }`}
                >
                  {message.content ||
                    (sending && index === messages.length - 1 ? (
                      <span className="flex items-center gap-2 text-muted">
                        <Loader2 size={14} className="animate-spin" />
                        Thinking…
                      </span>
                    ) : (
                      ""
                    ))}
                </div>
              </div>
            ))}

            {setupProblem && (
              <div className="rounded-xl border border-warning/30 bg-warning/[0.08] p-3 text-xs leading-5 text-warning-fg">
                <p className="flex items-center gap-1.5 font-semibold">
                  <KeyRound size={14} />
                  Setup needed
                </p>
                <p className="mt-1">
                  Create the file <code className="font-mono">backend/.env</code> with the line{" "}
                  <code className="font-mono">OPENAI_API_KEY=your-key</code>, then restart the backend.
                </p>
              </div>
            )}
          </div>

          {/* Input */}
          <form onSubmit={submit} className="flex shrink-0 items-end gap-2 border-t border-line p-3">
            <label htmlFor={inputId} className="sr-only">
              Message the study coach
            </label>
            <textarea
              id={inputId}
              rows={1}
              maxLength={1000}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                // Enter sends; Shift+Enter makes a new line.
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send(draft);
                }
              }}
              placeholder="Ask your study coach…"
              className="thin-scroll max-h-32 min-h-10 min-w-0 flex-1 resize-none rounded-xl border border-line bg-raised px-3.5 py-2.5 text-sm text-fg outline-none placeholder:text-subtle focus:border-accent/70 focus:ring-2 focus:ring-accent/20"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Send"
              className={`${button.primary} h-10 w-10 px-0`}
            >
              {sending ? <Loader2 size={16} className="animate-spin" /> : <SendHorizontal size={16} />}
            </button>
          </form>
        </div>
      )}
    </>
  );
}
