import { useQuery } from "@tanstack/react-query";

import { getGmailStatus } from "../api/gmail";
import { getOutlookStatus } from "../api/outlook";

export function useEmailConnections() {
  return useQuery({
    queryKey: ["email-connections"],
    queryFn: async () => {
      const [gmail, outlook] = await Promise.all([getGmailStatus(), getOutlookStatus()]);
      return { gmail, outlook };
    },
    staleTime: 30000,
  });
}
