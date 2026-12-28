import { useEffect, useRef, useState } from "react";
import { SendHorizontal, Sparkles } from "../ui/icons";
import { t } from "@/lib/i18n";
import { apiRequest } from "@/lib/api";
import { message as errorText } from "../ui/data";
import { Empty, Screen } from "../ui/kit";
import { getApiKey } from "@/local/ai";
import { useNavigate } from "react-router-dom";

type Message = { role: "user" | "assistant"; content: string; failed?: boolean };
// Kept while the app is open, so leaving the screen does not lose the chat.
let history: Message[] = [];
const suggestions = ["What should I pay first?", "What is due this week?", "Which medicines do I take?", "How many units are left?"];

export function Chat() {
  const navigate = useNavigate();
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
        <Empty icon={Sparkles} title="Ask about your home" hint="Answers come from what you saved on this phone.">
          {suggestions.map((s) => <button key={s} type="button" onClick={() => void send(t(s))} className="card min-h-14 px-4 text-left text-[1rem] font-bold active:bg-fill">{s}</button>)}
          {!getApiKey() ? <button type="button" className="min-h-12 text-sm font-semibold text-brand" onClick={() => navigate("/settings")}>Add a free AI key for any question</button> : null}
        </Empty>
      ) : (
        <div className="space-y-2 py-2">
          {messages.map((m, i) => (
            <p key={i} className={`w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 ${m.role === "user" ? "ml-auto rounded-br-sm bg-brand text-on-brand" : m.failed ? "rounded-bl-sm bg-bad-tint text-bad" : "rounded-bl-sm bg-fill"}`}>{m.content}</p>
          ))}
          {busy ? <p className="w-fit animate-pulse rounded-2xl bg-fill px-3 py-2 text-dim">Thinking…</p> : null}
          <div ref={end} />
        </div>
      )}
      <form className="fixed inset-x-0 bottom-0 mx-auto flex max-w-xl gap-2 bg-bg px-3 pt-2" style={{ paddingBottom: "calc(var(--safe-b) + 8px)" }} onSubmit={(e) => { e.preventDefault(); void send(input); }}>
        <input aria-label="Message" placeholder="Message" value={input} onChange={(e) => setInput(e.target.value)} className="min-h-12 min-w-0 flex-1 rounded-md border-0 bg-fill px-4 text-base" />
        <button type="submit" aria-label="Send" disabled={!input.trim() || busy} className="grid size-12 place-items-center rounded-md bg-brand text-on-brand"><SendHorizontal className="size-5" /></button>
      </form>
    </Screen>
  );
}
