import { format } from "date-fns";
import { useQuery } from "@tanstack/react-query";

import EmptyState from "../components/EmptyState";
import LoadingSpinner from "../components/LoadingSpinner";
import { listSentReplies } from "../api/replies";

export default function Replies() {
  const { data, isLoading } = useQuery({
    queryKey: ["replies"],
    queryFn: () => listSentReplies(),
  });

  if (isLoading) {
    return <LoadingSpinner label="Loading sent replies..." />;
  }

  const replies = data || [];
  if (replies.length === 0) {
    return <EmptyState title="No replies sent yet" description="Draft and send replies from your item cards." />;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-[var(--color-text)]">Sent Replies</h1>
      <div className="surface-card overflow-x-auto p-4">
        <table className="min-w-full text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--color-border)] muted">
              <th className="py-2 pr-4">Sent At</th>
              <th className="py-2 pr-4">Channel</th>
              <th className="py-2 pr-4">To</th>
              <th className="py-2 pr-4">Subject</th>
              <th className="py-2 pr-4">Body</th>
            </tr>
          </thead>
          <tbody>
            {replies.map((reply) => (
              <tr key={reply.id} className="border-b border-[rgba(255,255,255,0.06)] align-top">
                <td className="py-3 pr-4 muted">{format(new Date(reply.sent_at), "PPP p")}</td>
                <td className="py-3 pr-4 uppercase muted">{reply.sent_via}</td>
                <td className="py-3 pr-4 text-[var(--color-text)]">{reply.to_email}</td>
                <td className="py-3 pr-4 font-medium text-[var(--color-text)]">{reply.subject}</td>
                <td className="py-3 pr-4 muted">
                  <div className="max-w-lg whitespace-pre-wrap line-clamp-4">{reply.body}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
