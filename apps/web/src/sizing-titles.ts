import type { Pattern } from './patterns-api'
import type { ResizedRound, SizingConfig } from './pattern-resize'

function roundNumber(label?: string) {
  return Number(label?.match(/^(?:제\s*)?(\d+)\s*단$/u)?.[1])
}

export function resizedStageText(pattern: Pattern, config: SizingConfig, calculated: (ResizedRound[] | null)[], scale: number) {
  if (scale === 1) return pattern
  const titles = [...(pattern.stepTitles ?? [])]
  const details = [...(pattern.stepDetails ?? [])]
  calculated.forEach((rows, index) => {
    const original = details[index]
    const stage = config.stages[index]
    if (!rows?.length || !original?.rounds.length || !stage?.rounds.length) return
    const fromFirst = roundNumber(original.rounds[0].label)
    const fromLast = roundNumber(original.rounds.at(-1)?.label)
    const toFirst = roundNumber(rows[0].label)
    const toLast = roundNumber(rows.at(-1)?.label)
    const fromCount = stage.rounds.at(-1)!.count
    const toCount = rows.at(-1)!.count
    const stitchesPerCell = stage.stitchesPerCell

    function quantities(value: string) {
      return value.replace(/(\d+)([ \t]*)(코|칸)(?!바늘|씩|마다|당)/gu, (match, digits, space, unit) => {
        const amount = Number(digits)
        if (unit === '코') return amount === fromCount ? toCount + space + unit : match
        return stitchesPerCell && amount * stitchesPerCell === fromCount && toCount % stitchesPerCell === 0
          ? toCount / stitchesPerCell + space + unit : match
      })
    }

    if (titles[index]) titles[index] = quantities(titles[index].replace(
      /(\d+)(?:([ \t]*[~～–-][ \t]*)(\d+))?([ \t]*단)(?!계|씩|마다)/gu,
      (match, a, separator, b, suffix) => {
        if (Number(a) !== fromFirst || !toFirst || !toLast) return match
        if (separator) return Number(b) === fromLast ? toFirst + separator + toLast + suffix : match
        return fromFirst === fromLast ? toFirst + (toFirst === toLast ? '' : '~' + toLast) + suffix : match
      },
    ))
    if (fromCount !== toCount) details[index] = {
      ...original,
      description: original.description.replace(/[^\r\n.]*?(?:유지(?:합니다|해요|하면서|하고|할 때)?)(?=\.|\s|$)/gu, quantities),
    }
  })
  return { ...pattern, stepTitles: titles, stepDetails: details }
}
