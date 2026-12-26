import { LABEL_FONT_SIZE, LINE_HEIGHT, STROKE_WIDTH, TEXT_FONT_SIZE } from './styles'
import { measureText } from './text'
import { decodePath } from './b64points'
import type { AnyShape, ArrowBinding, ArrowShape, RecordMap, Vec } from './types'
import { richTextToPlain } from './util'

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export const isShape = (r: unknown): r is AnyShape => !!r && (r as AnyShape).typeName === 'shape'

export function boxUnion(boxes: Box[]): Box | null {
  if (!boxes.length) return null
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const b of boxes) {
    x0 = Math.min(x0, b.x)
    y0 = Math.min(y0, b.y)
    x1 = Math.max(x1, b.x + b.w)
    y1 = Math.max(y1, b.y + b.h)
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

export const boxContains = (b: Box, p: Vec, pad = 0) => p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad
export const boxIntersects = (a: Box, b: Box) => a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y
export const boxCenter = (b: Box): Vec => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })

// ---- Dönüşümler (parent zinciri: page > frame/group > şekil)
export interface Xform {
  x: number
  y: number
  r: number
}
const IDENT: Xform = { x: 0, y: 0, r: 0 }

export function applyX(t: Xform, p: Vec): Vec {
  const c = Math.cos(t.r)
  const s = Math.sin(t.r)
  return { x: t.x + p.x * c - p.y * s, y: t.y + p.x * s + p.y * c }
}
export function invertX(t: Xform, p: Vec): Vec {
  const c = Math.cos(-t.r)
  const s = Math.sin(-t.r)
  const dx = p.x - t.x
  const dy = p.y - t.y
  return { x: dx * c - dy * s, y: dx * s + dy * c }
}
function compose(parent: Xform, x: number, y: number, r: number): Xform {
  const o = applyX(parent, { x, y })
  return { x: o.x, y: o.y, r: parent.r + r }
}

export function pageXform(records: RecordMap, shape: AnyShape | undefined): Xform {
  if (!shape) return IDENT
  const parent = records[shape.parentId]
  const pt = isShape(parent) ? pageXform(records, parent) : IDENT
  return compose(pt, shape.x, shape.y, shape.rotation || 0)
}
export function parentXform(records: RecordMap, shape: AnyShape): Xform {
  const parent = records[shape.parentId]
  return isShape(parent) ? pageXform(records, parent) : IDENT
}

// ---- Boyutlar (şeklin kendi yerel koordinatında)
export function textSize(shape: AnyShape) {
  const p = shape.props
  const fs = (TEXT_FONT_SIZE[p.size as keyof typeof TEXT_FONT_SIZE] ?? 24) * (p.scale ?? 1)
  const text = richTextToPlain(p.richText) || ' '
  const m = measureText(text, fs, p.font, p.autoSize ? undefined : p.w * (p.scale ?? 1))
  return { w: p.autoSize ? m.w + 4 : p.w * (p.scale ?? 1), h: Math.max(fs * LINE_HEIGHT, m.h), lines: m.lines, fontSize: fs }
}

export function localBox(records: RecordMap, shape: AnyShape): Box {
  const p = shape.props ?? {}
  switch (shape.type) {
    case 'geo':
      return { x: 0, y: 0, w: p.w * (p.scale ?? 1), h: (p.h + (p.growY ?? 0)) * (p.scale ?? 1) }
    case 'note': {
      const s = 200 * (p.scale ?? 1)
      return { x: 0, y: 0, w: s, h: s + (p.growY ?? 0) * (p.scale ?? 1) }
    }
    case 'text': {
      const t = textSize(shape)
      return { x: 0, y: 0, w: t.w, h: t.h }
    }
    case 'arrow': {
      const s = p.start as Vec
      const e = p.end as Vec
      return { x: Math.min(s.x, e.x), y: Math.min(s.y, e.y), w: Math.abs(e.x - s.x), h: Math.abs(e.y - s.y) }
    }
    case 'line':
    case 'draw':
    case 'highlight': {
      const pts = shapePoints(shape)
      if (!pts.length) return { x: 0, y: 0, w: 1, h: 1 }
      const xs = pts.map((q) => q.x)
      const ys = pts.map((q) => q.y)
      const x = Math.min(...xs)
      const y = Math.min(...ys)
      return { x, y, w: Math.max(1, Math.max(...xs) - x), h: Math.max(1, Math.max(...ys) - y) }
    }
    case 'group': {
      const kids = childrenOf(records, shape.id).map((c) => {
        const b = localBox(records, c)
        const corners = boxCorners(b).map((q) => applyX({ x: c.x, y: c.y, r: c.rotation || 0 }, q))
        return pointsBox(corners)
      })
      return boxUnion(kids) ?? { x: 0, y: 0, w: 1, h: 1 }
    }
    default:
      if (typeof p.w === 'number' && typeof p.h === 'number') return { x: 0, y: 0, w: p.w, h: p.h }
      return { x: 0, y: 0, w: 40, h: 40 }
  }
}

