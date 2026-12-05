export type PatternSummary = {
  id: string
  revision: string
  title: string
  createdAt: string
  stepCount: number
  coverPosition: number | null
}

export type Material = { name: string; details: string | null }

export type Pattern = Pick<PatternSummary, 'id' | 'title' | 'createdAt' | 'revision'> & {
  steps: string[]
  stepTitles?: string[]
  materials: Material[]
  images: number[]
}

export function imageUrl(id: string, position: number, revision: string) {
  return '/api/patterns/' + encodeURIComponent(id) + '/images/' + position + '?v=' + encodeURIComponent(revision)
}

export function patternPath(id: string) {
  return '/' + encodeURIComponent(id)
}

export function matchRevision(revision: string) {
  return { 'If-Match': '"' + revision + '"' }
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long' }).format(new Date(value))
}

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch('/api/patterns' + path, options)
  } catch (error) {
    if (options?.signal?.aborted) throw error
    throw new Error('서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.')
  }

  if (response.ok) return response.json() as Promise<T>
  if (response.status === 413) throw new Error('이미지는 전체 4 MB까지 등록할 수 있습니다.')
  const error = await response.json().catch(() => null)
  const message = error?.message
  if (response.status < 500 && typeof message === 'string') throw new Error(message)
  if (response.status === 503 && typeof message === 'string') throw new Error(message)
  throw new Error('요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.')
}
