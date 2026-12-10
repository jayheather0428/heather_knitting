type SourceStep = { title: string; description: string }
type SourceMaterial = { name: string; details: string }

const materialHeading = /^(?:준비물|사용 재료|재료 및 도구|재료)(?=\s|[:：]|$)\s*[:：]?\s*(.*)$/u
const glossaryHeading = /^(?:뜨개\s*)?(?:기호(?:\s*[·・/]\s*용어)?|약어|용어)(?=\s|[:：]|$)\s*[:：]?\s*(.*)$/u
const stepsHeading = /^(?:단계별\s*설명|뜨개\s*순서|뜨는\s*방법|설명)\s*[:：]?$/u
const explicitTitle = /^(?:도안\s*제목|제목)\s*[:：]\s*(.+)$/u
const groupHeading = /^(?:\[[^\]]+\]|[#]{1,4}\s+\S.*|[\p{Extended_Pictographic}➀-➉①-⑳]\s*\S.*|(?:밑단|몸통|마무리|조립)(?:\s*[:：]\s*.*)?)$/u
const roundHeading = /^(?:(?:제\s*)?\d+(?:\s*[~～–-]\s*\d+)?\s*단(?:계)?|\d+[.)])(?=\s|[:：]|$)/u
const listItem = /^(?:[-•※>]\s*|\d+[.)]\s+|(?:시작|마무리)\s)/u
const gauge = /(?:실측\s*)?게이지\s*[:：]?\s*10\s*cm\s*(?:당|에|기준\s*)\s*(\d+(?:\.\d+)?)\s*코/iu
const gaugeLimits = { min: 1, max: 200 }
const hookLimits = { min: 0.5, max: 30 }
const wrappedWords = new Set(['반대편', '늘리기', '줄이기', '짧은뜨기', '한길긴뜨기', '빼뜨기', '기둥사슬', '오므려', '표기', '돗바늘'])

function sourceLine(line: string) {
  return line.trim().replace(/^[•-]\s+/u, '').replace(/\*\*([^*]+)\*\*/gu, '$1')
}

function sourceTitle(filename: string) {
  return filename.normalize('NFC')
    .replace(/(?:\.pdf)+$/iu, '')
    .replace(/^(?:\d+[-_])?TalkFile[-_\s]*/iu, '')
    .replace(/[-_\s]*\d{6,8}[-_]\d{6}$/u, '')
    .replace(/[-_]+/gu, ' ')
    .trim()
}

function hookSizes(lines: string[]) {
  const values = new Set<number>()
  for (const line of lines) {
    if (!/(?:코바늘|모사용|레이스용|바늘\s*굵기)/u.test(line)) continue
    for (const match of line.matchAll(/(\d+(?:\.\d+)?)\s*(?:mm\s*)?(?:[~～–-]\s*(\d+(?:\.\d+)?)\s*)?mm\b/giu)) {
      for (const raw of match.slice(1, 3)) {
        const value = Number(raw)
        if (value >= hookLimits.min && value <= hookLimits.max) values.add(value)
      }
    }
  }
  return [...values].sort((left, right) => left - right)
}

function appendLine(lines: string[], line: string) {
  if (!lines.length || roundHeading.test(line) || listItem.test(line)) {
    lines.push(line)
  } else {
    const previous = lines[lines.length - 1]
    const lastWord = previous.match(/[가-힣]+$/u)?.[0] ?? ''
    const firstWord = line.match(/^[가-힣]+/u)?.[0] ?? ''
    lines[lines.length - 1] += (wrappedWords.has(lastWord + firstWord) && lastWord && firstWord ? '' : ' ') + line
  }
}

function splitRounds(step: SourceStep) {
  const rounds: { label: string; description: string; color: null }[] = []
  const general: string[] = []
  for (const line of step.description.split('\n')) {
    const match = line.match(/^(?:[-•]\s*)?(\d{1,3})(?:\s*[~～–-]\s*(\d{1,3}))?\s*단(?:\s*[:：]\s*|\s+)(.+)$/u)
    const first = Number(match?.[1])
    const last = Number(match?.[2] ?? match?.[1])
    if (!match || first < 1 || last < first || rounds.length + last - first + 1 > 100) {
      general.push(line)
      continue
    }
    for (let number = first; number <= last; number++) {
      rounds.push({ label: number + '단', description: match[3].trim(), color: null })
    }
  }
  return { ...step, description: general.join('\n').trim(), rounds }
}