export function shapePoints(shape: AnyShape): Vec[] {
  const p = shape.props ?? {}
  if (shape.type === 'line' && p.points && typeof p.points === 'object') {
    return Object.values(p.points as Record<string, { x: number; y: number; index: string }>)
      .sort((a, b) => (a.index < b.index ? -1 : 1))
      .map((q) => ({ x: q.x, y: q.y }))
  }
  if ((shape.type === 'draw' || shape.type === 'highlight') && Array.isArray(p.segments)) {
    const out: Vec[] = []
    const sx = p.scaleX ?? 1
    const sy = p.scaleY ?? 1
    for (const seg of p.segments as any[]) {
      const pts = typeof seg.path === 'string' ? decodePath(seg.path, seg.dim) : Array.isArray(seg.points) ? seg.points : []
      for (const q of pts) if (typeof q?.x === 'number') out.push({ x: q.x * sx, y: q.y * sy })
    }
    return out
  }
  return []
}

export const boxCorners = (b: Box): Vec[] => [
  { x: b.x, y: b.y },
  { x: b.x + b.w, y: b.y },
  { x: b.x + b.w, y: b.y + b.h },
  { x: b.x, y: b.y + b.h },
]
export function pointsBox(pts: Vec[]): Box {
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

export function pageBox(records: RecordMap, shape: AnyShape): Box {
  const t = pageXform(records, shape)
  return pointsBox(boxCorners(localBox(records, shape)).map((p) => applyX(t, p)))
}

export function childrenOf(records: RecordMap, parentId: string): AnyShape[] {
  const out: AnyShape[] = []
  for (const r of Object.values(records)) if (isShape(r) && r.parentId === parentId) out.push(r)
  return out.sort((a, b) => (a.index < b.index ? -1 : a.index > b.index ? 1 : 0))
}

export function descendantsOf(records: RecordMap, id: string): AnyShape[] {
  const out: AnyShape[] = []
  const walk = (pid: string) => {
    for (const c of childrenOf(records, pid)) {
      out.push(c)
      walk(c.id)
    }
  }
  walk(id)
  return out
}

// ---- Şekil sınırı (ok kırpma ve isabet testi için, sayfa koordinatında çokgen)
export function outlinePolygon(records: RecordMap, shape: AnyShape): Vec[] {
  const b = localBox(records, shape)
  const t = pageXform(records, shape)
  let pts: Vec[]
  const geo = shape.type === 'geo' ? shape.props.geo : 'rectangle'
  const { x, y, w, h } = b
  if (geo === 'ellipse' || geo === 'oval' || geo === 'cloud') {
    pts = []
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2
      pts.push({ x: x + w / 2 + (Math.cos(a) * w) / 2, y: y + h / 2 + (Math.sin(a) * h) / 2 })
    }
  } else if (geo === 'diamond') {
    pts = [
      { x: x + w / 2, y },
      { x: x + w, y: y + h / 2 },
      { x: x + w / 2, y: y + h },
      { x, y: y + h / 2 },
    ]
  } else if (geo === 'triangle') {
    pts = [{ x: x + w / 2, y }, { x: x + w, y: y + h }, { x, y: y + h }]
  } else if (geo === 'hexagon') {
    pts = [
      { x: x + w * 0.25, y },
      { x: x + w * 0.75, y },
      { x: x + w, y: y + h / 2 },
      { x: x + w * 0.75, y: y + h },
      { x: x + w * 0.25, y: y + h },
      { x, y: y + h / 2 },
    ]
  } else pts = boxCorners(b)
  return pts.map((p) => applyX(t, p))
}

