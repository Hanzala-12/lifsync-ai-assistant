import { useQuery } from "@tanstack/react-query";

import { getItemsSummary, listItems } from "../api/items";

export function useItems(params = {}) {
  return useQuery({
    queryKey: ["items", params],
    queryFn: () => listItems(params),
  });
}

export function useItemsSummary() {
  return useQuery({
    queryKey: ["items", "summary"],
    queryFn: () => getItemsSummary(),
  });
}
