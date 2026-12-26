import { useEffect, useRef, useState } from 'react'
import { labelOn } from './shapes'
import { labelFontSize, pageBox, textSize, arrowPathPoints, polylinePointAt, pageXform, applyX } from '../model/geometry'
import { ARROW_LABEL_FONT_SIZE, FONT_FAMILY, LINE_HEIGHT, colorHex } from '../model/styles'
import type { AnyShape } from '../model/types'
import { useEditor, useEditorState } from '../model/useEditor'
import { richTextToPlain, toRichText } from '../model/util'

export function TextEditor({ id }: { id: string }) {
  const editor = useEditor()
  const state = useEditorState()
  const shape = editor.shape(id) as AnyShape | undefined
  const initial = shape ? (shape.type === 'frame' ? shape.props.name : richTextToPlain(shape.props.richText)) : ''
  const [value, setValue] = useState(initial)
  const ta = useRef<HTMLTextAreaElement>(null)
  const done = useRef(false)

  const mountedAt = useRef(Infinity)
  useEffect(() => {
    mountedAt.current = Date.now()
    const t = window.setTimeout(() => {
      ta.current?.focus()
      ta.current?.select()
    }, 0)
    return () => window.clearTimeout(t)
  }, [])

  function commit() {
    if (done.current) return
    done.current = true
    const s = editor.shape(id)
    if (!s) return
    if (s.type === 'text' && !value.trim()) {
      editor.deleteShapes([id])
    } else if (s.type === 'frame') {
      if (value !== s.props.name) editor.updateShapes([id], (sh) => void (sh.props.name = value))
    } else if (value !== initial) {
      editor.updateShapes([id], (sh) => void (sh.props.richText = toRichText(value)))
    }
    if (editor.state.editingId === id) editor.set({ editingId: null })
  }

  if (!shape) return null
  const z = state.camera.z
  const recs = state.records
  const p = shape.props
  let box = pageBox(recs, shape)
  let fontSize = 16
  let align: 'left' | 'center' | 'right' = 'center'
  let color = '#1f2328'
  const font = FONT_FAMILY[p.font as keyof typeof FONT_FAMILY] ?? FONT_FAMILY.sans
  if (shape.type === 'text') {
    const t = textSize({ ...shape, props: { ...p, richText: toRichText(value || ' ') } })
    fontSize = t.fontSize
    box = { ...box, w: Math.max(box.w, t.w + 20), h: t.h }
    align = p.textAlign === 'middle' ? 'center' : p.textAlign === 'end' ? 'right' : 'left'
    color = colorHex(p.color)
  } else if (shape.type === 'arrow') {
    fontSize = (ARROW_LABEL_FONT_SIZE[p.size as keyof typeof ARROW_LABEL_FONT_SIZE] ?? 18) * (p.scale ?? 1)
    const t = pageXform(recs, shape)
    const pts = arrowPathPoints({ start: applyX(t, p.start), end: applyX(t, p.end), axis: shape.meta?.elbowAxis as any }, p.kind, p.bend)
    const at = polylinePointAt(pts, p.labelPosition ?? 0.5)
    box = { x: at.x - 100, y: at.y - fontSize, w: 200, h: fontSize * 2 * LINE_HEIGHT }
    color = colorHex(p.labelColor)
  } else if (shape.type === 'frame') {
    fontSize = 14
    box = { x: box.x, y: box.y - 26, w: Math.max(160, box.w), h: 24 }
    align = 'left'
  } else {
    fontSize = labelFontSize(shape)
    color = shape.type === 'geo' ? labelOn(p.fill, p.color, p.labelColor) : colorHex(p.labelColor ?? 'black')
    align = p.align?.startsWith('start') ? 'left' : p.align?.startsWith('end') ? 'right' : 'center'
  }
  const tl = editor.pageToScreen({ x: box.x, y: box.y })
  const style: React.CSSProperties = {
    left: tl.x,
    top: tl.y,
    width: box.w * z,
    height: box.h * z,
    fontSize: fontSize * z,
    lineHeight: LINE_HEIGHT,
    fontFamily: font,
    textAlign: align,
    color,
    paddingTop: shape.type === 'geo' || shape.type === 'note' ? Math.max(0, (box.h * z) / 2 - ((value.split('\n').length * fontSize * LINE_HEIGHT) / 2) * z) : 0,
  }
  return (
    <textarea
      ref={ta}
      className={`text-editor ${shape.type}`}
      style={style}
      value={value}
      spellCheck={false}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => {
        // oluşturma tıklamasının hemen ardından gelen odak kaybını yok say
        if (Date.now() - mountedAt.current < 300 && editor.state.editingId === id) {
          ta.current?.focus()
          return
        }
        commit()
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) || (e.key === 'Enter' && shape.type === 'frame')) {
          e.preventDefault()
          commit()
        }
      }}
    />
  )
}
