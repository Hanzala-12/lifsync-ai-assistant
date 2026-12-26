import { useEffect, useRef, useState } from "react";
import { SendHorizontal, Sparkles } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { message as errorText } from "../ui/data";
import { Empty, Screen } from "../ui/kit";

type Message = { role: "user" | "assistant"; content: string; failed?: boolean };
// Kept while the app is open, so leaving the screen does not lose the chat.
let history: Message[] = [];
const suggestions = ["What should I pay first?", "Is anything late?", "What is due this week?"];

export function Chat() {
  const [messages, setMessages] = useState(history);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    history = messages;
    end.current?.scrollIntoView();
  }, [messages, busy]);

  async function send(raw: string) {
    const text = raw.trim();
    if (!text || busy) return;
    const before = messages.filter((m) => !m.failed).map(({ role, content }) => ({ role, content }));
    setMessages((m) => [...m, { role: "user", content: text }]);
    setInput("");
    setBusy(true);
    try {
      const { reply } = await apiRequest<{ reply: string }>("/api/assistant/chat", { method: "POST", body: { message: text, conversation_history: before } });
      setMessages((m) => [...m, { role: "assistant", content: reply }]);
    } catch (error) {
      setMessages((m) => [...m, { role: "assistant", content: errorText(error), failed: true }]);
    }
    setBusy(false);
  }

  return (
    <Screen title="Ask LifeSync" back>
      {!messages.length ? (
        <Empty icon={Sparkles} title="Ask about your bills" hint="Answers come from your own open tasks.">
          {suggestions.map((s) => <button key={s} type="button" onClick={() => void send(s)} className="min-h-12 rounded-full bg-surface px-4 text-sm font-medium">{s}</button>)}
        </Empty>
      ) : (
        <div className="space-y-2 py-2">
          {messages.map((m, i) => (
            <p key={i} className={`w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 ${m.role === "user" ? "ml-auto rounded-br-sm bg-brand text-on-brand" : m.failed ? "rounded-bl-sm bg-bad-tint text-bad" : "rounded-bl-sm bg-surface"}`}>{m.content}</p>
          ))}
          {busy ? <p className="w-fit animate-pulse rounded-2xl bg-surface px-3 py-2 text-dim">Thinking…</p> : null}
          <div ref={end} />
        </div>
      )}
      <form className="fixed inset-x-0 bottom-0 mx-auto flex max-w-xl gap-2 bg-bg px-3 pt-2" style={{ paddingBottom: "calc(var(--safe-b) + 8px)" }} onSubmit={(e) => { e.preventDefault(); void send(input); }}>
        <input aria-label="Message" placeholder="Message" value={input} onChange={(e) => setInput(e.target.value)} className="min-h-12 min-w-0 flex-1 rounded-full border-0 bg-surface px-4 text-base" />
        <button type="submit" aria-label="Send" disabled={!input.trim() || busy} className="grid size-12 place-items-center rounded-full bg-brand text-on-brand"><SendHorizontal className="size-5" /></button>
      </form>
    </Screen>
  );
}
