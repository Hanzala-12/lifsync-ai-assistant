import { useEffect, useMemo, useState } from "react";
import { Mail, Search } from "lucide-react";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ApiError } from "@/lib/api";
import { formatDateTimePK } from "@/lib/format";
import { listSentReplies, SentReply } from "@/lib/services";

export function Replies() {
  const [isLoading, setIsLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [replies, setReplies] = useState<SentReply[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function loadReplies() {
      try {
        setIsLoading(true);
        const payload = await listSentReplies();
        if (!cancelled) {
          setReplies(payload.items || []);
        }
      } catch (error) {
        if (!cancelled) {
          const message = error instanceof ApiError ? error.message : "Failed to load sent replies";
          toast.error(message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadReplies();
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredReplies = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return replies;
    }
    return replies.filter((reply) => {
      return (
        reply.to_email.toLowerCase().includes(normalized) ||
        reply.subject.toLowerCase().includes(normalized) ||
        reply.sent_via.toLowerCase().includes(normalized)
      );
    });
  }, [query, replies]);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Sent Replies</h1>
          <p className="text-muted-foreground mt-1">History of Gmail and Outlook replies sent from LifeSync.</p>
        </div>
        <Button variant="outline" className="gap-2" onClick={() => window.location.assign("/items")}>
          <Mail className="w-4 h-4" /> Open Items to Draft
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row justify-between gap-4 items-center bg-secondary/30 p-2 rounded-xl border border-border/50">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by recipient, channel, or subject..."
              className="pl-9 bg-background"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading sent replies...</p>
        ) : filteredReplies.length === 0 ? (
          <Card className="border-border/50 shadow-sm">
            <CardContent className="p-6 text-sm text-muted-foreground">
              No sent replies found yet.
            </CardContent>
          </Card>
        ) : (
          filteredReplies.map((reply) => (
            <Card key={reply.id} className="border-border/50 shadow-sm hover:shadow-md transition-shadow">
              <CardContent className="p-4 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold truncate">{reply.subject}</h3>
                  <Badge variant="outline" className="uppercase">{reply.sent_via}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">To: {reply.to_email}</p>
                <p className="text-xs text-muted-foreground">Sent: {formatDateTimePK(reply.sent_at)}</p>
                <div className="text-sm text-muted-foreground whitespace-pre-wrap line-clamp-4 pt-1 border-t border-border/60 mt-1">
                  {reply.body}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
