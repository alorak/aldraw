import type { JSX } from 'react'
import { childrenOf, isShape, labelFontSize, localBox, shapePoints, textSize, bendMid, arrowPathPoints, polylinePointAt } from '../model/geometry'
import { ARROW_LABEL_FONT_SIZE, COLOR_NAMES, FONT_FAMILY, LINE_HEIGHT, STROKE_WIDTH, colorHex, tintHex } from '../model/styles'
import { measureText } from '../model/text'
import type { AnyShape, ImageAsset, RecordMap, Vec } from '../model/types'
import { richTextToPlain } from '../model/util'

const deg = (r: number) => (r * 180) / Math.PI

export function PatternDefs() {
  return (
    <defs>
      {COLOR_NAMES.map((c) => (
        <pattern key={c} id={`hatch-${c}`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" fill={tintHex(c, 0.88)} />
          <line x1="0" y1="0" x2="0" y2="8" stroke={colorHex(c)} strokeWidth="2" />
        </pattern>
      ))}
    </defs>
  )
}

function fillFor(fill: string, color: string): string {
  switch (fill) {
    case 'semi':
      return tintHex(color, 0.9)
    case 'solid':
      return tintHex(color, 0.7)
    case 'fill':
      return colorHex(color)
    case 'pattern':
    case 'lined-fill':
      return `url(#hatch-${COLOR_NAMES.includes(color as never) ? color : 'black'})`
    default:
      return 'none'
  }
}

const LIGHT = new Set(['yellow', 'light-green', 'light-blue', 'light-red', 'light-violet', 'grey', 'white'])
// tam renk dolguda etiketin okunması için
export function labelOn(fill: string, color: string, labelColor: string): string {
  if (fill === 'fill' && labelColor === color) return LIGHT.has(color) ? colorHex('black') : '#ffffff'
  return colorHex(labelColor)
}

function dashProps(dash: string, sw: number) {
  if (dash === 'dashed') return { strokeDasharray: `${sw * 2.5} ${sw * 2}` }
  if (dash === 'dotted') return { strokeDasharray: `0.1 ${sw * 2}`, strokeLinecap: 'round' as const }
  return {}
}

export function geoPath(geo: string, w: number, h: number): string {
  const p = (pts: number[][]) => 'M' + pts.map((q) => q.join(',')).join('L') + 'Z'
  switch (geo) {
    case 'ellipse':
      return `M0,${h / 2}A${w / 2},${h / 2} 0 1 0 ${w},${h / 2}A${w / 2},${h / 2} 0 1 0 0,${h / 2}Z`
    case 'oval': {
      const r = Math.min(w, h) / 2
      return `M${r},0H${w - r}A${r},${r} 0 0 1 ${w - r},${h}H${r}A${r},${r} 0 0 1 ${r},0Z`
    }
    case 'triangle':
      return p([[w / 2, 0], [w, h], [0, h]])
    case 'diamond':
      return p([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]])
    case 'pentagon':
      return p(regular(5, w, h, -Math.PI / 2))
    case 'hexagon':
      return p([[w * 0.25, 0], [w * 0.75, 0], [w, h / 2], [w * 0.75, h], [w * 0.25, h], [0, h / 2]])
    case 'octagon':
      return p(regular(8, w, h, Math.PI / 8))
    case 'star': {
      const pts: number[][] = []
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5
        const r = i % 2 ? 0.4 : 1
        pts.push([w / 2 + (Math.cos(a) * w * r) / 2, h / 2 + (Math.sin(a) * h * r) / 2 + h * 0.05])
      }
      return p(pts)
    }
    case 'rhombus':
      return p([[w * 0.25, 0], [w, 0], [w * 0.75, h], [0, h]])
    case 'rhombus-2':
      return p([[0, 0], [w * 0.75, 0], [w, h], [w * 0.25, h]])
    case 'trapezoid':
      return p([[w * 0.2, 0], [w * 0.8, 0], [w, h], [0, h]])
    case 'arrow-right':
      return p([[0, h * 0.25], [w * 0.6, h * 0.25], [w * 0.6, 0], [w, h / 2], [w * 0.6, h], [w * 0.6, h * 0.75], [0, h * 0.75]])
    case 'arrow-left':
      return p([[w, h * 0.25], [w * 0.4, h * 0.25], [w * 0.4, 0], [0, h / 2], [w * 0.4, h], [w * 0.4, h * 0.75], [w, h * 0.75]])
    case 'arrow-up':
      return p([[w * 0.25, h], [w * 0.25, h * 0.4], [0, h * 0.4], [w / 2, 0], [w, h * 0.4], [w * 0.75, h * 0.4], [w * 0.75, h]])
    case 'arrow-down':
      return p([[w * 0.25, 0], [w * 0.25, h * 0.6], [0, h * 0.6], [w / 2, h], [w, h * 0.6], [w * 0.75, h * 0.6], [w * 0.75, 0]])
    case 'heart':
      return `M${w / 2},${h * 0.28}C${w * 0.5},${h * 0.05} ${w * 0.05},${-h * 0.02} ${w * 0.02},${h * 0.32}C0,${h * 0.55} ${w * 0.3},${h * 0.75} ${w / 2},${h}C${w * 0.7},${h * 0.75} ${w},${h * 0.55} ${w * 0.98},${h * 0.32}C${w * 0.95},${-h * 0.02} ${w * 0.5},${h * 0.05} ${w / 2},${h * 0.28}Z`
    case 'cloud': {
      const n = Math.max(6, Math.min(14, Math.round((w + h) / 60)))
      const pts: Vec[] = []
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        pts.push({ x: w / 2 + Math.cos(a) * w * 0.4, y: h / 2 + Math.sin(a) * h * 0.36 })
      }
      let d = `M${pts[0].x},${pts[0].y}`
      for (let i = 0; i < n; i++) {
        const a = pts[i]
        const b = pts[(i + 1) % n]
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        const dx = mid.x - w / 2
        const dy = mid.y - h / 2
        const len = Math.hypot(dx / w, dy / h) || 1
        const k = 0.17
        const c = { x: mid.x + (dx / len) * k, y: mid.y + (dy / len) * k }
        d += `Q${c.x},${c.y} ${b.x},${b.y}`
      }
      return d + 'Z'
    }
    default:
      return `M0,0H${w}V${h}H0Z`
  }
}

