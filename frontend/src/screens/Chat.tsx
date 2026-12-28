import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getMedications } from "@/api/medication";
import { getVehicles } from "@/api/fuel";
import { apiRequest } from "@/lib/api";
import { t } from "@/lib/i18n";
import { getDashboardUpcoming, listUtilityAccounts } from "@/lib/services";
import { getApiKey } from "@/local/ai";
import type { Source } from "@/local/answers";
import { daysFromNow, message as errorText, useData } from "../ui/data";
import { iconFor } from "../ui/dot";
import { ChevronRight, SendHorizontal } from "../ui/icons";
import { Screen } from "../ui/kit";
import { PRIVACY } from "../ui/privacy";

type Message = { role: "user" | "assistant"; content: string; failed?: boolean; sources?: Source[] };
// Kept while the app is open, so leaving the screen does not lose the chat.
let history: Message[] = [];

/** Questions that what is saved on this phone can answer. */
async function suggest(): Promise<string[]> {
  const [due, accounts, medicines, vehicles] = await Promise.all([getDashboardUpcoming(), listUtilityAccounts(1, 100), getMedications(1, 100, false), getVehicles(1, 1)]);
  const list: string[] = [];
  if (due.items.some((i) => i.status === "overdue")) list.push("Is anything late?");
  if (due.items.some((i) => i.amount_pkr)) list.push("What should I pay first?");
  if (accounts.items.some((a) => a.cycle)) list.push("How many units are left?");
  if (due.items.some((i) => i.due_date && daysFromNow(i.due_date) <= 7)) list.push("What is due this week?");
  if (medicines.data.length) list.push("Which medicines do I take?");
  if (vehicles.data.length) list.push("How much did I spend on fuel this month?");
  if (accounts.items.length) list.push("What are my reference numbers?");
  return list.slice(0, 5);
}

export function Chat() {
  const navigate = useNavigate();
  const [messages, setMessages] = useState(history);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: questions } = useData(suggest, "", "questions");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    history = messages;
    if (messages.length) end.current?.scrollIntoView();
  }, [messages, busy]);

  /** The suggested questions are answered on the phone; only typed ones may go to the AI. */
  async function send(raw: string, here = false) {
    const text = raw.trim();
    if (!text || busy) return;
    const before = messages.filter((m) => !m.failed).map(({ role, content }) => ({ role, content }));
    setMessages((m) => [...m, { role: "user", content: text }]);
    setInput("");
    setBusy(true);
    try {
      const { reply, sources } = await apiRequest<{ reply: string; sources?: Source[] }>("/api/assistant/chat", { method: "POST", body: { message: text, conversation_history: before, here } });
      setMessages((m) => [...m, { role: "assistant", content: reply, sources }]);
    } catch (error) {
      setMessages((m) => [...m, { role: "assistant", content: errorText(error), failed: true }]);
    }
    setBusy(false);
  }

  const chips = (
    <div className="flex flex-col items-start gap-2">
      {(questions ?? []).map((q) => <button key={q} type="button" onClick={() => void send(t(q), true)} className="min-h-12 rounded-control bg-fill px-4 py-2 text-start font-semibold active:bg-raised">{q}</button>)}
    </div>
  );

  return (
    <Screen title="Ask">
      {!messages.length ? (
        <div className="pt-3">
          <p className="text-title font-extrabold tracking-tight">Ask about your home</p>
          <p className="mb-5 mt-1 text-dim">{questions && !questions.length ? "Add a bill, medicine or task first. Then ask about it here." : "Answers come from what you saved in the app."}</p>
          {chips}
          {!getApiKey() ? <button type="button" className="mt-3 min-h-12 text-start font-semibold underline" onClick={() => navigate("/settings")}>Add a free AI key for any question</button> : null}
          <p className="mt-3 text-sm text-dim">{PRIVACY}</p>
        </div>
      ) : (
        <div className="space-y-3 py-2">
          {messages.map((m, i) => (
            <div key={i} className={`w-fit max-w-[88%] rounded-control px-3.5 py-2.5 ${m.role === "user" ? "ms-auto rounded-ee-paper bg-raised" : "rounded-es-paper bg-surface"}`}>
              <p className="whitespace-pre-wrap break-words">{m.content}</p>
              {m.sources?.length ? (
                <div className="mt-2 border-t border-line pt-1">
                  <p className="pt-1 text-sm text-dim">From what you saved</p>
                  {m.sources.map((s) => {
                    const Icon = iconFor(s.kind, s.title);
                    return <button key={s.path + s.title} type="button" onClick={() => navigate(s.path)} className="flex min-h-12 w-full items-center gap-2 text-start font-semibold"><Icon aria-hidden className="size-5 shrink-0 text-dim" /><span className="min-w-0 flex-1 break-words">{s.title}</span><ChevronRight aria-hidden className="flip-rtl size-4 shrink-0 text-dim" /></button>;
                  })}
                </div>
              ) : null}
            </div>
          ))}
          {busy ? <p role="status" className="w-fit rounded-control bg-surface px-3.5 py-2.5 text-dim">Thinking…</p> : null}
          <div ref={end} className="scroll-mb-48" />
        </div>
      )}
      <div aria-hidden className="h-16" />
      <form className="ask-bar fixed inset-x-0 z-20 bg-bg px-4 py-2" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
        <div className="mx-auto flex max-w-xl gap-2">
          <input aria-label="Message" placeholder="Type a question" value={input} onChange={(e) => setInput(e.target.value)} className="min-h-12 min-w-0 flex-1 rounded-control border-0 bg-fill px-4 text-base placeholder:text-dim" />
          <button type="submit" aria-label="Send" disabled={!input.trim() || busy} className="grid size-12 shrink-0 place-items-center rounded-control bg-brand text-on-brand"><SendHorizontal weight="fill" className="flip-rtl size-5" /></button>
        </div>
      </form>
    </Screen>
  );
}
