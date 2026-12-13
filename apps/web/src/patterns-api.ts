import type { AxiosRequestConfig } from 'axios'
import { request } from './api-client'
import type { SizingConfig } from './pattern-resize'

export type PatternSummary = {
  id: string
  revision: string
  title: string
  createdAt: string
  stepCount: number
  coverPosition: number | null
}

export type Material = { name: string; details: string | null }
export type PatternRound = { label: string; description: string; color: string | null }
export type PatternStepDetail = { description: string; rounds: PatternRound[] }
export type StitchCountMention = { start: number; end: number; count: number }

export type Pattern = Pick<PatternSummary, 'id' | 'title' | 'createdAt' | 'revision'> & {
  stitchGlossary: string | null
  hookSizeMm: number | null
  baseStitchCount: number | null
  gaugeStitchesPer10cm: number | null
  baseYarnWeightG?: number | null
  sizingConfig?: SizingConfig | null
  steps: string[]
  stepDetails?: PatternStepDetail[]
  stepTitles?: string[]
  stepStitchCounts?: (number | null)[]
  stepStitchMentions?: StitchCountMention[][]
  materials: Material[]
  images: number[]
}

export type PatternVersion = Pick<Pattern, 'id' | 'revision'>

function requestPatterns<T>(config: AxiosRequestConfig) {
  return request<T>({ ...config, baseURL: '/api/patterns' })
}

export function patternPath(id: string) {
  return '/' + encodeURIComponent(id)
}

export function imageUrl(id: string, position: number, revision: string) {
  return '/api/patterns' + patternPath(id) + '/images/' + position + '?v=' + encodeURIComponent(revision)
}

export function imagePreview(id: string, position: number, revision: string, widths: number[], sizes: string) {
  const original = imageUrl(id, position, revision)
  return {
    src: original + '&w=' + widths[0],
    srcSet: widths.map(width => original + '&w=' + width + ' ' + width + 'w').join(', '),
    sizes,
  }
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long' }).format(new Date(value))
}

function matchRevision(revision: string) {
  return { 'If-Match': '"' + revision + '"' }
}

export function getPatterns(signal: AbortSignal) {
  return requestPatterns<PatternSummary[]>({ url: '', signal })
}

export function getPattern(id: string, signal: AbortSignal) {
  return requestPatterns<Pattern>({ url: patternPath(id), signal })
}

export function savePattern(body: FormData, pattern?: PatternVersion) {
  return requestPatterns<{ id: string }>(pattern
    ? { url: patternPath(pattern.id), method: 'PUT', data: body, headers: matchRevision(pattern.revision) }
    : { url: '', method: 'POST', data: body })
}

export function deletePattern(pattern: PatternVersion) {
  return requestPatterns<{ id: string }>({
    url: patternPath(pattern.id), method: 'DELETE', headers: matchRevision(pattern.revision),
  })
}
