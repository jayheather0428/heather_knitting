const DEFAULT_SYMBOLS = ['X', 'V', 'A', 'W', 'CH', 'SL', 'F', 'E', 'K', 'BLO']
const glossarySymbol = /(?:^|[\n·;,])\s*([A-Za-z][A-Za-z0-9]{0,9})\s*[:=]/gu

export type PatternRepeat = { start: number; end: number; count: number }

export function findPatternRepeats(descriptions: string[], glossary: string | null): PatternRepeat[][] {
  const customSymbols = [...(glossary ?? '').matchAll(glossarySymbol)].map(([, symbol]) => symbol.toUpperCase())
  const symbols = '(?:' + [...new Set([...DEFAULT_SYMBOLS, ...customSymbols])].join('|') + ')'
  const groupItem = String.raw`(?:[1-9]\d*[^\S\r\n]*)?${symbols}`
  const group = String.raw`[^\S\r\n]*${groupItem}(?:[^\S\r\n]*[,，][^\S\r\n]*${groupItem})*[^\S\r\n]*`
  const prefix = String.raw`(?<![\p{L}\p{N}.~+\-−–])(?<!\d,)([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)[^\S\r\n]*`
  const repeats = new RegExp(String.raw`${prefix}(?:${symbols}|\(${group}\)|\[${group}\])(?![A-Za-z0-9_])`, 'giu')

  return descriptions.map((description) => [...description.matchAll(repeats)].flatMap(({ 1: digits, index = 0 }) => {
    const count = Number(digits.replaceAll(',', ''))
    return count <= 10000 ? [{ start: index, end: index + digits.length, count }] : []
  }))
}

export function adjustPatternRepeat(count: number, scale: number, knownRepeats: Set<number>) {
  // Round the smallest stated repeat in a doubling sequence before scaling its multiples.
  let unit = count
  while (unit >= 2 && unit % 2 === 0 && knownRepeats.has(unit / 2)) unit /= 2
  return Math.max(1, Math.round(unit * scale)) * (count / unit)
}