function segIntersect(a: Vec, b: Vec, c: Vec, d: Vec): number | null {
  // a->b ile c->d kesişimi; a->b üzerindeki t değeri
  const r = { x: b.x - a.x, y: b.y - a.y }
  const s = { x: d.x - c.x, y: d.y - c.y }
  const den = r.x * s.y - r.y * s.x
  if (Math.abs(den) < 1e-9) return null
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null
}

export function pointInPolygon(p: Vec, poly: Vec[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

// from -> to doğrusunun çokgene ilk giriş noktası
function clipToPolygon(from: Vec, to: Vec, poly: Vec[]): Vec | null {
  let best: number | null = null
  for (let i = 0; i < poly.length; i++) {
    const t = segIntersect(from, to, poly[i], poly[(i + 1) % poly.length])
    if (t !== null && (best === null || t < best)) best = t
  }
  if (best === null) return null
  return { x: from.x + (to.x - from.x) * best, y: from.y + (to.y - from.y) * best }
}

export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y)
export function distToSegment(p: Vec, a: Vec, b: Vec): number {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
  if (l2 === 0) return dist(p, a)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2))
  return dist(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
}

// ---- Oklar
export function arrowBindings(records: RecordMap, arrowId: string): { start?: ArrowBinding; end?: ArrowBinding } {
  const out: { start?: ArrowBinding; end?: ArrowBinding } = {}
  for (const r of Object.values(records)) {
    if (r.typeName === 'binding' && (r as ArrowBinding).type === 'arrow' && (r as ArrowBinding).fromId === arrowId) {
      const b = r as ArrowBinding
      out[b.props.terminal] = b
    }
  }
  return out
}

// Bükümlü okun orta noktası (sayfa koordinatı)
export function bendMid(s: Vec, e: Vec, bend: number): Vec {
  const m = { x: (s.x + e.x) / 2, y: (s.y + e.y) / 2 }
  const len = dist(s, e) || 1
  const u = { x: (e.x - s.x) / len, y: (e.y - s.y) / len }
  return { x: m.x + u.y * bend, y: m.y - u.x * bend }
}

export interface ArrowGeom {
  start: Vec // sayfa
  end: Vec
  axis?: 'x' | 'y'
}

