import { format } from "date-fns";
import { useState } from "react";
import { CheckCircle, Trash2, BellRing, Mail, RefreshCcw, Send } from "lucide-react";
import toast from "react-hot-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import UrgencyBadge from "./UrgencyBadge";
import { updateItem, deleteItem } from "../api/items";
import { createReminder } from "../api/reminders";
import { useEmailConnections } from "../hooks/useEmailConnections";
import { generateReplyDraft, listSentReplies, sendReply } from "../api/replies";

export default function ItemCard({ item, highlighted = false }) {
  const queryClient = useQueryClient();
  const [isUpdating, setIsUpdating] = useState(false);
  const [isReplyModalOpen, setIsReplyModalOpen] = useState(false);
  const [isDraftLoading, setIsDraftLoading] = useState(false);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [toEmail, setToEmail] = useState("");
  const [replySubject, setReplySubject] = useState("");
  const [replyBody, setReplyBody] = useState("");

  const displayUrgency = item.final_urgency || item.urgency || "low";
  const isDuplicate = Boolean(item.is_duplicate && item.duplicate_of);

  const { data: emailConnections } = useEmailConnections();
  const gmailConnected = Boolean(emailConnections?.gmail?.connected);
  const outlookConnected = Boolean(emailConnections?.outlook?.connected);
  const canDraftReply = gmailConnected || outlookConnected;

  const { data: sentReplies = [] } = useQuery({
    queryKey: ["replies"],
    queryFn: () => listSentReplies(),
  });
  const hasReplied = sentReplies.some((reply) => String(reply.extracted_item_id) === String(item.id));

  const invalidateItemQueries = () => {
    queryClient.invalidateQueries(["items"]);
    queryClient.invalidateQueries(["items", "summary"]);
  };

  const handleResolve = async () => {
    try {
      setIsUpdating(true);
      await updateItem(item.id, { is_resolved: !item.is_resolved });
      toast.success(item.is_resolved ? "Marked unresolved" : "Item resolved!");
      invalidateItemQueries();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to update item");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = async () => {
    const confirm = window.confirm("Are you sure you want to delete this item?");
    if (!confirm) return;

    try {
      setIsUpdating(true);
      await deleteItem(item.id);
      toast.success("Item deleted");
      invalidateItemQueries();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to delete item");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleRemindMe = async () => {
    try {
      const remindAt = new Date();
      remindAt.setHours(remindAt.getHours() + 1);

      await createReminder({
        extracted_item_id: item.id,
        remind_at: remindAt.toISOString(),
        channel: "in_app"
      });
      toast.success("Reminder set for 1 hour from now!");
      queryClient.invalidateQueries(["reminders"]);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to set reminder");
    }
  };

  const handleRecurringReminder = async (pattern) => {
    try {
      const remindAt = new Date();
      remindAt.setMinutes(remindAt.getMinutes() + 30);

      await createReminder({
        extracted_item_id: item.id,
        remind_at: remindAt.toISOString(),
        channel: "in_app",
        is_recurring: true,
        recurrence_pattern: pattern,
        recurrence_interval: 1,
      });
      toast.success(`Recurring ${pattern} reminder created`);
      queryClient.invalidateQueries(["reminders"]);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to set recurring reminder");
    }
  };

  const handleKeepBoth = async () => {
    try {
      setIsUpdating(true);
      await updateItem(item.id, { is_duplicate: false, duplicate_of: null });
      toast.success("Keeping both items");
      invalidateItemQueries();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to keep both items");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleResolveOriginal = async () => {
    if (!item.duplicate_of) return;

    try {
      setIsUpdating(true);
      await updateItem(item.duplicate_of, { is_resolved: true });
      await updateItem(item.id, { is_duplicate: false, duplicate_of: null });
      toast.success("Original resolved. This item is now primary.");
      invalidateItemQueries();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to resolve original item");
    } finally {
      setIsUpdating(false);
    }
  };

  const openDraftModal = async () => {
    try {
      setIsDraftLoading(true);
      const draft = await generateReplyDraft({ extracted_item_id: item.id });
      setReplySubject(draft.subject || `Re: ${item.title}`);
      setReplyBody(draft.body || "");
      setToEmail("");
      setIsReplyModalOpen(true);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to generate draft");
    } finally {
      setIsDraftLoading(false);
    }
  };

  const regenerateDraft = async () => {
    try {
      setIsDraftLoading(true);
      const draft = await generateReplyDraft({ extracted_item_id: item.id });
      setReplySubject(draft.subject || `Re: ${item.title}`);
      setReplyBody(draft.body || "");
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to regenerate draft");
    } finally {
      setIsDraftLoading(false);
    }
  };

  const handleSendReply = async (channel) => {
    if (!toEmail.trim()) {
      toast.error("Please enter a recipient email");
      return;
    }

    try {
      setIsSendingReply(true);
      await sendReply({
        extracted_item_id: item.id,
        to_email: toEmail.trim(),
        subject: replySubject.trim() || `Re: ${item.title}`,
        body: replyBody.trim(),
        channel,
        confirm_and_send: true,
      });
      queryClient.invalidateQueries(["replies"]);
      toast.success(`Reply sent via ${channel === "gmail" ? "Gmail" : "Outlook"}`);
      setIsReplyModalOpen(false);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to send reply");
    } finally {
      setIsSendingReply(false);
    }
  };

  return (
    <>
      <article
        className={`surface-card p-4 transition-opacity ${item.is_resolved ? "opacity-60" : ""} ${
          highlighted ? "ring-2 ring-[var(--color-high)]" : ""
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className={`text-base font-semibold text-[var(--color-text)] ${item.is_resolved ? "line-through" : ""}`}>{item.title}</h3>
            {item.priority_reason ? <p className="text-xs italic muted">AI: {item.priority_reason}</p> : null}
            <p className="text-sm uppercase muted">{item.item_type} &middot; {item.entity_name || "Unknown entity"}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {isDuplicate ? (
                <>
                  <span className="rounded-full border border-[rgba(255,140,0,0.4)] bg-[rgba(255,140,0,0.14)] px-2 py-0.5 text-xs font-semibold text-[var(--color-high)]">
                    Duplicate
                  </span>
                  <Link
                    to={`/items?include_duplicates=true&highlight=${item.duplicate_of}`}
                    className="text-xs font-medium text-[var(--color-high)] underline"
                  >
                    Original
                  </Link>
                </>
              ) : null}
              {hasReplied ? (
                <span className="rounded-full border border-[rgba(76,175,80,0.4)] bg-[rgba(76,175,80,0.14)] px-2 py-0.5 text-xs font-semibold text-[var(--color-low)]">
                  Replied
                </span>
              ) : null}
            </div>
          </div>
          <UrgencyBadge urgency={displayUrgency} />
        </div>

        <div className="mt-3 flex items-center justify-between text-sm muted">
          <div className="space-y-1">
            <p>Due: {item.due_date ? format(new Date(item.due_date), "PPP") : "No due date"}</p>
            <p>Amount: {item.amount ? `${item.currency || "PKR"} ${item.amount}` : "N/A"}</p>
          </div>

          <div className="flex flex-col gap-2">
            <button
              onClick={handleRemindMe}
              disabled={isUpdating}
              className="flex items-center justify-center gap-1 rounded-lg border border-[rgba(0,120,212,0.4)] bg-[rgba(0,120,212,0.14)] px-3 py-1.5 text-xs font-semibold text-[var(--color-outlook)]"
              title="Remind me in 1 hour"
            >
              <BellRing className="h-4 w-4" />
              Remind Me
            </button>
            <button
              onClick={() => handleRecurringReminder("weekly")}
              disabled={isUpdating}
              className="flex items-center justify-center gap-1 rounded-lg border border-[rgba(0,209,178,0.35)] bg-[rgba(0,209,178,0.12)] px-3 py-1.5 text-xs font-semibold text-[var(--color-accent)]"
              title="Create recurring weekly reminder"
            >
              <BellRing className="h-4 w-4" />
              Recur Weekly
            </button>
            {canDraftReply ? (
              <button
                onClick={openDraftModal}
                disabled={isDraftLoading || isSendingReply || isUpdating}
                className="flex items-center justify-center gap-1 rounded-lg border border-[rgba(108,99,255,0.4)] bg-[var(--color-accent-glow)] px-3 py-1.5 text-xs font-semibold text-[var(--color-accent)]"
                title="Generate and review a reply draft"
              >
                <Mail className="h-4 w-4" />
                {isDraftLoading ? "Drafting..." : "Draft Reply"}
              </button>
            ) : null}
            <div className="flex gap-2">
              <button
                onClick={handleResolve}
                disabled={isUpdating}
                className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  item.is_resolved
                    ? "border border-[var(--color-border)] bg-[var(--color-surface-raised)] text-[var(--color-text-muted)]"
                    : "border border-[rgba(76,175,80,0.35)] bg-[rgba(76,175,80,0.14)] text-[var(--color-low)]"
                }`}
                title={item.is_resolved ? "Mark as unresolved" : "Mark as resolved"}
              >
                <CheckCircle className="h-4 w-4" />
                {item.is_resolved ? "Undo" : "Resolve"}
              </button>
              {isDuplicate ? (
                <button
                  onClick={handleKeepBoth}
                  disabled={isUpdating}
                  className="flex items-center gap-1 rounded-lg border border-[rgba(255,140,0,0.35)] bg-[rgba(255,140,0,0.14)] px-3 py-1.5 text-xs font-semibold text-[var(--color-high)]"
                  title="Keep this item as a separate record"
                >
                  Keep Both
                </button>
              ) : null}
              {isDuplicate ? (
                <button
                  onClick={handleResolveOriginal}
                  disabled={isUpdating}
                  className="flex items-center gap-1 rounded-lg border border-[rgba(76,175,80,0.35)] bg-[rgba(76,175,80,0.14)] px-3 py-1.5 text-xs font-semibold text-[var(--color-low)]"
                  title="Mark the original item as resolved and keep this one"
                >
                  Resolve Original
                </button>
              ) : null}
              <button
                onClick={handleDelete}
                disabled={isUpdating}
                className="flex items-center gap-1 rounded-lg border border-[rgba(255,77,77,0.35)] bg-[rgba(255,77,77,0.12)] px-3 py-1.5 text-xs font-semibold text-[var(--color-overdue)]"
                title={isDuplicate ? "Delete duplicate item" : "Delete item"}
              >
                <Trash2 className="h-4 w-4" />
                {isDuplicate ? "Delete This One" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      </article>

      {isReplyModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="surface-card w-full max-w-2xl p-5 shadow-2xl">
            <h3 className="text-lg font-semibold text-[var(--color-text)]">Draft Reply</h3>
            <div className="mt-4 space-y-3">
              <label className="block text-sm muted">
                To
                <input
                  type="email"
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3"
                  placeholder="recipient@example.com"
                />
              </label>
              <label className="block text-sm muted">
                Subject
                <input
                  type="text"
                  value={replySubject}
                  onChange={(e) => setReplySubject(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3"
                />
              </label>
              <label className="block text-sm muted">
                Body
                <textarea
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  className="mt-1 min-h-44 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3"
                />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={regenerateDraft}
                  disabled={isDraftLoading || isSendingReply}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-2 text-sm font-semibold text-[var(--color-text)]"
                >
                  <RefreshCcw className="h-4 w-4" />
                  {isDraftLoading ? "Regenerating..." : "Regenerate"}
                </button>
                {gmailConnected ? (
                  <button
                    type="button"
                    onClick={() => handleSendReply("gmail")}
                    disabled={isSendingReply}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--color-gmail)] px-3 py-2 text-sm font-semibold text-white"
                  >
                    <Send className="h-4 w-4" />
                    Send via Gmail
                  </button>
                ) : null}
                {outlookConnected ? (
                  <button
                    type="button"
                    onClick={() => handleSendReply("outlook")}
                    disabled={isSendingReply}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--color-outlook)] px-3 py-2 text-sm font-semibold text-white"
                  >
                    <Send className="h-4 w-4" />
                    Send via Outlook
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setIsReplyModalOpen(false)}
                className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-2 text-sm font-semibold text-[var(--color-text)]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
