import { useEffect, useMemo, useRef, useState } from "react";
import { MessageSquare, Send, Sparkles, X } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import toast from "react-hot-toast";

import { chatWithAssistant } from "../api/assistant";

const STARTER_QUESTIONS = [
  "What bills are due this week?",
  "Do I have anything overdue?",
  "How much do I owe in total this month?",
  "What's my most urgent item right now?",
];

export default function AIAssistant() {
  const [isOpen, setIsOpen] = useState(false);
  const [messageInput, setMessageInput] = useState("");
  const [messages, setMessages] = useState([]);
  const scrollContainerRef = useRef(null);

  const chatMutation = useMutation({
    mutationFn: chatWithAssistant,
    onSuccess: (data) => {
      const reply = typeof data?.reply === "string" ? data.reply : "I could not generate a response.";
      setMessages((prev) => [...prev, { role: "assistant", content: reply }]);
    },
    onError: (error) => {
      if (error?.response?.status === 429) {
        toast.error("You've reached the chat limit. Try again in an hour.");
      } else {
        toast.error(error?.response?.data?.detail || "Assistant is unavailable right now.");
      }
    },
  });

  const canSend = useMemo(() => {
    return !chatMutation.isPending && messageInput.trim().length > 0;
  }, [chatMutation.isPending, messageInput]);

  useEffect(() => {
    if (!isOpen) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [isOpen, messages, chatMutation.isPending]);

  const sendMessage = (rawMessage) => {
    const text = rawMessage.trim();
    if (!text || chatMutation.isPending) {
      return;
    }

    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setMessageInput("");

    chatMutation.mutate({
      message: text,
      conversation_history: history,
    });
  };

  const onSubmit = (e) => {
    e.preventDefault();
    sendMessage(messageInput);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="chat-fab fixed bottom-6 right-6 z-50 flex items-center justify-center transition hover:scale-105"
        aria-label="Toggle AI Assistant"
      >
        {isOpen ? <X className="h-6 w-6" /> : <Sparkles className="h-6 w-6" />}
      </button>

      <section
        className={`chat-panel fixed bottom-24 right-6 z-50 h-[480px] w-[360px] origin-bottom-right overflow-hidden shadow-2xl transition-all duration-200 ${
          isOpen ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0"
        }`}
      >
        <header className="flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-surface-raised)] px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text)]">
            <MessageSquare className="h-4 w-4 text-[var(--color-accent)]" />
            LifeSync Assistant
          </div>
          <span className="text-xs muted">AI Chat</span>
        </header>

        <div ref={scrollContainerRef} className="h-[360px] space-y-3 overflow-y-auto px-4 py-3">
          {messages.length === 0 ? (
            <div className="space-y-3">
              <p className="text-sm muted">Ask questions about your unresolved items.</p>
              <div className="flex flex-wrap gap-2">
                {STARTER_QUESTIONS.map((question) => (
                  <button
                    type="button"
                    key={question}
                    onClick={() => sendMessage(question)}
                    className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-1 text-xs text-[var(--color-text-muted)] transition hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                    disabled={chatMutation.isPending}
                  >
                    {question}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((message, index) => (
            <div key={`${message.role}-${index}`} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${
                  message.role === "user" ? "chat-msg-user" : "chat-msg-ai"
                }`}
              >
                {message.content}
              </div>
            </div>
          ))}

          {chatMutation.isPending ? (
            <div className="flex justify-start">
              <div className="chat-msg-ai inline-flex items-center gap-1 rounded-2xl px-3 py-2">
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
              </div>
            </div>
          ) : null}
        </div>

        <form onSubmit={onSubmit} className="border-t border-[var(--color-border)] px-3 py-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={messageInput}
              onChange={(e) => setMessageInput(e.target.value)}
              placeholder="Ask about your tasks..."
              className="h-10 flex-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 text-sm text-[var(--color-text)] outline-none transition"
            />
            <button
              type="submit"
              disabled={!canSend}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--color-accent)] text-white transition hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
