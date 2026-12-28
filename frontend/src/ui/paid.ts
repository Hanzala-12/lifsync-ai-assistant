import { toast } from "sonner";
import { apiRequest } from "@/lib/api";
import { markUtilityBillPaid } from "@/lib/services";
import { run } from "./data";

export const unpay = (id: string) => run(() => apiRequest(`/api/utility/bills/${id}/mark-unpaid`, { method: "PATCH" }), "Marked as not paid.");

/** Marking a bill paid can always be taken back. */
export async function markPaid(id: string) {
  if (await run(() => markUtilityBillPaid(id))) toast.success("Marked as paid.", { duration: 6000, action: { label: "Undo", onClick: () => void unpay(id) } });
}
