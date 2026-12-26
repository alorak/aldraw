import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { createArrow, createBinding, createDraw, createFrame, createGeo, createLine, createText } from '../model/factory'
import { applyX, boxContains, childrenOf, invertX, pageBox, pageXform, parentXform, arrowBindings, bendMid, dist, type Box } from '../model/geometry'
import type { PVec } from '../model/b64points'
import { STROKE_WIDTH, colorHex } from '../model/styles'
import type { AnyShape, ArrowShape, RecordMap, Vec } from '../model/types'
import { sequentialKeys } from '../model/util'
import { useEditor, useEditorState } from '../model/useEditor'
import { PageShapes, PatternDefs, smoothPath } from './shapes'
import { TextEditor } from './TextEditor'

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const RESIZABLE = new Set(['geo', 'image', 'frame', 'text', 'group'])

type Drag =
  | { kind: 'none' }
  | { kind: 'pan'; last: Vec }
  | { kind: 'pending'; start: Vec; shapeId: string; shift: boolean; wasSelected: boolean }
  | { kind: 'translate'; start: Vec; ids: string[]; box: Box; applied: Vec }
  | { kind: 'brush'; start: Vec; base: string[] }
  | { kind: 'resize'; handle: Handle; start: Vec; box: Box; shapes: { id: string; box: Box; props: Record<string, number>; origin: Vec; kids: { id: string; x: number; y: number; w?: number; h?: number }[] }[] }
  | { kind: 'create-geo'; start: Vec; id: string | null; frame: boolean }
  | { kind: 'create-arrow'; start: Vec; id: string | null; startTarget?: string }
  | { kind: 'create-line'; start: Vec; id: string | null }
  | { kind: 'draw'; points: PVec[] }
  | { kind: 'arrow-end'; id: string; terminal: 'start' | 'end' }
  | { kind: 'arrow-bend'; id: string }
  | { kind: 'pinch'; startDist: number; startZ: number; lastMid: Vec }

// Bölgeler (frame) en alta eklenir
function putShape(dr: RecordMap, s: AnyShape, atBack: boolean) {
  dr[s.id] = s
  if (!atBack) return
  const kids = childrenOf(dr, s.parentId).filter((k) => k.id !== s.id)
  const order = [s, ...kids]
  const keys = sequentialKeys(order.length)
  order.forEach((k, i) => (dr[k.id] = { ...k, index: keys[i] }))
}

function handlePos(b: Box, h: Handle): Vec {
  const x = h.includes('w') ? b.x : h.includes('e') ? b.x + b.w : b.x + b.w / 2
  const y = h.includes('n') ? b.y : h.includes('s') ? b.y + b.h : b.y + b.h / 2
  return { x, y }
}
const CURSORS: Record<Handle, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' }