function regular(n: number, w: number, h: number, start: number): number[][] {
  const pts: number[][] = []
  for (let i = 0; i < n; i++) {
    const a = start + (i * Math.PI * 2) / n
    pts.push([w / 2 + (Math.cos(a) * w) / 2, h / 2 + (Math.sin(a) * h) / 2])
  }
  return pts
}

function TextBlock(props: {
  lines: string[]
  x: number
  y: number
  w: number
  h?: number
  fontSize: number
  font: string
  color: string
  align: string
  valign?: string
}) {
  const { lines, fontSize, font } = props
  const lh = fontSize * LINE_HEIGHT
  const total = lines.length * lh
  const anchor = props.align.startsWith('start') ? 'start' : props.align.startsWith('end') ? 'end' : 'middle'
  const tx = anchor === 'start' ? props.x : anchor === 'end' ? props.x + props.w : props.x + props.w / 2
  let top = props.y
  if (props.h !== undefined) {
    if (props.valign === 'start') top = props.y
    else if (props.valign === 'end') top = props.y + props.h - total
    else top = props.y + (props.h - total) / 2
  }
  return (
    <text
      fontFamily={FONT_FAMILY[font as keyof typeof FONT_FAMILY] ?? FONT_FAMILY.sans}
      fontSize={fontSize}
      fill={props.color}
      textAnchor={anchor}
      style={{ whiteSpace: 'pre' }}
    >
      {lines.map((l, i) => (
        <tspan key={i} x={tx} y={top + i * lh + fontSize * 0.95}>
          {l || ' '}
        </tspan>
      ))}
    </text>
  )
}

