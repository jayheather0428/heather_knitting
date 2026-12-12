import type { PatternRound } from './patterns-api'

const roundLine = /^(?:제\s*)?(\d{1,3})(?:\s*[~～–-]\s*(\d{1,3}))?\s*단(?:\*\*)?(?:\s*[(（]([\p{L}#][^()（）\r\n]{0,59})[)）])?(?:\s*[:：.]\s*(.*)|\s+(\S.*))$/u

function roundLabelNumbers(label: string) {
  return label.trim().match(/^(?:제\s*)?(\d{1,6})(?:\s*[~～–-]\s*(\d{1,6}))?\s*단(?!계)/u)
}

export function nextRoundNumber(previous: number | undefined, rounds: PatternRound[]) {
  return previous == null ? Number(roundLabelNumbers(rounds[0]?.label ?? '')?.[1]) || 1 : previous + 1
}

export function lastWrittenRoundNumber(previous: number | undefined, rounds: PatternRound[]) {
  for (const { label } of rounds) {
    const match = roundLabelNumbers(label)
    previous = Math.max((previous ?? 0) + 1, Number(match?.[2] ?? match?.[1] ?? 0))
  }
  return previous
}

export function readPatternRoundLine(line: string) {
  const match = line.trim().replace(/^(?:[-*•·]\s+)?(?:\*\*)?/u, '').match(roundLine)
  if (!match) return null
  const first = Number(match[1])
  const last = Number(match[2] ?? match[1])
  if (first < 1 || last < first) return null
  return { first, last, color: match[3]?.trim() || null, description: (match[4] ?? match[5] ?? '').trim() }
}

export function splitPatternRounds(text: string) {
  const rounds: PatternRound[] = []
  const general: string[] = []
  const lines = text.split(/\r?\n/u)
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const round = readPatternRoundLine(line)
    if (!round || rounds.length + round.last - round.first + 1 > 100) {
      general.push(line)
      continue
    }

    const following = lines[index + 1]?.trim()
    const description = round.description ||
      (following && !readPatternRoundLine(following) && !/^(?:#|\[|[(（]|[-*•·]\s|\d+[.)]\s)/u.test(following) ? following : '')
    if (!description) {
      general.push(line)
      continue
    }
    for (let number = round.first; number <= round.last; number++) {
      rounds.push({ label: number + '단', description, color: round.color })
    }
    if (!round.description) index++
  }
  return { description: general.join('\n').trim(), rounds }
}
