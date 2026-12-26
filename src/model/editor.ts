import { createEmptyDoc, DEFAULT_STYLE, type StyleDefaults } from './factory'
import {
  applyX,
  boxCenter,
  boxContains,
  childrenOf,
  computeArrow,
  descendantsOf,
  distToSegment,
  invertX,
  isShape,
  localBox,
  outlinePolygon,
  pageBox,
  pageXform,
  parentXform,
  pointInPolygon,
  arrowPathPoints,
  textSize,
  type Box,
} from './geometry'
import type { AnyShape, ArrowBinding, ArrowShape, Camera, GeoKind, RecordMap, Vec } from './types'
import { keyAfter, sequentialKeys } from './util'

export type Tool = 'select' | 'hand' | 'draw' | 'highlight' | 'line' | 'text' | 'arrow' | 'frame' | 'geo'

export interface EditorState {
  records: RecordMap
  pageId: string
  selected: string[]
  camera: Camera
  tool: Tool
  geoKind: GeoKind
  editingId: string | null
  hoverId: string | null
  style: StyleDefaults & { opacity: number }
  grid: boolean
  brush: Box | null
}

const MAX_HISTORY = 200

export class Editor {
  state: EditorState
  private past: RecordMap[] = []
  private future: RecordMap[] = []
  private gestureStart: RecordMap | null = null
  private listeners = new Set<() => void>()

