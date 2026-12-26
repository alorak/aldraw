import { useEffect, useRef, useState } from 'react'
import type { Tool } from '../model/editor'
import type { GeoKind } from '../model/types'
import { useEditor, useEditorState } from '../model/useEditor'
import { G } from './glyphs'

export const GEO_ITEMS: { geo: GeoKind; label: string }[] = [
  { geo: 'rectangle', label: 'Dikdörtgen' },
  { geo: 'ellipse', label: 'Elips' },
  { geo: 'triangle', label: 'Üçgen' },
  { geo: 'diamond', label: 'Elmas' },
  { geo: 'hexagon', label: 'Altıgen' },
  { geo: 'oval', label: 'Oval' },
  { geo: 'rhombus', label: 'Paralelkenar' },
  { geo: 'star', label: 'Yıldız' },
  { geo: 'cloud', label: 'Bulut' },
  { geo: 'heart', label: 'Kalp' },
  { geo: 'x-box', label: 'Çarpı kutusu' },
  { geo: 'check-box', label: 'Onay kutusu' },
  { geo: 'arrow-left', label: 'Sol ok' },
  { geo: 'arrow-up', label: 'Yukarı ok' },
  { geo: 'arrow-down', label: 'Aşağı ok' },
  { geo: 'arrow-right', label: 'Sağ ok' },
  { geo: 'pentagon', label: 'Beşgen' },
  { geo: 'octagon', label: 'Sekizgen' },
  { geo: 'trapezoid', label: 'Yamuk' },
  { geo: 'rhombus-2', label: 'Ters paralelkenar' },
]

const EXTRA_TOOLS: { tool: Tool; label: string; key: string }[] = [
  { tool: 'line', label: 'Çizgi', key: 'L' },
  { tool: 'arrow', label: 'Ok', key: 'A' },
  { tool: 'highlight', label: 'Fosforlu kalem', key: 'Shift+D' },
  { tool: 'frame', label: 'Bölge', key: 'F' },
]

function Btn(props: { active?: boolean; title: string; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button className={`tb-btn ${props.active ? 'active' : ''} ${props.className ?? ''}`} title={props.title} aria-label={props.title} onClick={props.onClick}>
      {props.children}
    </button>
  )
}

export function Toolbar({ extra }: { extra?: React.ReactNode }) {
  const editor = useEditor()
  const { tool, geoKind } = useEditorState()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', close, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', close, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const shapeActive = tool === 'geo' || tool === 'line' || tool === 'highlight' || tool === 'frame'
  const shapeGlyph = tool === 'geo' ? `geo-${geoKind}` : shapeActive ? tool : 'shapes'
  return (
    <div className="toolbar" ref={ref}>
      <Btn title="Seç (V)" active={tool === 'select'} onClick={() => editor.setTool('select')}>
        <G name="select" />
      </Btn>
      <Btn title="El (H)" active={tool === 'hand'} onClick={() => editor.setTool('hand')}>
        <G name="hand" />
      </Btn>
      <Btn title="Kalem (D)" active={tool === 'draw'} onClick={() => editor.setTool('draw')}>
        <G name="draw" />
      </Btn>
      <Btn title="Metin (T)" active={tool === 'text'} onClick={() => editor.setTool('text')}>
        <G name="text" />
      </Btn>
      <Btn title="Ok (A)" active={tool === 'arrow'} onClick={() => editor.setTool('arrow')}>
        <G name="arrow" />
      </Btn>
      <span className="tb-sep" />
      {extra}
      <Btn title="Şekiller" active={shapeActive} className="tb-shapes" onClick={() => setOpen((o) => !o)}>
        <G name={shapeGlyph} />
        <G name="chevron" size={14} />
      </Btn>
      {open && (
        <div className="popover shapes-pop">
          <div className="pop-grid">
            {GEO_ITEMS.map((g) => (
              <Btn
                key={g.geo}
                title={g.label}
                active={tool === 'geo' && geoKind === g.geo}
                onClick={() => {
                  editor.setTool('geo', g.geo)
                  setOpen(false)
                }}
              >
                <G name={`geo-${g.geo}`} />
              </Btn>
            ))}
          </div>
          <div className="pop-divider" />
          <div className="pop-grid">
            {EXTRA_TOOLS.map((t) => (
              <Btn
                key={t.tool}
                title={`${t.label} (${t.key})`}
                active={tool === t.tool}
                onClick={() => {
                  editor.setTool(t.tool)
                  setOpen(false)
                }}
              >
                <G name={t.tool} />
              </Btn>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