function arrowheadPath(kind: string, tip: Vec, from: Vec, sw: number): JSX.Element | null {
  if (kind === 'none') return null
  const ang = Math.atan2(tip.y - from.y, tip.x - from.x)
  const L = Math.max(10, sw * 3.5)
  const rot = (dx: number, dy: number) => ({ x: tip.x + dx * Math.cos(ang) - dy * Math.sin(ang), y: tip.y + dx * Math.sin(ang) + dy * Math.cos(ang) })
  const pts = (arr: Vec[]) => arr.map((q) => `${q.x},${q.y}`).join(' ')
  switch (kind) {
    case 'arrow': {
      const a = rot(-L, -L * 0.55)
      const b = rot(-L, L * 0.55)
      return <polyline points={pts([a, tip, b])} fill="none" />
    }
    case 'triangle':
      return <polygon points={pts([tip, rot(-L, -L * 0.5), rot(-L, L * 0.5)])} fill="currentColor" />
    case 'inverted':
      return <polygon points={pts([rot(-L, 0), rot(0, -L * 0.5), rot(0, L * 0.5)])} fill="currentColor" />
    case 'diamond':
      return <polygon points={pts([tip, rot(-L * 0.6, -L * 0.4), rot(-L * 1.2, 0), rot(-L * 0.6, L * 0.4)])} fill="currentColor" />
    case 'square':
      return <polygon points={pts([rot(0, -L * 0.35), rot(-L * 0.7, -L * 0.35), rot(-L * 0.7, L * 0.35), rot(0, L * 0.35)])} fill="currentColor" />
    case 'dot':
      return <circle cx={tip.x} cy={tip.y} r={L * 0.35} fill="currentColor" />
    case 'bar':
    case 'pipe':
      return <polyline points={pts([rot(0, -L * 0.5), rot(0, L * 0.5)])} fill="none" />
    default:
      return null
  }
}

export function smoothPath(pts: Vec[]): string {
  if (!pts.length) return ''
  if (pts.length < 3) return `M${pts[0].x},${pts[0].y}` + pts.slice(1).map((p) => `L${p.x},${p.y}`).join('') + (pts.length === 1 ? `l0.01,0` : '')
  let d = `M${pts[0].x},${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const m = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 }
    d += `Q${pts[i].x},${pts[i].y} ${m.x},${m.y}`
  }
  const last = pts[pts.length - 1]
  return d + `L${last.x},${last.y}`
}

function catmull(pts: Vec[]): string {
  if (pts.length < 3) return smoothPath(pts)
  let d = `M${pts[0].x},${pts[0].y}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 2] ?? p2
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
    d += `C${c1.x},${c1.y} ${c2.x},${c2.y} ${p2.x},${p2.y}`
  }
  return d
}

export interface RenderCtx {
  records: RecordMap
  editingId?: string | null
  /** dışa aktarma sırasında true */
  forExport?: boolean
}

