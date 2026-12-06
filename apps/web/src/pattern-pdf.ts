import { getDocument, GlobalWorkerOptions, OPS } from 'pdfjs-dist'
import type { PDFPageProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { draftFromPdfText } from './pattern-pdf-draft'

GlobalWorkerOptions.workerSrc = workerUrl

const MAX_PDF_BYTES = 20_000_000
const MAX_PDF_PAGES = 40
const MAX_IMAGES = 8

async function pageText(page: PDFPageProxy) {
  const { items } = await page.getTextContent()
  const positioned = items.flatMap((item) => {
    if (!('str' in item) || !item.str.trim()) return []
    const [, , , , x, y] = item.transform
    return [{ text: item.str, x, y, width: item.width, height: item.height }]
  }).sort((left, right) => right.y - left.y || left.x - right.x)

  // In some PDFs list numbers and emojis are written in a separate stream.
  const rows: (typeof positioned)[] = []
  for (const item of positioned) {
    const row = rows.at(-1)
    if (row && row[0].y - item.y <= Math.max(2, Math.min(item.height, row[0].height) * 0.36)) row.push(item)
    else rows.push([item])
  }
  return rows.map((row) => {
    let right: number | undefined
    return row.sort((left, right) => left.x - right.x).map((item) => {
      const gap = right != null && item.x - right > Math.max(1, item.height * 0.17)
      right = item.x + item.width
      return (gap ? ' ' : '') + item.text
    }).join('').trim()
  }).join('\n')
}

async function imageBoxes(page: PDFPageProxy, viewport: ReturnType<PDFPageProxy['getViewport']>, limit: number) {
  const { fnArray, argsArray } = await page.getOperatorList()
  const viewMatrix = new DOMMatrix(viewport.transform)
  const stack: DOMMatrix[] = []
  let transform = new DOMMatrix()
  const boxes: { x: number; y: number; width: number; height: number }[] = []
  for (const [index, operator] of fnArray.entries()) {
    const args = argsArray[index]
    if (operator === OPS.save || operator === OPS.paintFormXObjectBegin) {
      stack.push(transform)
      if (operator === OPS.paintFormXObjectBegin && args[0]) transform = transform.multiply(new DOMMatrix(args[0]))
    } else if (operator === OPS.restore || operator === OPS.paintFormXObjectEnd) {
      transform = stack.pop() ?? new DOMMatrix()
    } else if (operator === OPS.transform) {
      transform = transform.multiply(new DOMMatrix(args))
    } else if (operator === OPS.paintImageXObject || operator === OPS.paintInlineImageXObject) {
      const matrix = viewMatrix.multiply(transform)
      const corners = [new DOMPoint(0, 0), new DOMPoint(1, 0), new DOMPoint(0, 1), new DOMPoint(1, 1)]
        .map((point) => matrix.transformPoint(point))
      const x = Math.max(0, Math.floor(Math.min(...corners.map((point) => point.x))))
      const y = Math.max(0, Math.floor(Math.min(...corners.map((point) => point.y))))
      const width = Math.min(Math.ceil(viewport.width), Math.ceil(Math.max(...corners.map((point) => point.x)))) - x
      const height = Math.min(Math.ceil(viewport.height), Math.ceil(Math.max(...corners.map((point) => point.y)))) - y
      // Ignore tiny decoration and full-page backgrounds from note exports.
      if (width < 80 || height < 80 || width * height < viewport.width * viewport.height * 0.015 ||
          (width >= viewport.width * 0.96 && height >= viewport.height * 0.96)) continue
      if (!boxes.some((box) => box.x === x && box.y === y && box.width === width && box.height === height)) {
        boxes.push({ x, y, width, height })
        if (boxes.length === limit) break
      }
    }
  }
  return boxes
}

async function pagePictures(page: PDFPageProxy, limit: number) {
  const view = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(2, 1600 / Math.max(view.width, view.height)) })
  const boxes = await imageBoxes(page, viewport, limit)
  if (!boxes.length) return []
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  try {
    await page.render({ canvas, viewport }).promise
    const files: File[] = []
    for (const { x, y, width, height } of boxes) {
      const cropped = document.createElement('canvas')
      cropped.width = width
      cropped.height = height
      const context = cropped.getContext('2d')
      if (!context) continue
      context.drawImage(canvas, x, y, width, height, 0, 0, width, height)
      const blob = await new Promise<Blob | null>((resolve) => cropped.toBlob(resolve, 'image/jpeg', 0.91))
      cropped.width = cropped.height = 0
      if (blob) files.push(new File([blob], 'PDF-' + page.pageNumber + '쪽-' + (files.length + 1) + '.jpg', { type: blob.type }))
    }
    return files
  } finally {
    canvas.width = canvas.height = 0
  }
}

export async function readPatternPdf(file: File, onProgress: (current: number, total: number) => void) {
  if (!file.size || file.size > MAX_PDF_BYTES) throw new Error('20 MB 이하의 PDF 파일을 선택해 주세요.')
  const data = new Uint8Array(await file.arrayBuffer())
  if (!new TextDecoder('ascii').decode(data.subarray(0, 1024)).includes('%PDF-')) {
    throw new Error('PDF 파일을 선택해 주세요.')
  }
  const task = getDocument({ data, useWasm: false, maxImageSize: 20_000_000 })
  try {
    const pdf = await task.promise
    if (pdf.numPages > MAX_PDF_PAGES) throw new Error('40쪽 이하의 PDF 파일을 선택해 주세요.')
    const pages: string[] = []
    const pictures: File[] = []
    let incompleteImages = false
    for (let number = 1; number <= pdf.numPages; number++) {
      onProgress(number, pdf.numPages)
      const page = await pdf.getPage(number)
      try {
        pages.push(await pageText(page))
        if (pictures.length <= MAX_IMAGES) {
          try {
            pictures.push(...await pagePictures(page, MAX_IMAGES + 1 - pictures.length))
          } catch {
            incompleteImages = true
          }
        }
      } finally {
        page.cleanup()
      }
    }
    if (!pages.some(Boolean) && !pictures.length) {
      throw new Error('읽을 수 있는 텍스트나 개별 이미지를 찾지 못했어요. PDF에 복사 가능한 글자가 있는지 확인해 주세요.')
    }
    const draft = draftFromPdfText(pages, file.name)
    return {
      ...draft,
      pictures: pictures.slice(0, MAX_IMAGES),
      warnings: [
        ...draft.warnings,
        ...(!pages.some(Boolean) ? ['복사 가능한 글자가 없어 이미지만 가져왔어요. 설명은 직접 입력해 주세요.'] : []),
        ...(pictures.length > MAX_IMAGES ? ['도안 이미지는 처음 8장만 가져왔어요.'] : []),
        ...(incompleteImages ? ['일부 도안 이미지는 추출할 수 없었어요.'] : []),
      ],
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new Error('비밀번호가 걸린 PDF예요. 잠금을 해제한 파일을 선택해 주세요.')
    }
    if (error instanceof Error && ['InvalidPDFException', 'UnknownErrorException'].includes(error.name)) {
      throw new Error('PDF 내용을 읽을 수 없어요. 파일을 다시 저장해서 선택해 주세요.')
    }
    throw error
  } finally {
    await task.destroy()
  }
}