export function draftFromPdfText(pages: string[], filename: string) {
  const rawLines = pages.flatMap((page) => page.split(/\r?\n/u)).map((line) => line.trim()).filter(Boolean)
  const lines = rawLines.map(sourceLine)
  const warnings: string[] = []
  const hookCandidates = hookSizes(lines)
  const gaugeValue = Number(lines.map((line) => line.match(gauge)?.[1]).find(Boolean))
  const steps: SourceStep[] = []
  const materials: SourceMaterial[] = []
  const terms: string[] = []
  const hasGroups = lines.some((line) => groupHeading.test(line))
  let title = lines.map((line) => line.match(explicitTitle)?.[1]).find(Boolean) ?? ''
  let section: 'steps' | 'materials' | 'glossary' = 'steps'
  let stepTitle = '도안 설명'
  let description: string[] = []

  function finishStep() {
    const value = description.join('\n').trim()
    if (value) {
      if (value.length > 2000) warnings.push('일부 단계 설명은 2,000자 입력 한도로 잘렸어요.')
      steps.push({ title: stepTitle.slice(0, 120), description: value.slice(0, 2000) })
    }
    description = []
  }

  function addMaterial(value: string) {
    const [name, ...details] = value.split(/\s*[:：]\s*/u)
    if (name && !materials.some((item) => item.name === name)) {
      materials.push({ name: name.slice(0, 120), details: details.join(' ').slice(0, 200) })
    }
  }

  for (const [index, line] of lines.entries()) {
    if (explicitTitle.test(line)) continue
    if (stepsHeading.test(line)) {
      finishStep()
      section = 'steps'
      stepTitle = '도안 설명'
      continue
    }

    const material = line.match(materialHeading)
    const glossary = line.match(glossaryHeading)
    if (material || glossary) {
      finishStep()
      stepTitle = '도안 설명'
      section = material ? 'materials' : 'glossary'
      const value = (material ?? glossary)?.[1].trim()
      if (value) {
        if (material) value.split(/\s*[·・;]\s*/u).forEach(addMaterial)
        else terms.push(value)
      }
      continue
    }

    if (groupHeading.test(line) || (!hasGroups && roundHeading.test(line)) || /^\d+\s*단계\s*[:：]/u.test(line)) {
      finishStep()
      section = 'steps'
      if (roundHeading.test(line)) {
        stepTitle = line.match(roundHeading)?.[0] ?? '도안 설명'
        description.push(line)
      } else {
        stepTitle = line.replace(/^#+\s*|\[|\]/gu, '').trim() || '도안 설명'
      }
      continue
    }

    if (section === 'materials') {
      if (!roundHeading.test(line)) {
        addMaterial(line)
        continue
      }
      section = 'steps'
    } else if (section === 'glossary') {
      if (!roundHeading.test(line)) {
        terms.push(line)
        continue
      }
      section = 'steps'
    }

    if (index === 0 && !title && /도안$/u.test(line)) {
      title = line
      continue
    }
    if (/^[A-Za-z]{1,8}\s*=/u.test(line)) {
      terms.push(line)
      continue
    }
    if (!roundHeading.test(line) && !listItem.test(rawLines[index]) &&
        !/(?:넣기|꿰매|감기|뜨기|색 변경)/u.test(line) &&
        /(?:면사|면실|아크릴사|뜨개실)(?:\s|$|[·・])/u.test(line)) {
      addMaterial(line.split(/\s*[·・]\s*/u)[0])
    }
    if (!gauge.test(line)) appendLine(description, roundHeading.test(line) ? line : rawLines[index])
  }
  finishStep()

  const stitchGlossary = terms.join('\n')
  if (steps.length > 30) warnings.push('단계는 처음 30개만 가져왔어요.')
  if (materials.length > 30) warnings.push('준비물은 처음 30개만 가져왔어요.')
  if (stitchGlossary.length > 4000) warnings.push('기호·용어는 4,000자 입력 한도로 잘렸어요.')

  return {
    title: (title || sourceTitle(filename)).slice(0, 120),
    hookSizeMm: hookCandidates.length === 1 && Number(hookCandidates[0].toFixed(2)) === hookCandidates[0] ? hookCandidates[0] : null,
    hookCandidates,
    gauge: gaugeValue >= gaugeLimits.min && gaugeValue <= gaugeLimits.max && Number(gaugeValue.toFixed(2)) === gaugeValue ? gaugeValue : null,
    materials: materials.slice(0, 30),
    stitchGlossary: stitchGlossary.slice(0, 4000),
    steps: steps.slice(0, 30).map(splitRounds),
    warnings: [...new Set(warnings)],
  }
}