// Bağlı okların uç noktalarını hedef şekillere göre hesaplar.
export function computeArrow(records: RecordMap, arrow: ArrowShape): ArrowGeom {
  const t = pageXform(records, arrow)
  const raw = { start: applyX(t, arrow.props.start), end: applyX(t, arrow.props.end) }
  const bs = arrowBindings(records, arrow.id)
  const target = (b?: ArrowBinding) => (b && isShape(records[b.toId]) ? (records[b.toId] as AnyShape) : undefined)
  const ts = target(bs.start)
  const te = target(bs.end)
  if (!ts && !te) return raw
  const anchorPt = (b: ArrowBinding, s: AnyShape) => {
    const box = pageBox(records, s)
    const a = b.props.isPrecise ? b.props.normalizedAnchor : { x: 0.5, y: 0.5 }
    return { x: box.x + a.x * box.w, y: box.y + a.y * box.h }
  }
  let start = ts && bs.start ? anchorPt(bs.start, ts) : raw.start
  let end = te && bs.end ? anchorPt(bs.end, te) : raw.end
  const gap = STROKE_WIDTH[arrow.props.size] ?? 2

  if (arrow.props.kind === 'elbow') {
    const sBox = ts ? pageBox(records, ts) : { x: start.x, y: start.y, w: 0, h: 0 }
    const eBox = te ? pageBox(records, te) : { x: end.x, y: end.y, w: 0, h: 0 }
    const sc = boxCenter(sBox)
    const ec = boxCenter(eBox)
    const axis: 'x' | 'y' = Math.abs(ec.x - sc.x) >= Math.abs(ec.y - sc.y) ? 'x' : 'y'
    if (axis === 'x') {
      const dir = ec.x >= sc.x ? 1 : -1
      if (ts) start = { x: dir > 0 ? sBox.x + sBox.w + gap : sBox.x - gap, y: sc.y }
      if (te) end = { x: dir > 0 ? eBox.x - gap : eBox.x + eBox.w + gap, y: ec.y }
    } else {
      const dir = ec.y >= sc.y ? 1 : -1
      if (ts) start = { x: sc.x, y: dir > 0 ? sBox.y + sBox.h + gap : sBox.y - gap }
      if (te) end = { x: ec.x, y: dir > 0 ? eBox.y - gap : eBox.y + eBox.h + gap }
    }
    return { start, end, axis }
  }

  const bend = arrow.props.bend || 0
  const towardEnd = bend ? bendMid(start, end, bend) : end
  const towardStart = bend ? bendMid(start, end, bend) : start
  const clip = (from: Vec, to: Vec, s: AnyShape, exact: boolean) => {
    if (exact) return to
    const poly = outlinePolygon(records, s)
    if (pointInPolygon(from, poly)) return to
    const hit = clipToPolygon(from, to, poly)
    if (!hit) return to
    const d = dist(from, hit) || 1
    return { x: hit.x - ((hit.x - from.x) / d) * gap, y: hit.y - ((hit.y - from.y) / d) * gap }
  }
  const s2 = ts && bs.start ? clip(towardEnd, start, ts, bs.start.props.isExact) : start
  const e2 = te && bs.end ? clip(towardStart, end, te, bs.end.props.isExact) : end
  return { start: s2, end: e2 }
}

// Okun çizim yolu noktaları (sayfa koordinatı) - isabet testi ve etiket konumu için
export function arrowPathPoints(g: ArrowGeom, kind: 'arc' | 'elbow', bend: number): Vec[] {
  const { start: s, end: e } = g
  if (kind === 'elbow') {
    if ((g.axis ?? (Math.abs(e.x - s.x) >= Math.abs(e.y - s.y) ? 'x' : 'y')) === 'x') {
      const mx = (s.x + e.x) / 2
      return [s, { x: mx, y: s.y }, { x: mx, y: e.y }, e]
    }
    const my = (s.y + e.y) / 2
    return [s, { x: s.x, y: my }, { x: e.x, y: my }, e]
  }
  if (!bend) return [s, e]
  const m = bendMid(s, e, bend)
  const c = { x: 2 * m.x - (s.x + e.x) / 2, y: 2 * m.y - (s.y + e.y) / 2 }
  const pts: Vec[] = []
  for (let i = 0; i <= 16; i++) {
    const tt = i / 16
    const a = (1 - tt) ** 2
    const b = 2 * (1 - tt) * tt
    const cc = tt * tt
    pts.push({ x: a * s.x + b * c.x + cc * e.x, y: a * s.y + b * c.y + cc * e.y })
  }
  return pts
}

export function polylinePointAt(pts: Vec[], f: number): Vec {
  const lens: number[] = []
  let total = 0
  for (let i = 1; i < pts.length; i++) {
    const l = dist(pts[i - 1], pts[i])
    lens.push(l)
    total += l
  }
  let target = total * f
  for (let i = 1; i < pts.length; i++) {
    if (target <= lens[i - 1] || i === pts.length - 1) {
      const k = lens[i - 1] ? Math.min(1, target / lens[i - 1]) : 0
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k }
    }
    target -= lens[i - 1]
  }
  return pts[0]
}

export function labelFontSize(shape: AnyShape) {
  return (LABEL_FONT_SIZE[shape.props.size as keyof typeof LABEL_FONT_SIZE] ?? 20) * (shape.props.scale ?? 1)
}
