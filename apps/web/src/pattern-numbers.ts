import type { Pattern } from './patterns-api'

const numericToken = /(?:[0-9０-９]{1,3}(?:[,，][0-9０-９]{3})+|[0-9０-９]+)(?:[.．][0-9０-９]+)?|[.．][0-9０-９]+/gu
const measurementUnit = /^[^\S\r\n]*(?:(?:mm|cm|km|m|kg|mg|g|oz|yd|in|ft)(?![A-Za-z])|밀리미터|센티미터|킬로미터|미터|킬로그램|그램|인치|시간|분|초|%|％)/iu

const stitchSuffix = /^[^\S\r\n]*(?:코|\(|\[|(?:CH|SL|BLO|[XVAWFEK])(?![A-Za-z]))/iu

const rowSpacing = String.raw`[^\S\r\n]*`
const rowNumbers = String.raw`[0-9０-９]+(?:${rowSpacing}(?:[~～–—−,，-]|및|또는|과|와)${rowSpacing}[0-9０-９]+)*`
const rowSuffix = String.raw`(?:번째${rowSpacing})?단(?:계)?(?:째)?(?:부터|까지|에서|으로|마다|씩|동안|별|은|는|을|를|이|가|도|에|만|의|과|와|로)?(?!\p{L})`
const rowCounts = new RegExp(
  String.raw`${rowNumbers}${rowSpacing}${rowSuffix}|(?:단\s*수|단\s*번호|\b(?:rounds?|rows?|rnds?)\b)${rowSpacing}[:=]?${rowSpacing}${rowNumbers}`,
  'giu',
)

export type PatternNumber = { start: number; end: number; value: number; fractional: boolean }

function numbersIn(text: string): PatternNumber[] {
  const rowRanges = [...text.matchAll(rowCounts)].map(({ 0: original, index = 0 }) => ({
    start: index,
    end: index + original.length,
  }))
  return [...text.matchAll(numericToken)].flatMap(({ 0: original, index = 0 }) => {
    const end = index + original.length
    if (rowRanges.some((range) => index < range.end && end > range.start)) return []
    const value = Number(original.normalize('NFKC').replaceAll(',', ''))
    if (!Number.isSafeInteger(Math.trunc(value))) return []
    const fractional = !Number.isInteger(value) || measurementUnit.test(text.slice(end))
    return [{ start: index, end, value, fractional }]
  })
}

export function createPatternNumberPreview(pattern: Pattern, scale: number) {
  const titles = pattern.steps.map((_, index) => {
    const title = pattern.stepTitles?.[index]
    return title && title !== (index + 1) + '단계' ? numbersIn(title) : []
  })
  const descriptions = pattern.steps.map(numbersIn)
  const stitchCounts = descriptions.flatMap((numbers, index) => numbers.flatMap(({ value, end, fractional }) =>
    !fractional && stitchSuffix.test(pattern.steps[index].slice(end)) ? [value] : [],
  ))
  const knownCounts = new Set([
    ...stitchCounts,
    ...(pattern.stepStitchCounts ?? []).filter((count) => count != null),
    ...(pattern.stepStitchMentions ?? []).flatMap((mentions) => mentions.map(({ count }) => count)),
  ])

  function adjustCount(value: number) {
    if (value === 0) return 0
    // Keep explicit doubling sequences together without using a lone 1 as a rounding anchor.
    let unit = value
    while (unit >= 4 && unit % 2 === 0 && knownCounts.has(unit) && knownCounts.has(unit / 2)) unit /= 2
    return Math.max(1, Math.round(unit * scale)) * (value / unit)
  }

  return {
    titles,
    descriptions,
    adjustCount,
    adjustNumber: ({ value, fractional }: PatternNumber) => fractional ? value * scale : adjustCount(value),
  }
}

export type PatternNumberPreview = ReturnType<typeof createPatternNumberPreview>
