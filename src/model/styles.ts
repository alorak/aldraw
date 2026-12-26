import type { ColorName, FontStyle, SizeStyle } from './types'

export const COLORS: Record<ColorName, string> = {
  black: '#1f2328',
  grey: '#8d96a0',
  'light-violet': '#d98cf0',
  violet: '#9c40c4',
  blue: '#3b63e0',
  'light-blue': '#3d9ae8',
  yellow: '#f0ad3c',
  orange: '#e3691d',
  green: '#11896a',
  'light-green': '#47ad5d',
  'light-red': '#f27979',
  red: '#d92f2f',
  white: '#ffffff',
}
export const COLOR_NAMES = Object.keys(COLORS) as ColorName[]
export const COLOR_LABELS: Record<ColorName, string> = {
  black: 'Siyah',
  grey: 'Gri',
  'light-violet': 'Açık mor',
  violet: 'Mor',
  blue: 'Mavi',
  'light-blue': 'Açık mavi',
  yellow: 'Sarı',
  orange: 'Turuncu',
  green: 'Yeşil',
  'light-green': 'Açık yeşil',
  'light-red': 'Açık kırmızı',
  red: 'Kırmızı',
  white: 'Beyaz',
}

function mix(hex: string, white: number): string {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  const m = (c: number) => Math.round(c + (255 - c) * white)
  return `#${((1 << 24) | (m(r) << 16) | (m(g) << 8) | m(b)).toString(16).slice(1)}`
}
export const colorHex = (c: ColorName | string) => COLORS[c as ColorName] ?? COLORS.black
export const tintHex = (c: ColorName | string, amount = 0.82) => mix(colorHex(c), amount)

export const STROKE_WIDTH: Record<SizeStyle, number> = { s: 2, m: 3, l: 5, xl: 8 }
export const TEXT_FONT_SIZE: Record<SizeStyle, number> = { s: 18, m: 24, l: 36, xl: 44 }
export const LABEL_FONT_SIZE: Record<SizeStyle, number> = { s: 16, m: 20, l: 26, xl: 32 }
export const ARROW_LABEL_FONT_SIZE: Record<SizeStyle, number> = { s: 14, m: 18, l: 22, xl: 28 }
export const LINE_HEIGHT = 1.3

export const FONT_FAMILY: Record<FontStyle, string> = {
  draw: "'Comic Sans MS', 'Segoe Print', 'Chalkboard SE', cursive, sans-serif",
  sans: "Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  mono: "'JetBrains Mono', Menlo, Consolas, monospace",
}
export const FONT_LABELS: Record<FontStyle, string> = { draw: 'El yazısı', sans: 'Düz', serif: 'Serif', mono: 'Mono' }
