import { DATA_UPDATED_EVENT } from "@/lib/api";

export const emitChange = () => window.dispatchEvent(new CustomEvent(DATA_UPDATED_EVENT));