  constructor() {
    const d = createEmptyDoc()
    this.state = {
      records: d.records,
      pageId: d.pageId,
      selected: [],
      camera: { x: 0, y: 0, z: 1 },
      tool: 'select',
      geoKind: 'rectangle',
      editingId: null,
      hoverId: null,
      style: { ...DEFAULT_STYLE, opacity: 1 },
      grid: true,
      brush: null,
    }
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getState = () => this.state
  private emit() {
    for (const l of this.listeners) l()
  }

  set(partial: Partial<EditorState>) {
    this.state = { ...this.state, ...partial }
    this.emit()
  }

  // ---- Belge değişiklikleri
  /** fn, kayıt haritasının kopyası üzerinde çalışır. history=false ise geri alma kaydı oluşmaz (sürükleme sırasında). */
  change(fn: (draft: RecordMap) => void, opts: { history?: boolean } = {}) {
    const prev = this.state.records
    const draft = { ...prev }
    fn(draft)
    cleanupBindings(draft)
    syncIconLabels(draft)
    syncArrows(draft)
    if (opts.history !== false && !this.gestureStart) this.pushHistory(prev)
    const selected = this.state.selected.filter((id) => draft[id])
    this.state = { ...this.state, records: draft, selected }
    this.emit()
  }

  private pushHistory(prev: RecordMap) {
    this.past.push(prev)
    if (this.past.length > MAX_HISTORY) this.past.shift()
    this.future = []
  }

  beginGesture() {
    this.gestureStart = this.state.records
  }
  endGesture() {
    const start = this.gestureStart
    this.gestureStart = null
    if (start && start !== this.state.records) this.pushHistory(start)
  }
  cancelGesture() {
    const start = this.gestureStart
    this.gestureStart = null
    if (start) this.set({ records: start })
  }

  undo() {
    const prev = this.past.pop()
    if (!prev) return
    this.future.push(this.state.records)
    this.set({ records: prev, selected: this.state.selected.filter((id) => prev[id]), editingId: null })
  }
  redo() {
    const next = this.future.pop()
    if (!next) return
    this.past.push(this.state.records)
    this.set({ records: next, selected: this.state.selected.filter((id) => next[id]), editingId: null })
  }
  canUndo = () => this.past.length > 0
  canRedo = () => this.future.length > 0

  loadDocument(records: RecordMap, pageId: string) {
    const draft = { ...records }
    syncIconLabels(draft)
    syncArrows(draft)
    this.past = []
    this.future = []
    this.set({ records: draft, pageId, selected: [], editingId: null })
  }

  // ---- Sorgular
  shape(id: string | null | undefined): AnyShape | undefined {
    const r = id ? this.state.records[id] : undefined
    return isShape(r) ? r : undefined
  }
  /** Sayfadaki şekiller, çizim sırasına göre (alttan üste), iç içe olanlar dahil */
  renderOrder(): AnyShape[] {
    const out: AnyShape[] = []
    const walk = (pid: string) => {
      for (const c of childrenOf(this.state.records, pid)) {
        out.push(c)
        walk(c.id)
      }
    }
    walk(this.state.pageId)
    return out
  }
  selectedShapes(): AnyShape[] {
    return this.state.selected.map((id) => this.shape(id)).filter((s): s is AnyShape => !!s)
  }
  selectionBox(): Box | null {
    const boxes = this.selectedShapes().map((s) => pageBox(this.state.records, s))
    if (!boxes.length) return null
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity
    for (const b of boxes) {
      x0 = Math.min(x0, b.x)
      y0 = Math.min(y0, b.y)
      x1 = Math.max(x1, b.x + b.w)
      y1 = Math.max(y1, b.y + b.h)
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
  }

  /** Noktadaki en üstteki şekil. Gruplar içindeki şekillerde grubu döndürür. */
  hitTest(p: Vec, opts: { filter?: (s: AnyShape) => boolean; margin?: number } = {}): AnyShape | undefined {
    const recs = this.state.records
    const margin = (opts.margin ?? 6) / this.state.camera.z
    const order = this.renderOrder()
    for (let i = order.length - 1; i >= 0; i--) {
      const s = order[i]
      if (opts.filter && !opts.filter(s)) continue
      if (s.type === 'group') continue
      if (hitShape(recs, s, p, margin)) {
        // en üstteki grup ataya çık
        let top: AnyShape = s
        let parent = recs[top.parentId]
        while (isShape(parent) && parent.type === 'group') {
          top = parent
          parent = recs[top.parentId]
        }
        return top
      }
    }
    return undefined
  }

  /** Bir kutunun içindeki (sayfa düzeyi veya bölge içi) şekiller */
  shapesInBox(b: Box): AnyShape[] {
    const recs = this.state.records
    return this.renderOrder().filter((s) => {
      const parent = recs[s.parentId]
      if (isShape(parent) && parent.type === 'group') return false
      const sb = pageBox(recs, s)
      return sb.x >= b.x && sb.y >= b.y && sb.x + sb.w <= b.x + b.w && sb.y + sb.h <= b.y + b.h
    })
  }

  nextIndex(parentId: string): string {
    const kids = childrenOf(this.state.records, parentId)
    return keyAfter(kids[kids.length - 1]?.index)
  }

  // ---- Seçim ve araç
  select(ids: string[]) {
    this.set({ selected: ids, editingId: null })
  }
  setTool(tool: Tool, geoKind?: GeoKind) {
    this.set({ tool, geoKind: geoKind ?? this.state.geoKind, editingId: null, selected: tool === 'select' ? this.state.selected : [] })
  }

  // ---- Kamera
  screenToPage(p: Vec): Vec {
    const { x, y, z } = this.state.camera
    return { x: p.x / z - x, y: p.y / z - y }
  }
  pageToScreen(p: Vec): Vec {
    const { x, y, z } = this.state.camera
    return { x: (p.x + x) * z, y: (p.y + y) * z }
  }
  zoomAt(screen: Vec, z: number) {
    const nz = Math.min(8, Math.max(0.1, z))
    const before = this.screenToPage(screen)
    const cam = { x: screen.x / nz - before.x, y: screen.y / nz - before.y, z: nz }
    this.set({ camera: cam })
  }
  pan(dx: number, dy: number) {
    const c = this.state.camera
    this.set({ camera: { ...c, x: c.x + dx / c.z, y: c.y + dy / c.z } })
  }
  zoomToFit(viewport: { w: number; h: number }) {
    const boxes = this.renderOrder()
      .filter((s) => !isShape(this.state.records[s.parentId]))
      .map((s) => pageBox(this.state.records, s))
    if (!boxes.length) return this.set({ camera: { x: 0, y: 0, z: 1 } })
    const x0 = Math.min(...boxes.map((b) => b.x))
    const y0 = Math.min(...boxes.map((b) => b.y))
    const x1 = Math.max(...boxes.map((b) => b.x + b.w))
    const y1 = Math.max(...boxes.map((b) => b.y + b.h))
    const pad = 64
    const z = Math.min(2, Math.max(0.1, Math.min((viewport.w - pad * 2) / (x1 - x0 || 1), (viewport.h - pad * 2) / (y1 - y0 || 1))))
    this.set({ camera: { z, x: (viewport.w / z - (x1 - x0)) / 2 - x0, y: (viewport.h / z - (y1 - y0)) / 2 - y0 } })
  }

  // ---- Düzenleme işlemleri
  deleteShapes(ids: string[]) {
    if (!ids.length) return
    this.change((d) => {
      for (const id of ids) {
        for (const c of descendantsOf(d, id)) delete d[c.id]
        delete d[id]
      }
    })
    this.set({ selected: [] })
  }

  updateShapes(ids: string[], fn: (s: AnyShape) => AnyShape | void, opts: { history?: boolean } = {}) {
    this.change((d) => {
      for (const id of ids) {
        const s = d[id]
        if (!isShape(s)) continue
        const copy = { ...s, props: { ...s.props }, meta: { ...s.meta } }
        const res = fn(copy)
        d[id] = res ?? copy
      }
    }, opts)
  }

  /** Stilin uygulanacağı şekiller: gruplar yerine içindeki şekiller (ikon resmi hariç) */
  styleTargets(ids: string[] = this.state.selected): AnyShape[] {
    const out: AnyShape[] = []
    for (const id of ids) {
      const s = this.shape(id)
      if (!s) continue
      if (s.type === 'group') out.push(...descendantsOf(this.state.records, s.id).filter((c) => c.type !== 'group' && c.type !== 'image'))
      else out.push(s)
    }
    return out
  }

  /** Seçili şekillere stil uygular ve sonraki şekiller için varsayılanı değiştirir */
  applyStyle(key: string, value: unknown) {
    if (key === 'opacity') this.set({ style: { ...this.state.style, opacity: value as number } })
    else {
      const map: Record<string, keyof StyleDefaults> = { kind: 'arrowKind', arrowheadStart: 'arrowheadStart', arrowheadEnd: 'arrowheadEnd' }
      const sk = (map[key] ?? key) as keyof StyleDefaults
      if (sk in this.state.style) this.set({ style: { ...this.state.style, [sk]: value } })
    }
    const ids = key === 'opacity' ? this.state.selected : this.styleTargets().map((s) => s.id)
    if (!ids.length) return
    this.updateShapes(ids, (s) => {
      if (key === 'opacity') s.opacity = value as number
      else if (key in s.props) s.props[key] = value
      if (key === 'color' && s.type === 'geo') s.props.labelColor = value
      if (key === 'color' && s.type === 'arrow') s.props.labelColor = value
    })
  }

  translate(ids: string[], dx: number, dy: number, opts: { history?: boolean } = {}) {
    const recs = this.state.records
    // üst öğesi de taşınan şekilleri tekrar taşıma
    const set = new Set(ids)
    const roots = ids.filter((id) => {
      let p = recs[(recs[id] as AnyShape)?.parentId]
      while (isShape(p)) {
        if (set.has(p.id)) return false
        p = recs[p.parentId]
      }
      return true
    })
    this.change((d) => {
      for (const id of roots) {
        const s = d[id]
        if (!isShape(s) || s.isLocked) continue
        const pt = parentXform(d, s)
        const cur = applyX(pt, { x: s.x, y: s.y })
        const local = invertX(pt, { x: cur.x + dx, y: cur.y + dy })
        d[id] = { ...s, x: local.x, y: local.y }
      }
    }, opts)
  }

  /** Taşıma bitince şekilleri bölgeye (frame) yerleştirir ya da bölgeden çıkarır */
  reparentToFrames(ids: string[]) {
    this.change(
      (d) => {
        const frames = Object.values(d).filter((r) => isShape(r) && r.type === 'frame' && !ids.includes(r.id)) as AnyShape[]
        for (const id of ids) {
          const s = d[id]
          if (!isShape(s) || s.type === 'frame') continue
          const parent = d[s.parentId]
          if (isShape(parent) && parent.type === 'group') continue
          const c = boxCenter(pageBox(d, s))
          let target: AnyShape | undefined
          for (const f of frames.sort((a, b) => (a.index < b.index ? -1 : 1))) {
            if (f.rotation) continue
            if (boxContains(pageBox(d, f), c)) target = f
          }
          const newParent = target ? target.id : this.state.pageId
          if (newParent === s.parentId) continue
          const pagePos = applyX(parentXform(d, s), { x: s.x, y: s.y })
          const np = target ? pageXform(d, target) : { x: 0, y: 0, r: 0 }
          const local = invertX(np, pagePos)
          const kids = Object.values(d).filter((r) => isShape(r) && r.parentId === newParent) as AnyShape[]
          kids.sort((a, b) => (a.index < b.index ? -1 : 1))
          d[id] = { ...s, parentId: newParent, x: local.x, y: local.y, rotation: (s.rotation || 0) - (target ? np.r : 0) + (isShape(parent) ? pageXform(d, parent).r : 0), index: keyAfter(kids[kids.length - 1]?.index) }
        }
      },
      { history: false },
    )
  }

  reorder(ids: string[], dir: 'front' | 'back' | 'forward' | 'backward') {
    this.change((d) => {
      const parents = new Set(ids.map((id) => (d[id] as AnyShape)?.parentId).filter(Boolean))
      for (const pid of parents) {
        const kids = childrenOf(d, pid)
        const sel = kids.filter((k) => ids.includes(k.id))
        let order = kids.map((k) => k.id)
        if (dir === 'front') order = [...order.filter((id) => !ids.includes(id)), ...sel.map((s) => s.id)]
        else if (dir === 'back') order = [...sel.map((s) => s.id), ...order.filter((id) => !ids.includes(id))]
        else if (dir === 'forward') {
          for (let i = order.length - 2; i >= 0; i--) if (ids.includes(order[i]) && !ids.includes(order[i + 1])) [order[i], order[i + 1]] = [order[i + 1], order[i]]
        } else {
          for (let i = 1; i < order.length; i++) if (ids.includes(order[i]) && !ids.includes(order[i - 1])) [order[i], order[i - 1]] = [order[i - 1], order[i]]
        }
        const keys = sequentialKeys(order.length)
        order.forEach((id, i) => (d[id] = { ...(d[id] as AnyShape), index: keys[i] }))
      }
    })
  }

  /** Seçili şekilleri (aynı üst öğedekileri) bir grupta toplar */
  group(ids: string[]) {
    const shapes = ids.map((id) => this.shape(id)).filter((s): s is AnyShape => !!s)
    if (shapes.length < 2) return
    const parentId = shapes[0].parentId
    const members = shapes.filter((s) => s.parentId === parentId)
    if (members.length < 2) return
    const recs = this.state.records
    const pt = parentXform(recs, members[0])
    const boxes = members.map((s) => pageBox(recs, s))
    const tl = invertX(pt, { x: Math.min(...boxes.map((b) => b.x)), y: Math.min(...boxes.map((b) => b.y)) })
    const gid = `shape:${crypto.randomUUID().replace(/-/g, '').slice(0, 21)}`
    const sorted = [...members].sort((a, b) => (a.index < b.index ? -1 : 1))
    const keys = sequentialKeys(sorted.length)
    this.change((d) => {
      d[gid] = { id: gid, typeName: 'shape', type: 'group', x: tl.x, y: tl.y, rotation: 0, index: sorted[sorted.length - 1].index, parentId, isLocked: false, opacity: 1, meta: {}, props: {} } as AnyShape
      sorted.forEach((s, i) => (d[s.id] = { ...s, parentId: gid, x: s.x - tl.x, y: s.y - tl.y, index: keys[i] }))
      // bir ikon ve bir metin gruplanırsa metin ikonun alt yazısı olur
      const img = sorted.find((s) => s.type === 'image')
      const txt = sorted.find((s) => s.type === 'text')
      if (sorted.length === 2 && img && txt) d[txt.id] = { ...(d[txt.id] as AnyShape), meta: { ...txt.meta, iconLabel: true }, props: { ...txt.props, textAlign: 'middle' } }
    })
    this.select([gid])
  }

  /** Grupları çözer; içindeki şekiller grubun yerine geçer */
  ungroup(ids: string[]) {
    const groups = ids.map((id) => this.shape(id)).filter((s): s is AnyShape => !!s && s.type === 'group')
    if (!groups.length) return
    const freed: string[] = []
    this.change((d) => {
      for (const g of groups) {
        const kids = childrenOf(d, g.id)
        const gx = { x: g.x, y: g.y, r: g.rotation || 0 }
        const siblings = childrenOf(d, g.parentId)
        const order: string[] = []
        for (const sib of siblings) {
          if (sib.id === g.id) for (const k of kids) order.push(k.id)
          else order.push(sib.id)
        }
        for (const k of kids) {
          const p = applyX(gx, { x: k.x, y: k.y })
          const meta = { ...k.meta }
          delete meta.iconLabel
          d[k.id] = { ...k, parentId: g.parentId, x: p.x, y: p.y, rotation: (k.rotation || 0) + gx.r, opacity: (k.opacity ?? 1) * (g.opacity ?? 1), meta }
          freed.push(k.id)
        }
        delete d[g.id]
        const keys = sequentialKeys(order.length)
        order.forEach((id, i) => (d[id] = { ...(d[id] as AnyShape), index: keys[i] }))
      }
    })
    this.select(freed)
  }

  /** Şekilleri (alt öğeleri ve aralarındaki bağlarla) kopyalanabilir biçimde döndürür */
  copyRecords(ids: string[]): { shapes: AnyShape[]; bindings: ArrowBinding[]; assets: RecordMap } {
    const recs = this.state.records
    const all = new Map<string, AnyShape>()
    for (const id of ids) {
      const s = this.shape(id)
      if (!s) continue
      all.set(s.id, s)
      for (const c of descendantsOf(recs, id)) all.set(c.id, c)
    }
    const bindings = Object.values(recs).filter(
      (r) => r.typeName === 'binding' && all.has((r as ArrowBinding).fromId) && all.has((r as ArrowBinding).toId),
    ) as ArrowBinding[]
    const assets: RecordMap = {}
    for (const s of all.values()) if (s.props?.assetId && recs[s.props.assetId]) assets[s.props.assetId] = recs[s.props.assetId]
    return { shapes: [...all.values()], bindings, assets }
  }

  pasteRecords(data: { shapes: AnyShape[]; bindings: ArrowBinding[]; assets: RecordMap }, offset: Vec) {
    const idMap = new Map<string, string>()
    const rid = (prefix: string) => `${prefix}:${crypto.randomUUID().replace(/-/g, '').slice(0, 21)}`
    for (const s of data.shapes) idMap.set(s.id, rid('shape'))
    const pageId = this.state.pageId
    const newIds: string[] = []
    this.change((d) => {
      for (const a of Object.values(data.assets)) if (!d[a.id]) d[a.id] = a
      let idx = this.nextIndex(pageId)
      for (const s of data.shapes) {
        const isRoot = !idMap.has(s.parentId)
        const ns: AnyShape = { ...s, id: idMap.get(s.id)!, parentId: isRoot ? pageId : idMap.get(s.parentId)! }
        if (isRoot) {
          const p = applyX(parentXform(this.state.records, s), { x: s.x, y: s.y })
          ns.x = p.x + offset.x
          ns.y = p.y + offset.y
          ns.index = idx
          idx = keyAfter(idx)
          newIds.push(ns.id)
        }
        d[ns.id] = ns
      }
      for (const b of data.bindings) {
        const nb = { ...b, id: rid('binding'), fromId: idMap.get(b.fromId)!, toId: idMap.get(b.toId)! }
        d[nb.id] = nb
      }
    })
    this.select(newIds)
  }
}

function hitShape(recs: RecordMap, s: AnyShape, p: Vec, margin: number): boolean {
  if (s.type === 'arrow') {
    const g = computeArrow(recs, s as ArrowShape)
    const pts = arrowPathPoints(g, s.props.kind, s.props.bend)
    for (let i = 1; i < pts.length; i++) if (distToSegment(p, pts[i - 1], pts[i]) <= margin + 4) return true
    return false
  }
  if (s.type === 'line' || s.type === 'draw' || s.type === 'highlight') {
    const t = pageXform(recs, s)
    const b = localBox(recs, s)
    const pb = pageBox(recs, s)
    if (!boxContains(pb, p, margin + 10)) return false
    void b
    const pts = (s.type === 'line' ? linePts(s) : drawPts(s)).map((q) => applyX(t, q))
    if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y) <= margin + 6
    for (let i = 1; i < pts.length; i++) if (distToSegment(p, pts[i - 1], pts[i]) <= margin + 6) return true
    return false
  }
  if (s.type === 'frame') {
    // bölge: yalnızca kenarından ve başlığından seçilir
    const b = pageBox(recs, s)
    const inside = boxContains(b, p, margin)
    if (!inside) {
      return p.x >= b.x && p.x <= b.x + Math.max(b.w, 60) && p.y >= b.y - 26 && p.y <= b.y
    }
    return p.x - b.x <= margin || b.x + b.w - p.x <= margin || p.y - b.y <= margin || b.y + b.h - p.y <= margin
  }
  const poly = outlinePolygon(recs, s)
  if (pointInPolygon(p, poly)) return true
  for (let i = 0; i < poly.length; i++) if (distToSegment(p, poly[i], poly[(i + 1) % poly.length]) <= margin) return true
  return false
}

import { shapePoints } from './geometry'
const linePts = (s: AnyShape) => shapePoints(s)
const drawPts = (s: AnyShape) => shapePoints(s)

/** İkon gruplarındaki alt yazıyı ikonun altında ortalı tutar */
export function syncIconLabels(d: RecordMap) {
  for (const r of Object.values(d)) {
    if (!isShape(r) || r.type !== 'text' || !r.meta?.iconLabel) continue
    const img = Object.values(d).find((x) => isShape(x) && x.parentId === r.parentId && x.type === 'image') as AnyShape | undefined
    if (!img) continue
    const t = textSize(r)
    const x = img.x + img.props.w / 2 - t.w / 2
    const y = img.y + img.props.h + 4
    if (Math.abs(r.x - x) > 0.01 || Math.abs(r.y - y) > 0.01 || r.rotation) d[r.id] = { ...r, x, y, rotation: 0 }
  }
}

/** Hedefi ya da oku silinmiş bağları kaldırır */
export function cleanupBindings(d: RecordMap) {
  for (const r of Object.values(d)) {
    if (r.typeName !== 'binding') continue
    const b = r as ArrowBinding
    if (!isShape(d[b.fromId]) || !isShape(d[b.toId])) delete d[b.id]
  }
}

/** Bağlı okların x/y ve start/end alanlarını hedeflerine göre günceller */
export function syncArrows(d: RecordMap) {
  const bound = new Set<string>()
  for (const r of Object.values(d)) if (r.typeName === 'binding' && (r as ArrowBinding).type === 'arrow') bound.add((r as ArrowBinding).fromId)
  for (const id of bound) {
    const a = d[id]
    if (!isShape(a) || a.type !== 'arrow') continue
    const g = computeArrow(d, a as ArrowShape)
    const pt = parentXform(d, a)
    const ls = invertX(pt, g.start)
    const le = invertX(pt, g.end)
    const axis = g.axis
    const same =
      Math.abs(a.x - ls.x) < 1e-6 &&
      Math.abs(a.y - ls.y) < 1e-6 &&
      a.props.start.x === 0 &&
      a.props.start.y === 0 &&
      Math.abs(a.props.end.x - (le.x - ls.x)) < 1e-6 &&
      Math.abs(a.props.end.y - (le.y - ls.y)) < 1e-6 &&
      a.meta?.elbowAxis === axis
    if (same) continue
    const meta = { ...a.meta }
    if (axis) meta.elbowAxis = axis
    else delete meta.elbowAxis
    d[id] = { ...a, x: ls.x, y: ls.y, rotation: 0, meta, props: { ...a.props, start: { x: 0, y: 0 }, end: { x: le.x - ls.x, y: le.y - ls.y } } }
  }
}
