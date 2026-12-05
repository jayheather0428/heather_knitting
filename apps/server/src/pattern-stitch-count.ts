const integer = String.raw`([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)`
const statedTotal = new RegExp(String.raw`(?:총|합계|전체|최종)\s*[:=]?\s*${integer}\s*코(?!씩|마다)`, 'dgu')
const endingTotal = new RegExp(String.raw`(?:=\s*${integer}(?:\s*코)?|\(\s*${integer}(?:\s*코)?\s*\)|\[\s*${integer}(?:\s*코)?\s*\])\s*[.。!]?\s*$`, 'du')
const describedCount = new RegExp(String.raw`(?<![\d.,~+\-])${integer}\s*코(?:를?\s*잡|로\s*(?:시작|마무리|완성)|가?\s*됩니다)`, 'dgu')
const ringCount = new RegExp(String.raw`(?:매직\s*(?:링|서클)|원형\s*링)에?[^\d\n]*${integer}\s*코\s*[.。!]?\s*$`, 'du')
const countOnly = new RegExp(String.raw`^\s*${integer}\s*코\s*[.。!]?\s*$`, 'du')

type StitchCountMention = { start: number; end: number; count: number }

export function analyzeStepStitchCounts(description: string) {
  let count: number | null = null
  const mentions: StitchCountMention[] = []
  // Read explicit totals on each line without summing stitch instructions or repetitions.
  for (const { 0: original, index = 0 } of description.matchAll(/[^\r\n]+/gu)) {
    const line = original.normalize('NFKC')
    const matches = [
      ...line.matchAll(statedTotal), ...line.matchAll(describedCount),
      line.match(endingTotal), line.match(ringCount), line.match(countOnly),
    ]
    const seen = new Set<number>()
    for (const match of matches) {
      const range = match?.indices?.slice(1).find(Boolean)
      if (!range) continue
      const [start, end] = range
      if (seen.has(start)) continue
      seen.add(start)
      const digits = line.slice(start, end)
      const amount = Number(digits.replaceAll(',', ''))
      if (amount > 10000) continue
      count = Math.max(count ?? 0, amount)
      // Only annotate an unambiguous range in the original string after Unicode normalization.
      if (original.slice(0, start).normalize('NFKC') === line.slice(0, start) &&
          original.slice(start, end).normalize('NFKC') === digits) {
        mentions.push({ start: index + start, end: index + end, count: amount })
      }
    }
  }
  return { count, mentions: mentions.sort((left, right) => left.start - right.start) }
}

export function extractStepStitchCount(description: string): number | null {
  return analyzeStepStitchCounts(description).count
}
