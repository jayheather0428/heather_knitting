import type { Pattern } from './patterns-api'

const numericToken = /(?:[0-9０-９]{1,3}(?:[,，][0-9０-９]{3})+|[0-9０-９]+)(?:[.．][0-9０-９]+)?|[.．][0-9０-９]+/gu
const measurementUnit = /^[^\S\r\n]*(?:(?:mm|cm|km|m|kg|mg|g|oz|yd|in|ft)(?![A-Za-z])|밀리미터|센티미터|킬로미터|미터|킬로그램|그램|인치|시간|분|초|%|％)/iu

const stitchSuffix = /^[^\S\r\n]*(?:코|\(|\[|(?:CH|SL|BLO|[XVAWFEK])(?![A-Za-z]))/iu

export type PatternNumber = { start: number; end: number; value: number; fractional: boolean }

function numbersIn(text: string): PatternNumber[] {
  return [...text.matchAll(numericToken)].flatMap(({ 0: original, index = 0 }) => {
    const value = Number(original.normalize('NFKC').replaceAll(',', ''))
    if (!Number.isSafeInteger(Math.trunc(value))) return []
    const end = index + original.length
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
