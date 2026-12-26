import type { RichText } from './types'

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'
export function uid(size = 21): string {
  const bytes = crypto.getRandomValues(new Uint8Array(size))
  let s = ''
  for (const b of bytes) s += ID_CHARS[b & 63]
  return s
}
export const newShapeId = () => `shape:${uid()}`
export const newBindingId = () => `binding:${uid()}`
export const newAssetId = () => `asset:${uid()}`
export const newPageId = () => `page:${uid()}`

// Sıra anahtarları (fractional index biçimi). Sadece tam sayı anahtarları üretiyoruz:
// 'a' + 1 hane, 'b' + 2 hane ... (taban 62). Dize karşılaştırmasıyla sıralanır.
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

function integerPart(key: string): string | null {
  const head = key[0]
  if (!head || head < 'a' || head > 'z') return null
  const len = head.charCodeAt(0) - 96
  if (key.length < len + 1) return null
  return key.slice(0, len + 1)
}

export function keyAfter(key: string | null | undefined): string {
  if (!key) return 'a1'
  const int = integerPart(key)
  if (!int) return 'a1'
  const head = int[0]
  const digits = int.slice(1).split('')
  let i = digits.length - 1
  while (i >= 0) {
    const d = DIGITS.indexOf(digits[i])
    if (d < 61) {
      digits[i] = DIGITS[d + 1]
      return head + digits.join('')
    }
    digits[i] = '0'
    i--
  }
  if (head === 'z') throw new Error('Sıra anahtarı taştı')
  const next = String.fromCharCode(head.charCodeAt(0) + 1)
  return next + '1' + '0'.repeat(digits.length)
}

export function sequentialKeys(n: number): string[] {
  const out: string[] = []
  let k: string | null = null
  for (let i = 0; i < n; i++) {
    k = keyAfter(k)
    out.push(k)
  }
  return out
}

// Zengin metin (TipTap belge yapısı) <-> düz metin
export function toRichText(text: string): RichText {
  return {
    type: 'doc',
    content: text.split('\n').map((line) => (line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' })),
  }
}

function nodeText(node: any): string {
  if (!node || typeof node !== 'object') return ''
  if (node.type === 'text') return String(node.text ?? '')
  if (node.type === 'hardBreak') return '\n'
  if (Array.isArray(node.content)) return node.content.map(nodeText).join('')
  return ''
}

export function richTextToPlain(rt: RichText | undefined | null): string {
  if (!rt || !Array.isArray(rt.content)) return ''
  return rt.content.map(nodeText).join('\n')
}

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
