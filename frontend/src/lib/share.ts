import { queryOptions, useQuery } from "@tanstack/react-query"

import { apiClient } from "./api"
import type { ShareKeyView, UserShare } from "./types"

// POST get-or-creates the link, so it's safe to drive from a query that fires
// whenever the share dialog is open — no separate "create" step needed.
//
// Scoped to the user, not the key: re-provisioning someone onto a different
// server keeps the URL they were given.
export const userShareQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: ["users", userId, "share"] as const,
    queryFn: () => apiClient.post<UserShare>(`users/${userId}/share`),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })

export function useUserShare(userId: string, enabled: boolean) {
  return useQuery({ ...userShareQueryOptions(userId), enabled })
}

export const shareViewQueryOptions = (slug: string) =>
  queryOptions({
    queryKey: ["share", slug, "view"] as const,
    queryFn: () => apiClient.get<ShareKeyView>(`share/${slug}/view`),
    retry: false,
  })
