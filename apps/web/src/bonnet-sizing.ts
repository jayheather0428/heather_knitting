
import type { Pattern, PatternRound } from './patterns-api'
import type { ResizedRound } from './pattern-resize'

function total(round: PatternRound) {
  return Number(round.description.match(/\((\d+)코(?:로 시작)?\)/u)?.[1])
}

function sizedDescription(source: PatternRound, count: number) {
  return source.description.replace(/\(\d+코\)/u, '(' + count + '코)')
}

export function readBonnetRules(pattern: Pick<Pattern, 'stepDetails' | 'stepTitles'>) {
  const [crown, body, brim] = pattern.stepDetails ?? []
  if (!crown?.rounds.length || !body?.rounds.length || !brim?.rounds.length ||
      !pattern.stepTitles?.[3]?.includes('목 테두리') || !pattern.stepTitles[4]?.includes('자수')) return null

  const crownCounts = crown.rounds.map(total)
  const ringStart = crownCounts[0]
  const increment = crownCounts[1] - ringStart
  const crownEnd = crownCounts.at(-1)!
  const pause = crownCounts.findIndex((count, index) => index > 0 && count === crownCounts[index - 1])
  if (!/매직링.*한길긴뜨기/u.test(crown.rounds[0].description) || !(ringStart > 0 && increment > 0) || pause !== crownCounts.length - 2 ||
      crownCounts.slice(1).some((count, index) => count - crownCounts[index] !== (index + 1 === pause ? 0 : increment)) ||
      body.rounds.some(round => total(round) !== crownEnd)) return null

  const neck = Number(brim.rounds[0].description.match(/목 뒤\s*(\d+)코/u)?.[1])
  const firstBrimCount = crownEnd - neck
  if (!neck || total(brim.rounds[0]) !== firstBrimCount) return null
  const workedBrim = brim.rounds.slice(1)
  const finish = workedBrim.at(-1)
  const workedCounts = workedBrim.map(total)
  if (!finish || !/마무리/u.test(finish.description) || workedCounts.some(count => !Number.isInteger(count) || count < 1)) return null
  const enlargements = workedCounts.flatMap((count, index) => count > (workedCounts[index - 1] ?? firstBrimCount) ? [index] : [])
  const cadence = enlargements[1] - enlargements[0]
  const phrases = (index: number) => Array.from(workedBrim[index].description.matchAll(/\(한길\s+(\d+),\s*늘림\)\s*×\s*(\d+)/gu),
    match => ({ plain: Number(match[1]), repetitions: Number(match[2]) }))
  const firstGroups = enlargements.length ? phrases(enlargements[0]) : []
  const nextGroups = enlargements.length > 1 ? phrases(enlargements[1]) : []
  const [outer, middle, otherOuter] = nextGroups
  if (!outer || !middle || !otherOuter || outer.plain !== otherOuter.plain || outer.repetitions !== 1 || otherOuter.repetitions !== 1 ||
      firstGroups.length !== 1 || firstGroups[0].plain !== outer.plain || firstGroups[0].repetitions !== middle.repetitions + 2 ||
      enlargements[0] !== 0 || !(cadence > 0) || enlargements.some((position, index) => position !== index * cadence)) return null
  const outerAndEdges = 2 * (outer.plain + 1) + 4
  if (increment % middle.repetitions !== 0) return null
  for (const [index, position] of enlargements.entries()) {
    const prior = workedCounts[position - 1] ?? firstBrimCount
    const expectedMiddle = firstGroups[0].plain + index
    if (prior !== outerAndEdges + middle.repetitions * (expectedMiddle + 1) ||
        workedCounts[position] !== prior + middle.repetitions ||
        (index > 0 && JSON.stringify(phrases(position)) !== JSON.stringify([outer, { ...middle, plain: expectedMiddle }, otherOuter]))) return null
  }

  const minimumEnd = outerAndEdges + middle.repetitions + neck
  const minimumIncreases = Math.max(1, Math.ceil((minimumEnd - ringStart) / increment))
  const minimumScale = Math.max(0.5, Math.ceil((ringStart + (minimumIncreases - 0.5) * increment) * 100 / crownEnd) / 100)
  return { crown, crownCounts, ringStart, increment, crownEnd, pause, body, neck, workedBrim, finish, cadence, outer, middle, outerAndEdges, minimumScale }
}

export function resizeBonnet(rules: NonNullable<ReturnType<typeof readBonnetRules>>, scale: number) {
  const desired = Math.round(rules.crownEnd * scale)
  const width = rules.ringStart + Math.max(1, Math.round((desired - rules.ringStart) / rules.increment)) * rules.increment
  let number = 1
  function sized(source: PatternRound, count: number, description: string, original = count): ResizedRound {
    return { ...source, label: number++ + '단', original, count, description }
  }

  const crown: ResizedRound[] = []
  const growthCount = (width - rules.ringStart) / rules.increment
  for (let increase = 0; increase <= growthCount; increase++) {
    const count = rules.ringStart + increase * rules.increment
    const baseIndex = rules.crownCounts.findIndex(value => value === count)
    if (increase === growthCount) {
      const pause = rules.crown.rounds[rules.pause]
      crown.push(sized(pause, count - rules.increment, sizedDescription(pause, count - rules.increment), total(pause)))
    }
    const source = rules.crown.rounds[baseIndex] ?? rules.crown.rounds.at(-1)!
    const plain = increase - 1
    const description = baseIndex >= 0 ? source.description : '(한길 ' + plain + ', 늘림) × ' + rules.increment + ' (' + count + '코)'
    crown.push(sized(source, count, description))
  }

  const bodyLength = Math.max(1, Math.round(rules.body.rounds.length * scale))
  const body = Array.from({ length: bodyLength }, (_, index) => {
    const source = rules.body.rounds[Math.floor(index * rules.body.rounds.length / bodyLength)]
    return sized(source, width, sizedDescription(source, width), rules.crownEnd)
  })

  const brimLength = Math.max(rules.cadence, Math.round(rules.workedBrim.length * scale))
  let count = width - rules.neck
  const brim = Array.from({ length: brimLength }, (_, index) => {
    if (index === brimLength - 1) return sized(rules.finish, count, sizedDescription(rules.finish, count), total(rules.finish))
    const source = rules.workedBrim[Math.min(index, rules.workedBrim.length - 2)]
    if (index % rules.cadence !== 0) {
      const straight = rules.workedBrim[1]
      return sized(source, count, sizedDescription(straight, count), total(source))
    }
    const plain = (count - rules.outerAndEdges) / rules.middle.repetitions - 1
    count += rules.middle.repetitions
    const outside = '(한길 ' + rules.outer.plain + ', 늘림) × 1'
    const inside = '(한길 ' + plain + ', 늘림) × ' + rules.middle.repetitions
    return sized(source, count, '첫 2코를 1코로 줄임 → ' + outside + ' → ' + inside + ' → ' + outside + ' → 마지막 2코를 1코로 줄임 (' + count + '코)', total(source))
  })
  return { steps: [crown, body, brim, null, null], width, height: body.length,
    rounded: width !== desired, adjustedCount: width !== desired ? width : undefined }
}
