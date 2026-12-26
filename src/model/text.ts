import { FONT_FAMILY, LINE_HEIGHT } from './styles'
import type { FontStyle } from './types'

let ctx: CanvasRenderingContext2D | null | undefined
function measureCtx(): CanvasRenderingContext2D | null {
  if (ctx !== undefined) return ctx
  ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
  return ctx
}

export function measureLine(text: string, fontSize: number, font: FontStyle): number {
  const c = measureCtx()
  if (!c) return text.length * fontSize * 0.55
  c.font = `${fontSize}px ${FONT_FAMILY[font] ?? FONT_FAMILY.sans}`
  return c.measureText(text).width
}

// Metni verilen genişliğe göre satırlara böler (genişlik yoksa sadece \n ile).
export function wrapText(text: string, fontSize: number, font: FontStyle, maxWidth?: number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    if (!maxWidth || measureLine(para, fontSize, font) <= maxWidth) {
      out.push(para)
      continue
    }
    let line = ''
    for (const word of para.split(/(\s+)/)) {
      const cand = line + word
      if (line && measureLine(cand.trimEnd(), fontSize, font) > maxWidth) {
        out.push(line.trimEnd())
        line = word.trimStart()
        // tek kelime bile sığmıyorsa harf harf böl
        while (line && measureLine(line, fontSize, font) > maxWidth) {
          let i = line.length - 1
          while (i > 1 && measureLine(line.slice(0, i), fontSize, font) > maxWidth) i--
          out.push(line.slice(0, i))
          line = line.slice(i)
        }
      } else line = cand
    }
    out.push(line.trimEnd())
  }
  return out
}

export function measureText(text: string, fontSize: number, font: FontStyle, maxWidth?: number) {
  const lines = wrapText(text, fontSize, font, maxWidth)
  const w = Math.max(1, ...lines.map((l) => measureLine(l, fontSize, font)))
  return { lines, w, h: lines.length * fontSize * LINE_HEIGHT }
}