function ShapeBody({ shape, ctx }: { shape: AnyShape; ctx: RenderCtx }): JSX.Element | null {
  const p = shape.props ?? {}
  const sw = (STROKE_WIDTH[p.size as keyof typeof STROKE_WIDTH] ?? 2) * (p.scale ?? 1)
  const editing = ctx.editingId === shape.id
  switch (shape.type) {
    case 'geo': {
      const b = localBox(ctx.records, shape)
      const stroke = colorHex(p.color)
      const text = richTextToPlain(p.richText)
      const fs = labelFontSize(shape)
      const lines = text ? measureText(text, fs, p.font, Math.max(10, b.w - 16)).lines : []
      const flip = p.flipX || p.flipY ? `translate(${p.flipX ? b.w : 0},${p.flipY ? b.h : 0}) scale(${p.flipX ? -1 : 1},${p.flipY ? -1 : 1})` : undefined
      return (
        <g>
          <path
            d={geoPath(p.geo, b.w, b.h)}
            transform={flip}
            fill={fillFor(p.fill, p.color)}
            stroke={p.dash === 'none' ? 'none' : stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
            {...dashProps(p.dash, sw)}
          />
          {p.geo === 'x-box' && <path d={`M0,0L${b.w},${b.h}M${b.w},0L0,${b.h}`} stroke={stroke} strokeWidth={sw} />}
          {p.geo === 'check-box' && (
            <polyline points={`${b.w * 0.25},${b.h * 0.5} ${b.w * 0.45},${b.h * 0.72} ${b.w * 0.78},${b.h * 0.28}`} fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="round" />
          )}
          {!editing && lines.length > 0 && (
            <TextBlock lines={lines} x={8} y={8} w={b.w - 16} h={b.h - 16} fontSize={fs} font={p.font} color={labelOn(p.fill, p.color, p.labelColor)} align={p.align} valign={p.verticalAlign} />
          )}
        </g>
      )
    }
    case 'note': {
      const b = localBox(ctx.records, shape)
      const text = richTextToPlain(p.richText)
      const fs = labelFontSize(shape)
      const lines = text ? measureText(text, fs, p.font, b.w - 24).lines : []
      return (
        <g>
          <rect width={b.w} height={b.h} fill={tintHex(p.color, 0.55)} stroke={tintHex(p.color, 0.3)} strokeWidth={1} rx={4} />
          {!editing && <TextBlock lines={lines} x={12} y={12} w={b.w - 24} h={b.h - 24} fontSize={fs} font={p.font} color={colorHex(p.labelColor)} align={p.align} valign={p.verticalAlign} />}
        </g>
      )
    }
    case 'text': {
      if (editing) return null
      const t = textSize(shape)
      return <TextBlock lines={t.lines} x={0} y={0} w={t.w} fontSize={t.fontSize} font={p.font} color={colorHex(p.color)} align={p.textAlign} />
    }
    case 'image': {
      const asset = p.assetId ? (ctx.records[p.assetId] as ImageAsset | undefined) : undefined
      const src = asset?.props?.src || p.url
      const flip = p.flipX || p.flipY ? `translate(${p.flipX ? p.w : 0},${p.flipY ? p.h : 0}) scale(${p.flipX ? -1 : 1},${p.flipY ? -1 : 1})` : undefined
      if (!src) return <rect width={p.w} height={p.h} fill="#eef0f3" stroke="#b6bcc6" strokeDasharray="4 4" />
      return <image href={src} width={p.w} height={p.h} preserveAspectRatio="xMidYMid meet" transform={flip} />
    }
    case 'frame': {
      const col = p.color && p.color !== 'black' ? colorHex(p.color) : '#9aa3ad'
      return (
        <g>
          <rect width={p.w} height={p.h} fill={p.color && p.color !== 'black' ? tintHex(p.color, 0.94) : '#ffffff'} stroke={col} strokeWidth={1.5} rx={6} />
          {editing ? null : (
            <text x={4} y={-8} fontFamily={FONT_FAMILY.sans} fontSize={14} fill={p.color && p.color !== 'black' ? col : '#5b6470'}>
              {p.name || 'Bölge'}
            </text>
          )}
        </g>
      )
    }
    case 'arrow':
      return <ArrowBody shape={shape} ctx={ctx} sw={sw} />
    case 'line': {
      const pts = shapePoints(shape)
      return (
        <path
          d={p.spline === 'cubic' ? catmull(pts) : 'M' + pts.map((q) => `${q.x},${q.y}`).join('L')}
          fill="none"
          stroke={colorHex(p.color)}
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          {...dashProps(p.dash, sw)}
        />
      )
    }
    case 'draw':
    case 'highlight': {
      const pts = shapePoints(shape)
      const hl = shape.type === 'highlight'
      return (
        <path
          d={smoothPath(pts)}
          fill="none"
          stroke={colorHex(p.color)}
          strokeOpacity={hl ? 0.38 : 1}
          strokeWidth={hl ? sw * 5 + 6 : sw + 0.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          {...(hl ? {} : dashProps(p.dash, sw))}
        />
      )
    }
    case 'group':
      return null
    default: {
      const b = localBox(ctx.records, shape)
      return (
        <g>
          <rect width={b.w} height={b.h} fill="#f6f7f9" stroke="#b6bcc6" strokeDasharray="6 4" />
          <text x={8} y={20} fontSize={12} fontFamily={FONT_FAMILY.sans} fill="#6b7280">
            {shape.type} (desteklenmiyor)
          </text>
        </g>
      )
    }
  }
}

function ArrowBody({ shape, ctx, sw }: { shape: AnyShape; ctx: RenderCtx; sw: number }) {
  const p = shape.props
  const s: Vec = p.start
  const e: Vec = p.end
  const axis = shape.meta?.elbowAxis as 'x' | 'y' | undefined
  const pts = arrowPathPoints({ start: s, end: e, axis }, p.kind, p.bend)
  let d: string
  let fromStart: Vec
  let fromEnd: Vec
  if (p.kind === 'elbow') {
    d = 'M' + pts.map((q) => `${q.x},${q.y}`).join('L')
    fromStart = pts[1]
    fromEnd = pts[pts.length - 2]
  } else if (p.bend) {
    const m = bendMid(s, e, p.bend)
    const c = { x: 2 * m.x - (s.x + e.x) / 2, y: 2 * m.y - (s.y + e.y) / 2 }
    d = `M${s.x},${s.y}Q${c.x},${c.y} ${e.x},${e.y}`
    fromStart = c
    fromEnd = c
  } else {
    d = `M${s.x},${s.y}L${e.x},${e.y}`
    fromStart = e
    fromEnd = s
  }
  const color = colorHex(p.color)
  const text = richTextToPlain(p.richText)
  const fs = (ARROW_LABEL_FONT_SIZE[p.size as keyof typeof ARROW_LABEL_FONT_SIZE] ?? 18) * (p.scale ?? 1)
  const editing = ctx.editingId === shape.id
  let label: JSX.Element | null = null
  if (text && !editing) {
    const m = measureText(text, fs, p.font)
    const at = polylinePointAt(pts, p.labelPosition ?? 0.5)
    const pad = 4
    label = (
      <g>
        <rect x={at.x - m.w / 2 - pad} y={at.y - m.h / 2 - pad} width={m.w + pad * 2} height={m.h + pad * 2} fill="#ffffff" rx={4} />
        <TextBlock lines={m.lines} x={at.x - m.w / 2} y={at.y - m.h / 2} w={m.w} fontSize={fs} font={p.font} color={colorHex(p.labelColor)} align="middle" />
      </g>
    )
  }
  return (
    <g color={color} stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} fill="none" {...dashProps(p.dash, sw)} stroke={p.dash === 'none' ? 'none' : color} />
      {arrowheadPath(p.arrowheadEnd, e, fromEnd, sw)}
      {arrowheadPath(p.arrowheadStart, s, fromStart, sw)}
      <g stroke="none">{label}</g>
    </g>
  )
}

export function ShapeTree({ shape, ctx }: { shape: AnyShape; ctx: RenderCtx }): JSX.Element {
  const kids = childrenOf(ctx.records, shape.id)
  const transform = `translate(${shape.x},${shape.y})${shape.rotation ? ` rotate(${deg(shape.rotation)})` : ''}`
  const clip = shape.type === 'frame' ? `clip-${shape.id.replace(/[^a-zA-Z0-9_-]/g, '_')}` : undefined
  return (
    <g transform={transform} opacity={shape.opacity ?? 1} data-shape-id={shape.id}>
      <ShapeBody shape={shape} ctx={ctx} />
      {kids.length > 0 &&
        (clip ? (
          <>
            <clipPath id={clip}>
              <rect width={shape.props.w} height={shape.props.h} />
            </clipPath>
            <g clipPath={`url(#${clip})`}>
              {kids.map((k) => (
                <ShapeTree key={k.id} shape={k} ctx={ctx} />
              ))}
            </g>
          </>
        ) : (
          kids.map((k) => <ShapeTree key={k.id} shape={k} ctx={ctx} />)
        ))}
    </g>
  )
}

export function PageShapes({ pageId, ctx }: { pageId: string; ctx: RenderCtx }) {
  return (
    <>
      {childrenOf(ctx.records, pageId)
        .filter((s) => isShape(s))
        .map((s) => (
          <ShapeTree key={s.id} shape={s} ctx={ctx} />
        ))}
    </>
  )
}
