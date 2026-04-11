import { useQuery } from "@tanstack/react-query";

import { listDocuments } from "../api/documents";

export function useDocuments(params = {}) {
  return useQuery({
    queryKey: ["documents", params],
    queryFn: () => listDocuments(params),
  });
}
