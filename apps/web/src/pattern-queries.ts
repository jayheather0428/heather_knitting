import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { adminSessionKey, inactiveAdminSession } from './admin-session'
import { ApiError } from './api-client'
import { deletePattern, getPattern, getPatterns, savePattern } from './patterns-api'
import type { PatternSummary, PatternVersion } from './patterns-api'

const keys = {
  list: ['patterns', 'list'] as const,
  detail: (id: string) => ['patterns', 'detail', id] as const,
}

export function usePatternList() {
  return useQuery({
    queryKey: keys.list,
    queryFn: ({ signal }) => getPatterns(signal),
  })
}

export function usePattern(id: string) {
  return useQuery({
    queryKey: keys.detail(id),
    queryFn: ({ signal }) => getPattern(id, signal),
  })
}

function clearExpiredAdminSession(error: Error, client: ReturnType<typeof useQueryClient>) {
  if (error instanceof ApiError && error.status === 401) {
    client.setQueryData(adminSessionKey, inactiveAdminSession)
  }
}

export function useSavePattern() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ body, pattern }: { body: FormData; pattern?: PatternVersion }) => savePattern(body, pattern),
    onError: (error) => clearExpiredAdminSession(error, client),
    onSuccess: async ({ id }) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: keys.list }),
        client.invalidateQueries({ queryKey: keys.detail(id) }),
      ])
    },
  })
}

export function useDeletePattern() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: deletePattern,
    onError: (error) => clearExpiredAdminSession(error, client),
    onSuccess: ({ id }) => {
      client.setQueryData<PatternSummary[]>(keys.list, (patterns) => patterns?.filter((pattern) => pattern.id !== id))
      client.removeQueries({ queryKey: keys.detail(id) })
      return client.invalidateQueries({ queryKey: keys.list })
    },
  })
}
