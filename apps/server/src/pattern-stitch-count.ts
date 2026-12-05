const integer = String.raw`([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)`
const statedTotal = new RegExp(String.raw`(?:총|합계|전체|최종)\s*[:=]?\s*${integer}\s*코(?!씩|마다)`, 'gu')
const endingTotal = new RegExp(String.raw`(?:=\s*${integer}(?:\s*코)?|\(\s*${integer}(?:\s*코)?\s*\)|\[\s*${integer}(?:\s*코)?\s*\])\s*[.。!]?\s*$`, 'u')
const describedCount = new RegExp(String.raw`(?<![\d.,~+\-])${integer}\s*코(?:를?\s*잡|로\s*(?:시작|마무리|완성)|가?\s*됩니다)`, 'gu')
const ringCount = new RegExp(String.raw`(?:매직\s*(?:링|서클)|원형\s*링)에?[^\d\n]*${integer}\s*코\s*[.。!]?\s*$`, 'u')
const countOnly = new RegExp(String.raw`^\s*${integer}\s*코\s*[.。!]?\s*$`, 'u')

export function extractStepStitchCount(description: string): number | null {
  // Read stated counts without summing instructions or repeat groups.
  for (const line of description.normalize('NFKC').split(/\r?\n/u).reverse()) {
    const matched = [...line.matchAll(statedTotal)].at(-1) ?? line.match(endingTotal) ??
      [...line.matchAll(describedCount)].at(-1) ?? line.match(ringCount) ?? line.match(countOnly)
    const digits = matched?.slice(1).find(Boolean)
    if (digits) {
      const amount = Number(digits.replaceAll(',', ''))
      if (amount <= 10000) return amount
    }
  }
  return null
}
