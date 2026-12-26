import { COLOR_LABELS, COLORS, FONT_FAMILY, FONT_LABELS } from '../model/styles'
import type { AnyShape, ColorName } from '../model/types'
import { useEditor, useEditorState } from '../model/useEditor'
import { G } from './glyphs'

const PANEL_COLORS = (Object.keys(COLORS) as ColorName[]).filter((c) => c !== 'white')
const HEADS: { v: string; label: string }[] = [
  { v: 'none', label: 'Yok' },
  { v: 'arrow', label: 'Ok' },
  { v: 'triangle', label: 'Üçgen' },
  { v: 'diamond', label: 'Elmas' },
  { v: 'dot', label: 'Nokta' },
  { v: 'square', label: 'Kare' },
  { v: 'bar', label: 'Çubuk' },
  { v: 'inverted', label: 'Ters' },
]

export function StylePanel() {
  const editor = useEditor()
  const state = useEditorState()
  const selected = editor.selectedShapes()
  // grup seçiliyse içindeki alt yazı vb. şekillerin stilini göster
  const sel = editor.styleTargets()
  const tool = state.tool
  const toolTypes: Record<string, string> = { geo: 'geo', draw: 'draw', highlight: 'highlight', line: 'line', text: 'text', arrow: 'arrow' }
  const types = sel.length ? [...new Set(sel.map((s) => s.type))] : selected.length ? [...new Set(selected.map((s) => s.type))] : toolTypes[tool] ? [toolTypes[tool]] : []
  if (!types.length) return null
  const first: AnyShape | undefined = sel[0]
  const st = state.style
  const val = (k: string): any => {
    if (k === 'opacity' && selected[0]) return selected[0].opacity
    if (first) return first.props?.[k]
    if (k === 'kind') return st.arrowKind
    return (st as any)[k]
  }
  const has = (...t: string[]) => types.some((x) => t.includes(x))
  const set = (k: string, v: unknown) => editor.applyStyle(k, v)
  const onlyImagesOrFrames = types.every((t) => t === 'image' || t === 'frame' || t === 'group')

  return (
    <div className="style-panel" onPointerDown={(e) => e.stopPropagation()}>
      {!types.every((t) => t === 'image' || t === 'group') && (
        <div className="colors">
          {PANEL_COLORS.map((c) => (
            <button key={c} className={`swatch ${val('color') === c ? 'active' : ''}`} title={COLOR_LABELS[c]} aria-label={COLOR_LABELS[c]} onClick={() => set('color', c)}>
              <span style={{ background: COLORS[c] }} />
            </button>
          ))}
        </div>
      )}
      <div className="row slider-row">
        <span className="lbl">Opaklık</span>
        <input type="range" min={0.1} max={1} step={0.05} value={val('opacity') ?? 1} onChange={(e) => set('opacity', Number(e.target.value))} />
      </div>
      {!onlyImagesOrFrames && <div className="pop-divider" />}
      {has('geo') && (
        <div className="row seg">
          {(['none', 'semi', 'solid', 'pattern', 'fill'] as const).map((f) => (
            <button key={f} className={val('fill') === f ? 'active' : ''} title={{ none: 'Dolgu yok', semi: 'Açık', solid: 'Dolu', pattern: 'Desenli', fill: 'Tam renk' }[f]} onClick={() => set('fill', f)}>
              <G name={`fill-${f}`} />
            </button>
          ))}
        </div>
      )}
      {has('geo', 'draw', 'line', 'arrow') && (
        <div className="row seg">
          {(['draw', 'dashed', 'dotted', 'solid'] as const).map((d) => (
            <button key={d} className={val('dash') === d ? 'active' : ''} title={{ draw: 'El çizimi', dashed: 'Kesikli', dotted: 'Noktalı', solid: 'Düz' }[d]} onClick={() => set('dash', d)}>
              <G name={`dash-${d}`} />
            </button>
          ))}
        </div>
      )}
      {has('geo', 'draw', 'highlight', 'line', 'arrow', 'text', 'note') && (
        <div className="row seg sizes">
          {(['s', 'm', 'l', 'xl'] as const).map((s) => (
            <button key={s} className={val('size') === s ? 'active' : ''} title={`Boyut ${s.toUpperCase()}`} onClick={() => set('size', s)}>
              {s.toUpperCase()}
            </button>
          ))}
        </div>
      )}
      {has('geo', 'text', 'arrow', 'note') && (
        <div className="row seg">
          {(['draw', 'sans', 'serif', 'mono'] as const).map((f) => (
            <button key={f} className={val('font') === f ? 'active' : ''} title={FONT_LABELS[f]} style={{ fontFamily: FONT_FAMILY[f] }} onClick={() => set('font', f)}>
              Aa
            </button>
          ))}
        </div>
      )}
      {has('text') && first && (
        <div className="row seg">
          {(['start', 'middle', 'end'] as const).map((a) => (
            <button key={a} className={val('textAlign') === a ? 'active' : ''} title={{ start: 'Sola', middle: 'Ortaya', end: 'Sağa' }[a]} onClick={() => set('textAlign', a)}>
              <G name={`align-${a}`} />
            </button>
          ))}
        </div>
      )}
      {has('geo', 'note') && first && (
        <>
          <div className="row seg">
            {(['start', 'middle', 'end'] as const).map((a) => (
              <button key={a} className={String(val('align')).startsWith(a) ? 'active' : ''} title={{ start: 'Sola', middle: 'Ortaya', end: 'Sağa' }[a]} onClick={() => set('align', a)}>
                <G name={`align-${a}`} />
              </button>
            ))}
          </div>
          <div className="row seg">
            {(['start', 'middle', 'end'] as const).map((a) => (
              <button key={a} className={val('verticalAlign') === a ? 'active' : ''} title={{ start: 'Üste', middle: 'Ortaya', end: 'Alta' }[a]} onClick={() => set('verticalAlign', a)}>
                <G name={`valign-${a}`} />
              </button>
            ))}
          </div>
        </>
      )}
      {has('arrow') && (
        <>
          <div className="row seg">
            {(['arc', 'elbow'] as const).map((k) => (
              <button key={k} className={val('kind') === k ? 'active' : ''} title={k === 'arc' ? 'Düz / eğri' : 'Dirsekli'} onClick={() => set('kind', k)}>
                <G name={`kind-${k}`} />
              </button>
            ))}
          </div>
          <div className="row heads">
            <label>
              Baş
              <select value={val('arrowheadStart')} onChange={(e) => set('arrowheadStart', e.target.value)}>
                {HEADS.map((h) => (
                  <option key={h.v} value={h.v}>
                    {h.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Uç
              <select value={val('arrowheadEnd')} onChange={(e) => set('arrowheadEnd', e.target.value)}>
                {HEADS.map((h) => (
                  <option key={h.v} value={h.v}>
                    {h.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}
      {first && has('text', 'geo', 'arrow') && typeof first.props?.scale === 'number' && (
        <>
          <div className="pop-divider" />
          <div className="row slider-row">
            <span className="lbl">Ölçek</span>
            <input type="range" min={0.25} max={4} step={0.05} value={first.props.scale} onChange={(e) => set('scale', Number(e.target.value))} />
            <input
              className="num"
              type="number"
              min={0.25}
              max={10}
              step={0.1}
              value={Number(first.props.scale.toFixed(2))}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (v > 0) set('scale', v)
              }}
            />
          </div>
        </>
      )}
    </div>
  )
}
