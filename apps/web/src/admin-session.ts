import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { request } from './api-client'

export type AdminSession = { expiresAt: string | null }
export const adminSessionKey = ['admin', 'session'] as const
export const inactiveAdminSession: AdminSession = { expiresAt: null }
const sessionUrl = '/api/admin/session'

export function useAdminSession() {
  return useQuery({
    queryKey: adminSessionKey,
    queryFn: ({ signal }) => request<AdminSession>({ url: sessionUrl, signal }),
    staleTime: Infinity,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
}

export function useChangeAdminSession() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (password: string | null) => request<AdminSession>(password == null
      ? { url: sessionUrl, method: 'DELETE' }
      : { url: sessionUrl, method: 'POST', data: { password } }),
    onMutate: () => client.cancelQueries({ queryKey: adminSessionKey }),
    onSuccess: (session) => client.setQueryData(adminSessionKey, session),
    // The password is submitted once and should not remain in the mutation cache.
    gcTime: 0,
  })
}
