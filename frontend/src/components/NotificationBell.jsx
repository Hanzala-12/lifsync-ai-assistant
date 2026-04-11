import { useState } from "react";
import { Bell, Check } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { listReminders, markReminderRead, snoozeReminder } from "../api/reminders";
import { formatDistanceToNow } from "date-fns";
import toast from "react-hot-toast";

export default function NotificationBell() {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);

  const { data: reminders = [] } = useQuery({
    queryKey: ["reminders"],
    queryFn: () => listReminders(true), // Unread only
    refetchInterval: 30000, // Check every 30s
  });

  const markReadMutation = useMutation({
    mutationFn: markReminderRead,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["reminders"] });
    },
  });

  const snoozeMutation = useMutation({
    mutationFn: ({ id, snooze_minutes }) => snoozeReminder(id, { snooze_minutes }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["reminders"] });
      toast.success("Reminder snoozed for 30 minutes");
    },
    onError: (error) => {
      toast.error(error?.response?.data?.detail || "Failed to snooze reminder");
    },
  });

  return (
    <div className="relative">
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="icon-action-button relative"
      >
        <Bell className="h-4 w-4" />
        {reminders.length > 0 && (
          <span className="absolute right-2 top-2 flex h-2.5 w-2.5 items-center justify-center rounded-full bg-[var(--color-overdue)]"></span>
        )}
      </button>

      {isOpen && (
        <div className="surface-raised absolute right-0 top-12 z-50 w-80 p-4 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold text-[var(--color-text)]">Notifications</h3>
            <span className="text-xs font-medium text-[var(--color-text-muted)]">{reminders.length} unread</span>
          </div>

          <div className="max-h-80 space-y-2 overflow-y-auto">
            {reminders.length === 0 ? (
              <p className="py-4 text-center text-sm text-[var(--color-text-muted)]">You're all caught up!</p>
            ) : (
              reminders.map((reminder) => (
                <div key={reminder.id} className="group flex flex-col gap-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3 outline-none transition-all">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-[var(--color-text)]">
                      {reminder.item_title || "Reminder"}
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => snoozeMutation.mutate({ id: reminder.id, snooze_minutes: 30 })}
                        className="rounded px-2 py-1 text-xs text-[var(--color-text-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-text)]"
                        title="Snooze 30 minutes"
                      >
                        Snooze
                      </button>
                      <button
                        onClick={() => markReadMutation.mutate(reminder.id)}
                        className="rounded p-1 text-[var(--color-text-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-text)]"
                        title="Mark as read"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="pb-1 text-xs text-[var(--color-text-muted)]">
                    Scheduled for: {formatDistanceToNow(new Date(reminder.snoozed_until || reminder.remind_at), { addSuffix: true })}
                  </div>
                  <div className="text-xs text-[var(--color-text-muted)]">
                    {reminder.is_recurring
                      ? `Recurring ${reminder.recurrence_pattern} x${reminder.recurrence_interval}`
                      : "One-time"}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