export function Canvas({ onDropData }: { onDropData: (e: React.DragEvent, page: Vec) => void }) {
  const editor = useEditor()
  const state = useEditorState()
  const ref = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag>({ kind: 'none' })
  const space = useRef(false)
  // dokunmatik: aktif parmaklar ve çift dokunma algılama
  const pointers = useRef(new Map<number, Vec>())
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null)
  const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
  const [drawPreview, setDrawPreview] = useState<PVec[] | null>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const { camera, records, selected, tool } = state
  const z = camera.z

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const p = { x: e.clientX - r.left, y: e.clientY - r.top }
      if (e.ctrlKey || e.metaKey) editor.zoomAt(p, editor.state.camera.z * Math.exp(-e.deltaY * 0.01))
      else editor.pan(-e.deltaX, -e.deltaY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    const kd = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target as HTMLElement)?.closest('input,textarea')) space.current = true
    }
    const ku = (e: KeyboardEvent) => {
      if (e.code === 'Space') space.current = false
    }
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    return () => {
      ro.disconnect()
      el.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
    }
  }, [editor])

  const toPage = (e: { clientX: number; clientY: number }): Vec => {
    const r = ref.current!.getBoundingClientRect()
    return editor.screenToPage({ x: e.clientX - r.left, y: e.clientY - r.top })
  }
  const snap = (v: number) => (editor.state.grid ? Math.round(v / 10) * 10 : v)
  const bindTarget = (p: Vec, exclude?: string) => {
    const hit = editor.hitTest(p, { filter: (s) => s.type !== 'arrow' && s.id !== exclude && s.type !== 'draw' && s.type !== 'highlight' && s.type !== 'line' })
    // ikon grubunda oku ikonun kendisine bağla
    if (hit?.type === 'group') return childrenOf(editor.state.records, hit.id).find((c) => c.type === 'image') ?? hit
    return hit
  }

  function onPointerDown(e: RPointerEvent<SVGSVGElement>) {
    if (editor.state.editingId) {
      // açık metin düzenleyiciyi kaydet
      ;(document.activeElement as HTMLElement | null)?.blur()
      if (editor.state.editingId) editor.set({ editingId: null })
    }
    ref.current!.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      // iki parmak: yarım kalan işlemi iptal et, yakınlaştır/kaydır
      editor.cancelGesture()
      setDrawPreview(null)
      if (editor.state.brush) editor.set({ brush: null })
      const [a, b] = [...pointers.current.values()]
      const r = ref.current!.getBoundingClientRect()
      drag.current = { kind: 'pinch', startDist: Math.hypot(a.x - b.x, a.y - b.y) || 1, startZ: editor.state.camera.z, lastMid: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top } }
      return
    }
    if (pointers.current.size > 2) return
    const p = toPage(e)
    const st = editor.state
    if (e.button === 1 || st.tool === 'hand' || space.current) {
      drag.current = { kind: 'pan', last: { x: e.clientX, y: e.clientY } }
      return
    }
    if (e.button !== 0) return
    const target = e.target as Element
    const handle = target.getAttribute('data-handle')
    if (handle) {
      if (handle === 'arrow-start' || handle === 'arrow-end') {
        const id = st.selected[0]
        editor.beginGesture()
        drag.current = { kind: 'arrow-end', id, terminal: handle === 'arrow-start' ? 'start' : 'end' }
        return
      }
      if (handle === 'arrow-bend') {
        editor.beginGesture()
        drag.current = { kind: 'arrow-bend', id: st.selected[0] }
        return
      }
      const box = editor.selectionBox()!
      editor.beginGesture()
      drag.current = {
        kind: 'resize',
        handle: handle as Handle,
        start: p,
        box,
        shapes: editor.selectedShapes().map((s) => ({
          id: s.id,
          box: pageBox(st.records, s),
          props: { w: s.props.w, h: s.props.h },
          origin: applyX(parentXform(st.records, s), { x: s.x, y: s.y }),
          kids: s.type === 'group' ? childrenOf(st.records, s.id).map((k) => ({ id: k.id, x: k.x, y: k.y, w: k.props.w, h: k.props.h })) : [],
        })),
      }
      return
    }
    switch (st.tool) {
      case 'select': {
        const hit = editor.hitTest(p, { margin: e.pointerType === 'touch' ? 14 : 6 })
        if (hit) {
          const wasSelected = st.selected.includes(hit.id)
          if (!wasSelected) editor.select(e.shiftKey ? [...st.selected, hit.id] : [hit.id])
          drag.current = { kind: 'pending', start: p, shapeId: hit.id, shift: e.shiftKey, wasSelected }
        } else {
          // seçim kutusunun içine tıklandıysa yine taşı
          const sb = editor.selectionBox()
          if (sb && st.selected.length > 1 && boxContains(sb, p)) {
            drag.current = { kind: 'pending', start: p, shapeId: '', shift: false, wasSelected: true }
          } else {
            if (!e.shiftKey) editor.select([])
            drag.current = { kind: 'brush', start: p, base: e.shiftKey ? st.selected : [] }
          }
        }
        break
      }
      case 'geo':
      case 'frame':
        editor.beginGesture()
        drag.current = { kind: 'create-geo', start: { x: snap(p.x), y: snap(p.y) }, id: null, frame: st.tool === 'frame' }
        break
      case 'arrow': {
        const t = bindTarget(p)
        editor.beginGesture()
        drag.current = { kind: 'create-arrow', start: p, id: null, startTarget: t?.id }
        break
      }
      case 'line':
        editor.beginGesture()
        drag.current = { kind: 'create-line', start: p, id: null }
        break
      case 'draw':
      case 'highlight':
        drag.current = { kind: 'draw', points: [{ x: p.x, y: p.y, z: e.pressure || 0.5 }] }
        setDrawPreview([{ x: p.x, y: p.y, z: 0.5 }])
        break
      case 'text': {
        e.preventDefault()
        const idx = editor.nextIndex(st.pageId)
        const s = createText(st.pageId, idx, p.x, p.y - 16, '', st.style)
        s.opacity = st.style.opacity
        editor.change((d) => (d[s.id] = s))
        editor.set({ selected: [s.id], editingId: s.id, tool: 'select' })
        break
      }
    }
  }

  function onPointerMove(e: RPointerEvent<SVGSVGElement>) {
    const p = toPage(e)
    const d = drag.current
    const st = editor.state
    if (d.kind === 'none') {
      if (st.tool === 'arrow') {
        const t = bindTarget(p)
        if ((t?.id ?? null) !== st.hoverId) editor.set({ hoverId: t?.id ?? null })
      } else if (st.hoverId) editor.set({ hoverId: null })
      return
    }
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    switch (d.kind) {
      case 'pinch': {
        if (pointers.current.size < 2) return
        const [a, b] = [...pointers.current.values()]
        const r = ref.current!.getBoundingClientRect()
        const mid = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top }
        editor.zoomAt(mid, (d.startZ * Math.hypot(a.x - b.x, a.y - b.y)) / d.startDist)
        editor.pan(mid.x - d.lastMid.x, mid.y - d.lastMid.y)
        d.lastMid = mid
        return
      }
      case 'pan':
        editor.pan(e.clientX - d.last.x, e.clientY - d.last.y)
        d.last = { x: e.clientX, y: e.clientY }
        break
      case 'pending':
        if (dist(p, d.start) * z > 4) {
          const ids = editor.state.selected.filter((id) => !editor.shape(id)?.isLocked)
          if (!ids.length) {
            drag.current = { kind: 'none' }
            return
          }
          editor.beginGesture()
          drag.current = { kind: 'translate', start: d.start, ids, box: editor.selectionBox()!, applied: { x: 0, y: 0 } }
          onPointerMove(e)
        }
        break
      case 'translate': {
        let dx = p.x - d.start.x
        let dy = p.y - d.start.y
        if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0)
        if (st.grid) {
          dx = snap(d.box.x + dx) - d.box.x
          dy = snap(d.box.y + dy) - d.box.y
        }
        editor.translate(d.ids, dx - d.applied.x, dy - d.applied.y, { history: false })
        d.applied = { x: dx, y: dy }
        break
      }
      case 'brush': {
        const b = { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), w: Math.abs(p.x - d.start.x), h: Math.abs(p.y - d.start.y) }
        const inside = editor.shapesInBox(b).map((s) => s.id)
        // yalnızca en dıştaki seçilsin
        const ids = inside.filter((id) => !inside.includes((editor.shape(id) as AnyShape).parentId))
        editor.set({ brush: b, selected: [...new Set([...d.base, ...ids])] })
        break
      }
      case 'resize': {
        const { box, handle } = d
        let x0 = box.x,
          y0 = box.y,
          x1 = box.x + box.w,
          y1 = box.y + box.h
        const px = st.grid ? snap(p.x) : p.x
        const py = st.grid ? snap(p.y) : p.y
        if (handle.includes('w')) x0 = Math.min(px, x1 - 8)
        if (handle.includes('e')) x1 = Math.max(px, x0 + 8)
        if (handle.includes('n')) y0 = Math.min(py, y1 - 8)
        if (handle.includes('s')) y1 = Math.max(py, y0 + 8)
        const keepAspect = e.shiftKey !== (d.shapes.length === 1 && ['image', 'group'].includes(editor.shape(d.shapes[0].id)?.type ?? '')) || d.shapes.some((o) => o.kids.length)
        let sx = (x1 - x0) / box.w
        let sy = (y1 - y0) / box.h
        if (keepAspect && handle.length === 2) {
          const s = Math.max(sx, sy)
          sx = sy = s
          if (handle.includes('w')) x0 = x1 - box.w * s
          else x1 = x0 + box.w * s
          if (handle.includes('n')) y0 = y1 - box.h * s
          else y1 = y0 + box.h * s
        }
        const map = new Map(d.shapes.map((s) => [s.id, s]))
        const groups = d.shapes.filter((o) => o.kids.length)
        if (groups.length) {
          // gruplar: başlangıç noktası ölçeklenir, içindeki resimler büyür/küçülür, alt yazı ikonu izler
          const ax = handle.includes('w') ? box.x + box.w : box.x
          const ay = handle.includes('n') ? box.y + box.h : box.y
          const k = handle === 'n' || handle === 's' ? sy : sx
          editor.change(
            (dr) => {
              for (const o of groups) {
                const g = dr[o.id] as AnyShape
                const pt = parentXform(dr, g)
                const l = invertX(pt, { x: ax + (o.origin.x - ax) * k, y: ay + (o.origin.y - ay) * k })
                dr[o.id] = { ...g, x: l.x, y: l.y }
                for (const kid of o.kids) {
                  const c = dr[kid.id] as AnyShape
                  if (!c || c.meta?.iconLabel) continue
                  const props = typeof kid.w === 'number' ? { ...c.props, w: Math.max(1, kid.w * k), h: Math.max(1, (kid.h ?? 1) * k) } : c.props
                  dr[kid.id] = { ...c, x: kid.x * k, y: kid.y * k, props }
                }
              }
            },
            { history: false },
          )
        }
        const plain = d.shapes.filter((o) => !o.kids.length)
        if (plain.length) editor.updateShapes(
          plain.map((s) => s.id),
          (s) => {
            const o = map.get(s.id)!
            const nx = x0 + (o.box.x - box.x) * sx
            const ny = y0 + (o.box.y - box.y) * sy
            const pt = parentXform(editor.state.records, s)
            const l = invertX(pt, { x: nx, y: ny })
            s.x = l.x
            s.y = l.y
            if (s.type === 'text') {
              if (handle.includes('e') || handle.includes('w')) {
                s.props.w = Math.max(8, (o.box.w * sx) / (s.props.scale ?? 1))
                s.props.autoSize = false
              }
            } else if (typeof o.props.w === 'number') {
              const sc = s.props.scale ?? 1
              s.props.w = Math.max(1, (o.box.w * sx) / sc)
              s.props.h = Math.max(1, (o.box.h * sy) / sc - (s.props.growY ?? 0))
            }
          },
          { history: false },
        )
        break
      }
      case 'create-geo': {
        const x = Math.min(d.start.x, snap(p.x))
        const y = Math.min(d.start.y, snap(p.y))
        let w = Math.max(1, Math.abs(snap(p.x) - d.start.x))
        let h = Math.max(1, Math.abs(snap(p.y) - d.start.y))
        if (e.shiftKey) w = h = Math.max(w, h)
        if (!d.id) {
          if (dist(p, d.start) * z < 4) return
          const idx = editor.nextIndex(st.pageId)
          const s = d.frame ? createFrame(st.pageId, idx, x, y, w, h, 'Bölge') : createGeo(st.pageId, idx, x, y, w, h, st.geoKind, st.style)
          s.opacity = st.style.opacity
          d.id = s.id
          editor.change((dr) => putShape(dr, s, d.frame), { history: false })
          editor.set({ selected: [s.id] })
        } else editor.updateShapes([d.id], (s) => ({ ...s, x, y, props: { ...s.props, w, h } }), { history: false })
        break
      }
      case 'create-arrow': {
        if (!d.id) {
          if (dist(p, d.start) * z < 6) return
          const idx = editor.nextIndex(st.pageId)
          const a = createArrow(st.pageId, idx, d.start, p, st.style)
          a.opacity = st.style.opacity
          d.id = a.id
          editor.change(
            (dr) => {
              dr[a.id] = a
              if (d.startTarget) {
                const b = createBinding(a.id, d.startTarget, 'start')
                dr[b.id] = b
              }
            },
            { history: false },
          )
          editor.set({ selected: [a.id] })
        }
        moveArrowTerminal(d.id, 'end', p)
        break
      }
      case 'create-line': {
        if (!d.id) {
          if (dist(p, d.start) * z < 4) return
          const s = createLine(st.pageId, editor.nextIndex(st.pageId), d.start.x, d.start.y, { x: p.x - d.start.x, y: p.y - d.start.y }, st.style)
          s.opacity = st.style.opacity
          d.id = s.id
          editor.change((dr) => (dr[s.id] = s), { history: false })
          editor.set({ selected: [s.id] })
        } else {
          const end = { x: p.x - d.start.x, y: p.y - d.start.y }
          editor.updateShapes([d.id], (s) => {
            const pts = { ...s.props.points }
            const keys = Object.keys(pts).sort()
            const last = keys[keys.length - 1]
            pts[last] = { ...pts[last], ...end }
            s.props.points = pts
          }, { history: false })
        }
        break
      }
      case 'draw': {
        const last = d.points[d.points.length - 1]
        if (dist(last, p) * z < 1.5) return
        d.points.push({ x: p.x, y: p.y, z: e.pressure || 0.5 })
        setDrawPreview([...d.points])
        break
      }
      case 'arrow-end':
        moveArrowTerminal(d.id, d.terminal, p)
        break
      case 'arrow-bend': {
        const a = editor.shape(d.id) as ArrowShape
        const t = pageXform(editor.state.records, a)
        const s = applyX(t, a.props.start)
        const en = applyX(t, a.props.end)
        const len = dist(s, en) || 1
        const u = { x: (en.x - s.x) / len, y: (en.y - s.y) / len }
        const m = { x: (s.x + en.x) / 2, y: (s.y + en.y) / 2 }
        let bend = (p.x - m.x) * u.y - (p.y - m.y) * u.x
        if (Math.abs(bend) < 6 / z) bend = 0
        editor.updateShapes([d.id], (sh) => void (sh.props.bend = bend), { history: false })
        break
      }
    }
  }

  function moveArrowTerminal(id: string, terminal: 'start' | 'end', p: Vec) {
    const st = editor.state
    const target = bindTarget(p)
    editor.set({ hoverId: target?.id ?? null })
    editor.change(
      (dr) => {
        const a = dr[id] as ArrowShape
        const bs = arrowBindings(dr, id)
        const old = bs[terminal]
        if (old) delete dr[old.id]
        const t = pageXform(dr, a)
        const local = invertX(t, p)
        dr[id] = { ...a, props: { ...a.props, [terminal]: local } }
        if (target && target.id !== bs[terminal === 'start' ? 'end' : 'start']?.toId) {
          const tb = pageBox(dr, target)
          // kenara yakın bırakılırsa tam o noktaya bağla, değilse merkeze
          const nx = (p.x - tb.x) / (tb.w || 1)
          const ny = (p.y - tb.y) / (tb.h || 1)
          const b = createBinding(id, target.id, terminal, { x: Math.min(1, Math.max(0, nx)), y: Math.min(1, Math.max(0, ny)) }, false)
          dr[b.id] = b
        }
      },
      { history: false },
    )
    void st
  }

  function onPointerUp(e: RPointerEvent<SVGSVGElement>) {
    pointers.current.delete(e.pointerId)
    const d = drag.current
    if (d.kind === 'pinch') {
      if (pointers.current.size === 0) drag.current = { kind: 'none' }
      lastTap.current = null
      return
    }
    drag.current = { kind: 'none' }
    const st = editor.state
    // dokunmatikte çift dokunma = çift tıklama
    if (e.pointerType === 'touch' && (d.kind === 'pending' || d.kind === 'brush' || d.kind === 'none')) {
      const now = Date.now()
      const lt = lastTap.current
      if (lt && now - lt.t < 350 && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 24) {
        lastTap.current = null
        if (d.kind === 'brush') editor.set({ brush: null })
        onDoubleClick(e)
        return
      }
      lastTap.current = { t: now, x: e.clientX, y: e.clientY }
    }
    switch (d.kind) {
      case 'pending':
        if (d.shift && d.wasSelected && d.shapeId) editor.select(st.selected.filter((id) => id !== d.shapeId))
        else if (!d.shift && d.shapeId) editor.select([d.shapeId])
        break
      case 'translate':
        editor.reparentToFrames(d.ids)
        editor.endGesture()
        break
      case 'brush':
        editor.set({ brush: null })
        break
      case 'resize':
      case 'arrow-end':
      case 'arrow-bend':
        editor.endGesture()
        editor.set({ hoverId: null })
        break
      case 'create-geo': {
        if (!d.id) {
          // tıklama: varsayılan boyutta oluştur
          const idx = editor.nextIndex(st.pageId)
          const w = d.frame ? 320 : st.geoKind === 'ellipse' || st.geoKind === 'cloud' ? 140 : 120
          const h = d.frame ? 220 : 80
          const s = d.frame ? createFrame(st.pageId, idx, d.start.x - w / 2, d.start.y - h / 2, w, h, 'Bölge') : createGeo(st.pageId, idx, d.start.x - w / 2, d.start.y - h / 2, w, h, st.geoKind, st.style)
          s.opacity = st.style.opacity
          editor.change((dr) => putShape(dr, s, d.frame), { history: false })
          d.id = s.id
        }
        if (!d.frame) editor.reparentToFrames([d.id])
        editor.endGesture()
        editor.set({ tool: 'select', selected: [d.id] })
        break
      }
      case 'create-arrow':
      case 'create-line':
        editor.endGesture()
        editor.set({ hoverId: null, tool: d.id ? 'select' : st.tool, selected: d.id ? [d.id] : [] })
        break
      case 'draw': {
        setDrawPreview(null)
        const pts = d.points
        const o = pts[0]
        const local = pts.map((q) => ({ x: q.x - o.x, y: q.y - o.y, z: q.z }))
        const s = createDraw(st.pageId, editor.nextIndex(st.pageId), o.x, o.y, local, st.style, st.tool === 'highlight' ? 'highlight' : 'draw')
        s.opacity = st.style.opacity
        editor.change((dr) => (dr[s.id] = s))
        break
      }
    }
    void e
  }

  function onDoubleClick(e: { clientX: number; clientY: number }) {
    const p = toPage(e)
    const st = editor.state
    if (st.tool !== 'select') return
    const hit = editor.hitTest(p)
    if (hit?.type === 'group') {
      const kids = childrenOf(editor.state.records, hit.id)
      const label = kids.find((k) => k.meta?.iconLabel) ?? kids.find((k) => k.type === 'text')
      if (label) editor.set({ selected: [hit.id], editingId: label.id })
    } else if (hit && ['geo', 'text', 'arrow', 'note', 'frame'].includes(hit.type)) {
      editor.set({ selected: [hit.id], editingId: hit.id })
    } else if (!hit) {
      const s = createText(st.pageId, editor.nextIndex(st.pageId), p.x, p.y - 16, '', st.style)
      editor.change((d) => (d[s.id] = s))
      editor.set({ selected: [s.id], editingId: s.id })
    }
  }

  // ---- Seçim katmanı
  const sel = selected.map((id) => editor.shape(id)).filter((s): s is AnyShape => !!s)
  const selBox = editor.selectionBox()
  const single = sel.length === 1 ? sel[0] : null
  const isArrow = single?.type === 'arrow'
  const canResize = selBox && !isArrow && sel.every((s) => RESIZABLE.has(s.type) && !s.rotation && !s.isLocked) && !(single?.type === 'text' && false)
  const hs = (coarse ? 16 : 8) / z
  let arrowHandles: { start: Vec; end: Vec; mid: Vec } | null = null
  if (isArrow && single) {
    const t = pageXform(records, single)
    const s = applyX(t, single.props.start)
    const en = applyX(t, single.props.end)
    arrowHandles = { start: s, end: en, mid: single.props.kind === 'elbow' ? { x: NaN, y: NaN } : bendMid(s, en, single.props.bend || 0) }
  }
  const hover = state.hoverId ? editor.shape(state.hoverId) : undefined
  const hoverBox = hover ? pageBox(records, hover) : null

  const cursor = tool === 'hand' ? 'grab' : tool === 'select' ? 'default' : 'crosshair'
  const gridSize = 20 * z
  return (
    <div className="canvas-wrap" onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDropData(e, toPage(e))}>
      <svg
        ref={ref}
        className="canvas"
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(e) => {
          pointers.current.delete(e.pointerId)
          if (pointers.current.size === 0 && drag.current.kind === 'pinch') drag.current = { kind: 'none' }
        }}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      >
        <PatternDefs />
        {state.grid && (
          <>
            <defs>
              <pattern id="grid-dots" width={gridSize} height={gridSize} patternUnits="userSpaceOnUse" x={(camera.x * z) % gridSize} y={(camera.y * z) % gridSize}>
                <circle cx={1} cy={1} r={1} fill="#c9ced6" />
              </pattern>
            </defs>
            <rect width={size.w} height={size.h} fill="url(#grid-dots)" />
          </>
        )}
        <g transform={`scale(${z}) translate(${camera.x},${camera.y})`}>
          <PageShapes pageId={state.pageId} ctx={{ records, editingId: state.editingId }} />
          {drawPreview && (
            <path
              d={smoothPath(drawPreview)}
              fill="none"
              stroke={colorHex(state.style.color)}
              strokeOpacity={tool === 'highlight' ? 0.38 : 1}
              strokeWidth={tool === 'highlight' ? STROKE_WIDTH[state.style.size] * 5 + 6 : STROKE_WIDTH[state.style.size] + 0.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {/* seçim çerçeveleri */}
          {sel.map((s) => {
            if (s.type === 'arrow') return null
            const b = pageBox(records, s)
            return <rect key={s.id} className="sel-outline" x={b.x} y={b.y} width={b.w} height={b.h} strokeWidth={1 / z} />
          })}
          {hoverBox && <rect className="bind-hover" x={hoverBox.x} y={hoverBox.y} width={hoverBox.w} height={hoverBox.h} strokeWidth={2 / z} />}
          {selBox && sel.length > 1 && <rect className="sel-outline" x={selBox.x} y={selBox.y} width={selBox.w} height={selBox.h} strokeWidth={1 / z} strokeDasharray={`${4 / z} ${3 / z}`} />}
          {canResize &&
            selBox &&
            HANDLES.filter((h) => !(single?.type === 'text' && h.length === 1 && (h === 'n' || h === 's'))).map((h) => {
              const q = handlePos(selBox, h)
              return (
                <rect
                  key={h}
                  data-handle={h}
                  className="handle"
                  x={q.x - hs / 2}
                  y={q.y - hs / 2}
                  width={hs}
                  height={hs}
                  strokeWidth={1 / z}
                  style={{ cursor: CURSORS[h] }}
                />
              )
            })}
          {arrowHandles && (
            <>
              {!Number.isNaN(arrowHandles.mid.x) && <circle data-handle="arrow-bend" className="handle bend" cx={arrowHandles.mid.x} cy={arrowHandles.mid.y} r={hs / 2} strokeWidth={1 / z} />}
              <circle data-handle="arrow-start" className="handle" cx={arrowHandles.start.x} cy={arrowHandles.start.y} r={hs * 0.65} strokeWidth={1 / z} />
              <circle data-handle="arrow-end" className="handle" cx={arrowHandles.end.x} cy={arrowHandles.end.y} r={hs * 0.65} strokeWidth={1 / z} />
            </>
          )}
          {state.brush && <rect className="brush" x={state.brush.x} y={state.brush.y} width={state.brush.w} height={state.brush.h} strokeWidth={1 / z} />}
        </g>
      </svg>
      {state.editingId && <TextEditor key={state.editingId} id={state.editingId} />}
    </div>
  )
}

