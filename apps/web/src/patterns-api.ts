import axios from 'axios'
import type { AxiosRequestConfig } from 'axios'

export type PatternSummary = {
  id: string
  revision: string
  title: string
  createdAt: string
  stepCount: number
  coverPosition: number | null
}

export type Material = { name: string; details: string | null }
export type StitchCountMention = { start: number; end: number; count: number }

export type Pattern = Pick<PatternSummary, 'id' | 'title' | 'createdAt' | 'revision'> & {
  stitchGlossary: string | null
  hookSizeMm: number | null
  baseStitchCount: number | null
  gaugeStitchesPer10cm: number | null
  steps: string[]
  stepTitles?: string[]
  stepStitchCounts?: (number | null)[]
  stepStitchMentions?: StitchCountMention[][]
  materials: Material[]
  images: number[]
}

export type PatternVersion = Pick<Pattern, 'id' | 'revision'>

const api = axios.create({ baseURL: '/api/patterns' })

export function patternPath(id: string) {
  return '/' + encodeURIComponent(id)
}

export function imageUrl(id: string, position: number, revision: string) {
  return '/api/patterns' + patternPath(id) + '/images/' + position + '?v=' + encodeURIComponent(revision)
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long' }).format(new Date(value))
}

function matchRevision(revision: string) {
  return { 'If-Match': '"' + revision + '"' }
}

export function getPatterns(signal: AbortSignal) {
  return request<PatternSummary[]>({ url: '', signal })
}

export function getPattern(id: string, signal: AbortSignal) {
  return request<Pattern>({ url: patternPath(id), signal })
}

export function savePattern(body: FormData, pattern?: PatternVersion) {
  return request<{ id: string }>(pattern
    ? { url: patternPath(pattern.id), method: 'PUT', data: body, headers: matchRevision(pattern.revision) }
    : { url: '', method: 'POST', data: body })
}

export function deletePattern(pattern: PatternVersion) {
  return request<{ id: string }>({
    url: patternPath(pattern.id), method: 'DELETE', headers: matchRevision(pattern.revision),
  })
}

async function request<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    const { data } = await api.request<T>(config)
    return data
  } catch (error) {
    if (axios.isCancel(error)) throw error
    if (axios.isAxiosError<{ message?: unknown }>(error)) {
      const response = error.response
      if (!response) throw new Error('서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.')
      if (response.status === 413) throw new Error('이미지는 전체 4 MB까지 등록할 수 있습니다.')
      if ((response.status < 500 || response.status === 503) && typeof response.data?.message === 'string') {
        throw new Error(response.data.message)
      }
    }
    throw new Error('요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.')
  }
}
