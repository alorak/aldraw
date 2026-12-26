import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from './canvas/Canvas'
import { placeIcon, placeImageFile } from './icons/place'
import { idbGet, idbSet } from './io/idb'
import { download, exportPng, exportSvg, exportTldr } from './io/export'
import { Editor } from './model/editor'
import { createEmptyDoc } from './model/factory'
import { parseTldr } from './model/tldr'
import type { AnyShape, ArrowBinding, RecordMap, Vec } from './model/types'
import { EditorContext, useEditorState } from './model/useEditor'
import { G } from './ui/glyphs'
import { ICON_MIME, IconPalette, iconRegistry } from './ui/IconPalette'
import { BUILTIN_SETS } from './icons/sets'
import { StylePanel } from './ui/StylePanel'
import { Toolbar } from './ui/Toolbar'

const AUTOSAVE_KEY = 'autosave'
type Clip = { shapes: AnyShape[]; bindings: ArrowBinding[]; assets: RecordMap }

export default function App() {
  const editor = useMemo(() => new Editor(), [])
  return (
    <EditorContext.Provider value={editor}>
      <Shell editor={editor} />
    </EditorContext.Provider>
  )
}

function Shell({ editor }: { editor: Editor }) {
  const state = useEditorState()
  const mobileQuery = useMemo(() => window.matchMedia('(max-width: 640px)'), [])
  const [mobile, setMobile] = useState(mobileQuery.matches)
  useEffect(() => {
    const on = () => setMobile(mobileQuery.matches)
    mobileQuery.addEventListener('change', on)
    return () => mobileQuery.removeEventListener('change', on)
  }, [mobileQuery])
  const [paletteOpen, setPaletteOpen] = useState(!mobileQuery.matches)
  const [styleOpen, setStyleOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [zoomOpen, setZoomOpen] = useState(false)
  const zoomRef = useRef<HTMLDivElement>(null)
  // yakınlaştırma çubuğu: dışarı tıklayınca ya da Esc ile küçülür
  useEffect(() => {
    if (!zoomOpen) return
    const onDown = (e: PointerEvent) => {
      if (!zoomRef.current?.contains(e.target as Node)) setZoomOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false)
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [zoomOpen])
  const menuRef = useRef<HTMLDivElement>(null)
  // menü: dışarı tıklayınca ya da Esc ile kapanır
  useEffect(() => {
    if (!menuOpen && !aboutOpen) return
    const onDown = (e: PointerEvent) => {
      if (menuOpen && !menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        setAboutOpen(false)
      }
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [menuOpen, aboutOpen])
  const [toast, setToast] = useState('')
  const [fileName, setFileName] = useState('diyagram')
  const fileRef = useRef<HTMLInputElement>(null)
  const clip = useRef<Clip | null>(null)
  const pasteCount = useRef(0)
  const loaded = useRef(false)

  const notify = (m: string) => {
    setToast(m)
    window.clearTimeout((notify as any).t)
    ;(notify as any).t = window.setTimeout(() => setToast(''), 3500)
  }
  const viewport = () => {
    const el = document.querySelector('.canvas') as SVGSVGElement | null
    return { w: el?.clientWidth ?? window.innerWidth, h: el?.clientHeight ?? window.innerHeight }
  }
  const viewportCenter = (): Vec => {
    const v = viewport()
    return editor.screenToPage({ x: v.w / 2, y: v.h / 2 })
  }

  // ---- Otomatik kayıt (tarayıcı)
  useEffect(() => {
    idbGet<string>(AUTOSAVE_KEY)
      .then((json) => {
        if (json) {
          const r = parseTldr(json)
          editor.loadDocument(r.records, r.pageId)
          const name = (r.records['document:document'] as any)?.name
          if (name) setFileName(name)
        }
      })
      .catch(() => {})
      .finally(() => (loaded.current = true))
  }, [editor])
  useEffect(() => {
    if (!loaded.current) return
    const t = window.setTimeout(() => idbSet(AUTOSAVE_KEY, exportTldr(state.records)).catch(() => {}), 400)
    return () => window.clearTimeout(t)
  }, [state.records])

  // ---- Dosya işlemleri
  async function openFile(file: File) {
    try {
      const r = parseTldr(await file.text())
      editor.loadDocument(r.records, r.pageId)
      setFileName(file.name.replace(/\.tldr$/i, ''))
      requestAnimationFrame(() => editor.zoomToFit(viewport()))
      notify(r.warnings.length ? r.warnings.join(' ') : `${file.name} açıldı.`)
    } catch (e) {
      notify(`Açılamadı: ${(e as Error).message}`)
    }
  }
  function newDoc() {
    if (Object.values(editor.state.records).some((r) => r.typeName === 'shape') && !confirm('Mevcut çizim silinsin mi? Kaydetmediysen kaybolur.')) return
    const d = createEmptyDoc()
    editor.loadDocument(d.records, d.pageId)
    editor.set({ camera: { x: 0, y: 0, z: 1 } })
    setFileName('diyagram')
  }
  function saveTldr() {
    download(`${fileName || 'diyagram'}.tldr`, exportTldr(editor.state.records), 'application/json')
  }
  async function saveSvg() {
    const r = await exportSvg(editor.state.records, editor.state.pageId, editor.state.selected)
    if (!r) return notify('Dışa aktarılacak şekil yok.')
    download(`${fileName || 'diyagram'}.svg`, r.svg, 'image/svg+xml')
  }
  async function savePng() {
    const b = await exportPng(editor.state.records, editor.state.pageId, editor.state.selected)
    if (!b) return notify('Dışa aktarılacak şekil yok.')
    download(`${fileName || 'diyagram'}.png`, b)
  }

  async function onDropData(e: React.DragEvent, at: Vec) {
    e.preventDefault()
    const iconData = e.dataTransfer.getData(ICON_MIME)
    if (iconData) {
      const { id, label } = JSON.parse(iconData)
      const icon = iconRegistry.get(id)
      if (icon) placeIcon(editor, icon, at, label)
      return
    }
    for (const f of [...e.dataTransfer.files]) {
      if (/\.tldr$/i.test(f.name)) await openFile(f)
      else if (/^image\//.test(f.type)) await placeImageFile(editor, f, at)
    }
  }

  // ---- Klavye
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input,textarea,select')) return
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      const st = editor.state
      if (mod && k === 'z') {
        e.preventDefault()
        e.shiftKey ? editor.redo() : editor.undo()
      } else if (mod && k === 'y') {
        e.preventDefault()
        editor.redo()
      } else if (mod && k === 's') {
        e.preventDefault()
        saveTldr()
      } else if (mod && k === 'o') {
        e.preventDefault()
        fileRef.current?.click()
      } else if (mod && k === 'a') {
        e.preventDefault()
        editor.select(editor.renderOrder().filter((s) => s.parentId === st.pageId).map((s) => s.id))
      } else if (mod && k === 'c') {
        if (st.selected.length) clip.current = editor.copyRecords(st.selected)
        pasteCount.current = 0
      } else if (mod && k === 'x') {
        if (st.selected.length) {
          clip.current = editor.copyRecords(st.selected)
          editor.deleteShapes(st.selected)
        }
      } else if (mod && k === 'v') {
        if (clip.current) {
          pasteCount.current++
          editor.pasteRecords(clip.current, { x: 20 * pasteCount.current, y: 20 * pasteCount.current })
        }
      } else if (mod && k === 'g') {
        e.preventDefault()
        e.shiftKey ? editor.ungroup(st.selected) : editor.group(st.selected)
      } else if (mod && k === 'd') {
        e.preventDefault()
        if (st.selected.length) editor.pasteRecords(editor.copyRecords(st.selected), { x: 20, y: 20 })
      } else if (k === 'delete' || k === 'backspace') {
        editor.deleteShapes(st.selected)
      } else if (k === 'escape') {
        editor.set({ selected: [], tool: 'select', editingId: null })
      } else if (k === 'enter' && st.selected.length === 1) {
        const s = editor.shape(st.selected[0])
        if (s && ['geo', 'text', 'arrow', 'note', 'frame'].includes(s.type)) {
          e.preventDefault()
          editor.set({ editingId: s.id })
        }
      } else if (k.startsWith('arrow') && st.selected.length) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const dx = k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0
        const dy = k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0
        editor.translate(st.selected, dx, dy)
      } else if (!mod && !e.altKey) {
        if (k === ']') editor.reorder(st.selected, e.shiftKey ? 'front' : 'forward')
        else if (k === '[') editor.reorder(st.selected, e.shiftKey ? 'back' : 'backward')
        else if (k === 'v') editor.setTool('select')
        else if (k === 'h') editor.setTool('hand')
        else if (k === 'd') editor.setTool(e.shiftKey ? 'highlight' : 'draw')
        else if (k === 't') editor.setTool('text')
        else if (k === 'a') editor.setTool('arrow')
        else if (k === 'l') editor.setTool('line')
        else if (k === 'f') editor.setTool('frame')
        else if (k === 'r') editor.setTool('geo', 'rectangle')
        else if (k === 'o') editor.setTool('geo', 'ellipse')
        else if (k === 'g') editor.set({ grid: !st.grid })
        else if (k === 'i') setPaletteOpen((o) => !o)
        else if (k === '=' || k === '+') editor.zoomAt({ x: viewport().w / 2, y: viewport().h / 2 }, st.camera.z * 1.25)
        else if (k === '-') editor.zoomAt({ x: viewport().w / 2, y: viewport().h / 2 }, st.camera.z / 1.25)
        else if (k === '!' || (k === '1' && e.shiftKey)) editor.zoomToFit(viewport())
        else if (k === '0' && e.shiftKey) editor.set({ camera: { ...st.camera, z: 1 } })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // yapıştırılan resimler
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea')) return
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
      if (files.length) {
        e.preventDefault()
        files.forEach((f) => placeImageFile(editor, f, viewportCenter()))
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  const zoomPct = Math.round(state.camera.z * 100)
  const hasSel = state.selected.length > 0
  return (
    <div className={`app ${mobile && styleOpen ? 'style-open' : ''}`}>
      <Canvas onDropData={onDropData} />

      <div className="topleft panel" ref={menuRef}>
        <button className="tb-btn" title="Menü" onClick={() => setMenuOpen((o) => !o)}>
          <G name="menu" />
        </button>
        <input className="file-name" value={fileName} onChange={(e) => setFileName(e.target.value)} title="Dosya adı" />
        <button className="tb-btn" title="Geri al (Ctrl+Z)" disabled={!editor.canUndo()} onClick={() => editor.undo()}>
          <G name="undo" />
        </button>
        <button className="tb-btn" title="Yinele (Ctrl+Shift+Z)" disabled={!editor.canRedo()} onClick={() => editor.redo()}>
          <G name="redo" />
        </button>
        <button className={`tb-btn mobile-only ${paletteOpen ? 'active-soft' : ''}`} title="İkonlar (I)" onClick={() => setPaletteOpen((o) => !o)}>
          <G name="icons" />
        </button>
        {menuOpen && (
          <div className="popover menu" onClick={() => setMenuOpen(false)}>
            <button onClick={newDoc}>Yeni çizim</button>
            <button onClick={() => fileRef.current?.click()}>Aç (.tldr)…</button>
            <button onClick={saveTldr}>Kaydet (.tldr)</button>
            <div className="pop-divider" />
            <button onClick={saveSvg}>{hasSel ? 'Seçimi SVG olarak indir' : 'SVG olarak indir'}</button>
            <button onClick={savePng}>{hasSel ? 'Seçimi PNG olarak indir' : 'PNG olarak indir'}</button>
            <div className="pop-divider" />
            <button onClick={() => editor.set({ grid: !state.grid })}>{state.grid ? 'Izgarayı gizle' : 'Izgarayı göster'}</button>
            <button onClick={() => setAboutOpen(true)}>Hakkında ve lisanslar</button>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".tldr,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) openFile(f)
            e.target.value = ''
          }}
        />
      </div>

      <div className="topright">
        <Toolbar
          extra={
            <button className={`tb-btn mobile-only ${styleOpen ? 'active-soft' : ''}`} title="Stil" aria-label="Stil" onClick={() => setStyleOpen((o) => !o)}>
              <G name="style" />
            </button>
          }
        />
        {(!mobile || styleOpen) && <StylePanel />}
      </div>

      {mobile ? (
        paletteOpen && <IconPalette mobile onClose={() => setPaletteOpen(false)} viewportCenter={viewportCenter} onPlaced={() => setPaletteOpen(false)} />
      ) : (
        <>
          <IconPalette collapsed={!paletteOpen} onClose={() => setPaletteOpen(false)} viewportCenter={viewportCenter} />
          {!paletteOpen && (
            <div className="ip-tab panel">
              <button className="ip-icon-btn" title="İkonları aç (I)" aria-label="İkonları aç" onClick={() => setPaletteOpen(true)}>
                <G name="icons" size={18} />
              </button>
            </div>
          )}
        </>
      )}

      {hasSel && (
        <div className="selbar panel">
          <button className="tb-btn" title="Öne getir (Shift+])" onClick={() => editor.reorder(state.selected, 'front')}>
            <G name="front" />
          </button>
          <button className="tb-btn" title="Arkaya gönder (Shift+[)" onClick={() => editor.reorder(state.selected, 'back')}>
            <G name="back" />
          </button>
          {state.selected.length > 1 && (
            <button className="tb-btn" title="Grupla (Ctrl+G)" onClick={() => editor.group(state.selected)}>
              <G name="group" />
            </button>
          )}
          {editor.selectedShapes().some((s) => s.type === 'group') && (
            <button className="tb-btn" title="Grubu çöz (Ctrl+Shift+G)" onClick={() => editor.ungroup(state.selected)}>
              <G name="ungroup" />
            </button>
          )}
          <button className="tb-btn" title="Çoğalt (Ctrl+D)" onClick={() => editor.pasteRecords(editor.copyRecords(state.selected), { x: 20, y: 20 })}>
            <G name="copy" />
          </button>
          <button
            className={`tb-btn ${editor.selectedShapes().every((s) => s.isLocked) ? 'active-soft' : ''}`}
            title="Kilitle / kilidi aç"
            onClick={() => {
              const lock = !editor.selectedShapes().every((s) => s.isLocked)
              editor.updateShapes(state.selected, (s) => void (s.isLocked = lock))
            }}
          >
            <G name="lock" />
          </button>
          <button className="tb-btn" title="Sil (Del)" onClick={() => editor.deleteShapes(state.selected)}>
            <G name="trash" />
          </button>
        </div>
      )}

      <div className={`zoom panel ${zoomOpen ? 'open' : 'mini'}`} ref={zoomRef}>
        {zoomOpen ? (
          <>
            <button className="tb-btn" title="Uzaklaş (-)" onClick={() => editor.zoomAt({ x: viewport().w / 2, y: viewport().h / 2 }, state.camera.z / 1.25)}>
              <G name="minus" />
            </button>
            <button className="zoom-pct" title="%100" onClick={() => editor.zoomAt({ x: viewport().w / 2, y: viewport().h / 2 }, 1)}>
              {zoomPct}%
            </button>
            <button className="tb-btn" title="Yakınlaş (+)" onClick={() => editor.zoomAt({ x: viewport().w / 2, y: viewport().h / 2 }, state.camera.z * 1.25)}>
              <G name="plus" />
            </button>
            <button className="tb-btn" title="Hepsini göster (Shift+1)" onClick={() => editor.zoomToFit(viewport())}>
              <G name="fit" />
            </button>
            <button className={`tb-btn ${state.grid ? 'active-soft' : ''}`} title="Izgara (G)" onClick={() => editor.set({ grid: !state.grid })}>
              <G name="grid" />
            </button>
          </>
        ) : (
          <button className="zoom-mini" title="Yakınlaştırma" aria-label={`Yakınlaştırma, ${zoomPct}%`} aria-expanded={false} onClick={() => setZoomOpen(true)}>
            <G name="search" size={16} />
            {zoomPct}%
          </button>
        )}
      </div>

      {aboutOpen && (
        <div className="modal-back" onClick={() => setAboutOpen(false)}>
          <div className="modal" role="dialog" aria-label="Hakkında ve lisanslar" onClick={(e) => e.stopPropagation()}>
            <div className="ip-head">
              <strong>aldraw · ikon lisansları</strong>
              <button className="tb-btn small" title="Kapat" onClick={() => setAboutOpen(false)}>
                ×
              </button>
            </div>
            <ul>
              {BUILTIN_SETS.map((s) => (
                <li key={s.id}>
                  <b>{s.name}:</b> {s.source}, {s.license}
                </li>
              ))}
            </ul>
            <p>Kubernetes logosu The Linux Foundation'ın, Simple Icons logoları sahiplerinin markasıdır. Debian ve Jenkins logoları CC-BY-SA-3.0, Git logosu CC-BY-3.0 lisanslıdır.</p>
            <p>Cisco, AWS, Azure gibi resmi ikon paketlerini İkonlar panelinden kendi indirdiğin ZIP ile ekleyebilirsin; tarayıcında saklanır.</p>
            <p>.tldr dosyaları tldraw 5.7 şemasıyla uyumludur. Lisans metinleri depodaki licenses klasöründedir.</p>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
