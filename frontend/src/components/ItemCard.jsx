import { format } from "date-fns";
import { useState } from "react";
import { CheckCircle, Trash2, BellRing } from "lucide-react";
import toast from "react-hot-toast";
import { useQueryClient } from "@tanstack/react-query";

import UrgencyBadge from "./UrgencyBadge";
import { updateItem, deleteItem } from "../api/items";
import { createReminder } from "../api/reminders";

export default function ItemCard({ item }) {
  const queryClient = useQueryClient();
  const [isUpdating, setIsUpdating] = useState(false);

  const handleResolve = async () => {
    try {
      setIsUpdating(true);
      await updateItem(item.id, { is_resolved: !item.is_resolved });
      toast.success(item.is_resolved ? "Marked unresolved" : "Item resolved!");
      queryClient.invalidateQueries(["items"]);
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
      queryClient.invalidateQueries(["items"]);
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

  return (
    <article className={`rounded-2xl bg-white p-4 shadow-soft transition-opacity ${item.is_resolved ? "opacity-60" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className={`text-base font-semibold text-brand-ink ${item.is_resolved ? "line-through" : ""}`}>{item.title}</h3>
          <p className="text-sm text-slate-500 uppercase">{item.item_type} &middot; {item.entity_name || "Unknown entity"}</p>
        </div>
        <UrgencyBadge urgency={item.urgency} />
      </div>

      <div className="mt-3 flex items-center justify-between text-sm text-slate-600">
        <div className="space-y-1">
          <p>Due: {item.due_date ? format(new Date(item.due_date), "PPP") : "No due date"}</p>
          <p>Amount: {item.amount ? `${item.currency || "PKR"} ${item.amount}` : "N/A"}</p>
        </div>

        <div className="flex flex-col gap-2">
          <button
            onClick={handleRemindMe}
            disabled={isUpdating}
            className="flex items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100"
            title="Remind me in 1 hour"
          >
            <BellRing className="h-4 w-4" />
            Remind Me
          </button>
          <div className="flex gap-2">
            <button
              onClick={handleResolve}
              disabled={isUpdating}
              className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${       
              item.is_resolved ? "bg-slate-100 text-slate-600 hover:bg-slate-200" : "bg-brand-moss/10 text-brand-moss hover:bg-brand-moss/20"
            }`}
            title={item.is_resolved ? "Mark as unresolved" : "Mark as resolved"}
          >
            <CheckCircle className="h-4 w-4" />
            {item.is_resolved ? "Undo" : "Resolve"}
          </button>
          <button
             onClick={handleDelete}
             disabled={isUpdating}
             className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
             title="Delete item"
          >
             <Trash2 className="h-4 w-4" />
             Delete
          </button>
          </div>
        </div>
      </div>
    </article>
  );
}
