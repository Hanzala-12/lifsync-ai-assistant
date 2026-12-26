import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { MessageSquare, X, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { motion, AnimatePresence } from "motion/react";
import { toast } from "sonner";

import { apiRequest, ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type AssistantChatResponse = {
  reply: string;
};

const starterQuestions = [
  "What bills are due this week?",
  "What should I prioritize today?",
  "Do I have any overdue items?",
  "Summarize my unresolved utility tasks.",
];

export function AIAssistant() {
  const { token } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const endRef = useRef<HTMLDivElement | null>(null);

  const canSend = useMemo(() => Boolean(input.trim()) && !isSending, [input, isSending]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen, isSending]);

  async function sendMessage(rawText: string) {
    const text = rawText.trim();
    if (!text || isSending || !token) {
      return;
    }

    const history = messages.map((message) => ({ role: message.role, content: message.content }));
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setInput("");

    try {
      setIsSending(true);
      const result = await apiRequest<AssistantChatResponse>("/api/assistant/chat", {
        method: "POST",
        body: {
          message: text,
          conversation_history: history,
        },
      });

      const reply = result.reply?.trim() || "I could not generate a response right now.";
      setMessages((prev) => [...prev, { role: "assistant", content: reply }]);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Assistant is unavailable right now.";
      toast.error(message);
      setMessages((prev) => [...prev, { role: "assistant", content: "I ran into an error while answering. Please try again." }]);
    } finally {
      setIsSending(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendMessage(input);
  }

  if (!token) {
    return null;
  }

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-28 right-3 z-50 w-[calc(100vw-1.5rem)] max-w-[380px] shadow-2xl md:bottom-20 md:right-6"
          >
            <Card className="flex flex-col h-[500px] border-border/50 bg-background/95 backdrop-blur-xl overflow-hidden">
              <div className="p-4 border-b bg-primary/5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center">
                    <Sparkles className="w-4 h-4 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-medium text-sm">LifeSync AI</h3>
                    <p className="text-xs text-muted-foreground">Always here to help</p>
                  </div>
                </div>
                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full" onClick={() => setIsOpen(false)}>
                  <X className="w-4 h-4" />
                </Button>
              </div>
              
              <ScrollArea className="flex-1 p-4">
                <div className="space-y-4">
                  {messages.length === 0 ? (
                    <>
                      <div className="flex gap-3">
                        <Avatar className="w-8 h-8 border">
                          <AvatarFallback className="bg-primary/10 text-primary"><Sparkles className="w-4 h-4" /></AvatarFallback>
                        </Avatar>
                        <div className="bg-secondary p-3 rounded-2xl rounded-tl-sm text-sm max-w-[80%]">
                          Hello! I can answer questions using your real LifeSync data.
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 pl-11">
                        {starterQuestions.map((question) => (
                          <button
                            key={question}
                            className="text-xs px-2 py-1 rounded-full border bg-background hover:bg-secondary"
                            type="button"
                            onClick={() => sendMessage(question)}
                          >
                            {question}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : null}

                  {messages.map((message, index) => (
                    <div key={`${message.role}-${index}`} className={`flex gap-3 ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                      {message.role === "assistant" ? (
                        <Avatar className="w-8 h-8 border">
                          <AvatarFallback className="bg-primary/10 text-primary"><Sparkles className="w-4 h-4" /></AvatarFallback>
                        </Avatar>
                      ) : null}
                      <div
                        className={`p-3 rounded-2xl text-sm max-w-[80%] whitespace-pre-wrap ${
                          message.role === "user"
                            ? "bg-primary text-primary-foreground rounded-tr-sm"
                            : "bg-secondary rounded-tl-sm"
                        }`}
                      >
                        {message.content}
                      </div>
                    </div>
                  ))}

                  {isSending ? (
                    <div className="flex gap-3">
                      <Avatar className="w-8 h-8 border">
                        <AvatarFallback className="bg-primary/10 text-primary"><Sparkles className="w-4 h-4" /></AvatarFallback>
                      </Avatar>
                      <div className="bg-secondary p-3 rounded-2xl rounded-tl-sm text-sm max-w-[80%]">
                        Thinking...
                      </div>
                    </div>
                  ) : null}
                  <div ref={endRef} />
                </div>
              </ScrollArea>

              <div className="p-4 border-t bg-background">
                <form className="flex items-center gap-2" onSubmit={handleSubmit}>
                  <Input 
                    placeholder="Ask me anything..." 
                    className="rounded-full bg-secondary/50 border-none focus-visible:ring-1"
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                  />
                  <Button type="submit" size="icon" className="rounded-full shrink-0" disabled={!canSend}>
                    <Send className="w-4 h-4" />
                  </Button>
                </form>
              </div>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      <Button
        size="icon"
        className="fixed bottom-24 right-4 h-12 w-12 rounded-full shadow-xl hover:shadow-2xl transition-all duration-300 z-50 md:bottom-6 md:right-6 md:h-14 md:w-14"
        onClick={() => setIsOpen(!isOpen)}
      >
        {isOpen ? <X className="w-6 h-6" /> : <MessageSquare className="w-6 h-6" />}
      </Button>
    </>
  );
}
