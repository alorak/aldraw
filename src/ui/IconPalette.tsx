import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BUILTIN_SETS, iconDataUrl, importIconFiles, loadUserSets, saveUserSets, type IconDef, type UserIconSet } from '../icons/sets'
import { placeIcon } from '../icons/place'
import previews from '../icons/generated/previews.json'
import { useEditor } from '../model/useEditor'
import { G } from './glyphs'

export const ICON_MIME = 'application/x-aldraw-icon'
// sürükle-bırak sırasında ikonu bulabilmek için
export const iconRegistry = new Map<string, IconDef>()

export function IconPalette({
  onClose,
  viewportCenter,
  onPlaced,
  collapsed = false,
  mobile = false,
}: {
  onClose: () => void
  viewportCenter: () => { x: number; y: number }
  onPlaced?: () => void
  collapsed?: boolean
  mobile?: boolean
}) {
  const editor = useEditor()
  const [setId, setSetId] = useState(BUILTIN_SETS[0].id)
  const [icons, setIcons] = useState<IconDef[]>([])
  const [userSets, setUserSets] = useState<UserIconSet[]>([])
  const [query, setQuery] = useState('')
  const [withLabel, setWithLabel] = useState(true)
  const [msg, setMsg] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [dropHover, setDropHover] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const cache = useRef(new Map<string, IconDef[]>())

  useEffect(() => {
    loadUserSets().then(setUserSets).catch(() => {})
  }, [])

  useEffect(() => {
    let alive = true
    const user = userSets.find((s) => s.id === setId)
    if (user) {
      setIcons(user.icons)
      return
    }
    const builtin = BUILTIN_SETS.find((s) => s.id === setId)
    if (!builtin) return
    const c = cache.current.get(setId)
    if (c) return setIcons(c)
    builtin.load().then((list) => {
      cache.current.set(setId, list)
      if (alive) setIcons(list)
    })
    return () => {
      alive = false
    }
  }, [setId, userSets])

  useEffect(() => {
    for (const i of icons) iconRegistry.set(i.id, i)
  }, [icons])

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr')
    return q ? icons.filter((i) => i.name.toLocaleLowerCase('tr').includes(q) || i.id.toLowerCase().includes(q)) : icons
  }, [icons, query])

  const urls = useMemo(() => new Map(filtered.map((i) => [i.id, iconDataUrl(i)])), [filtered])

  useEffect(() => {
    if (!importOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setImportOpen(false)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [importOpen])

  async function onFiles(files: FileList | File[] | null | undefined) {
    if (!files?.length) return
    setMsg('İçe aktarılıyor…')
    try {
      const added = await importIconFiles([...files])
      if (!added.length) {
        setMsg('Dosyalarda SVG, PNG ya da JPG ikon bulunamadı.')
        return
      }
      const merged = [...userSets]
      for (const s of added) {
        const i = merged.findIndex((m) => m.id === s.id)
        if (i >= 0) merged[i] = { ...merged[i], icons: [...merged[i].icons, ...s.icons] }
        else merged.push(s)
      }
      await saveUserSets(merged)
      setUserSets(merged)
      setSetId(added[0].id)
      setMsg(`${added.reduce((n, s) => n + s.icons.length, 0)} ikon eklendi.`)
    } catch (e) {
      setMsg(`İçe aktarılamadı: ${(e as Error).message}`)
    }
  }

  async function removeUserSet(id: string) {
    const next = userSets.filter((s) => s.id !== id)
    await saveUserSets(next)
    setUserSets(next)
    if (setId === id) setSetId(BUILTIN_SETS[0].id)
  }

  const allSets = useMemo(() => {
    const pv = previews as Record<string, IconDef>
    return [
      ...BUILTIN_SETS.map((s) => ({ id: s.id, name: s.name, user: false, thumb: pv[s.id] ? iconDataUrl(pv[s.id]) : '' })),
      ...userSets.map((s) => ({ id: s.id, name: `${s.name} (${s.icons.length})`, user: true, thumb: s.icons[0] ? iconDataUrl(s.icons[0]) : '' })),
    ]
  }, [userSets])
  const currentName = allSets.find((s) => s.id === setId)?.name ?? ''

  return (
    <aside className={`icon-palette ${collapsed ? 'collapsed' : ''}`} aria-hidden={collapsed || undefined} inert={collapsed || undefined} onPointerDown={(e) => e.stopPropagation()}>
      <div className="ip-head">
        <div className="ip-title">
          İkonlar <span className="ip-count">{icons.length}</span>
        </div>
        <div className="ip-actions">
          <button className="ip-icon-btn" title="İkon paketi ekle" aria-label="İkon paketi ekle" onClick={() => setImportOpen(true)}>
            <G name="upload" size={18} />
          </button>
          <button className="ip-icon-btn" title={mobile ? 'Kapat' : 'Paneli küçült (I)'} aria-label={mobile ? 'Kapat' : 'Paneli küçült'} onClick={onClose}>
            <G name={mobile ? 'close' : 'collapse'} size={18} />
          </button>
        </div>
      </div>
      <div className="ip-sets" role="tablist" aria-label="İkon setleri">
        {allSets.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={s.id === setId}
            aria-label={s.name}
            title={s.name}
            className={`ip-cat ${s.id === setId ? 'on' : ''} ${s.user ? 'user' : ''}`}
            onClick={() => setSetId(s.id)}
          >
            {s.thumb ? <img src={s.thumb} alt="" draggable={false} /> : <G name="icons" size={20} />}
          </button>
        ))}
      </div>
      <label className="ip-search">
        <G name="search" size={16} />
        <input placeholder={currentName ? `${currentName} içinde ara…` : 'Ara…'} value={query} onChange={(e) => setQuery(e.target.value)} />
        {query && (
          <button className="ip-clear" aria-label="Aramayı temizle" onClick={() => setQuery('')}>
            <G name="close" size={14} />
          </button>
        )}
      </label>
      <div className="ip-grid">
        {filtered.map((icon) => (
          <button
            key={icon.id}
            className="ip-item"
            title={`${icon.name} (tıkla veya tuvale sürükle)`}
            draggable
            onDragStart={(e) => {
              iconRegistry.set(icon.id, icon)
              e.dataTransfer.setData(ICON_MIME, JSON.stringify({ id: icon.id, label: withLabel }))
              e.dataTransfer.effectAllowed = 'copy'
            }}
            onClick={() => {
              placeIcon(editor, icon, viewportCenter(), withLabel)
              onPlaced?.()
            }}
          >
            <span className="ip-thumb">
              <img src={urls.get(icon.id)} alt="" draggable={false} />
            </span>
            <span className="ip-name">{icon.name}</span>
          </button>
        ))}
        {!filtered.length && <p className="ip-empty">{query ? 'Eşleşen ikon yok.' : 'Bu sette ikon yok.'}</p>}
      </div>
      <label className="ip-switch">
        <span>Altına ad yaz</span>
        <input type="checkbox" role="switch" checked={withLabel} onChange={(e) => setWithLabel(e.target.checked)} />
        <span className="ip-track" aria-hidden />
      </label>
      {importOpen &&
        createPortal(
          <div className="modal-back fixed" onClick={() => setImportOpen(false)}>
            <div className="modal import-modal" role="dialog" aria-label="İkon paketi ekle" onClick={(e) => e.stopPropagation()}>
              <div className="im-head">
                <strong>İkon paketi ekle</strong>
                <button className="ip-icon-btn" title="Kapat" aria-label="Kapat" onClick={() => setImportOpen(false)}>
                  <G name="close" size={18} />
                </button>
              </div>
              <p className="im-lead">Cisco, AWS, Azure gibi resmi ikon paketlerini üreticinin sitesinden indirip buraya ekleyebilirsin.</p>
              <button
                className={`im-drop ${dropHover ? 'over' : ''}`}
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDropHover(true)
                }}
                onDragLeave={() => setDropHover(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setDropHover(false)
                  onFiles(e.dataTransfer.files)
                }}
              >
                <G name="upload" size={28} />
                <span className="im-drop-main">Dosya seç ya da buraya bırak</span>
                <span className="im-drop-sub">SVG, PNG, JPG ya da bunları içeren ZIP</span>
              </button>
              {msg && <p className="im-msg">{msg}</p>}
              <ul className="im-info">
                <li>Her ZIP kendi adıyla ayrı bir set olur; tek tek eklenen dosyalar “İçe aktarılanlar” setinde toplanır.</li>
                <li>Eklenen ikonlar yalnızca bu tarayıcıda saklanır, hiçbir yere yüklenmez.</li>
                <li>Paketlerin kullanım koşulları üreticisine aittir.</li>
              </ul>
              {userSets.length > 0 && (
                <div className="im-sets">
                  <div className="im-sets-title">Eklediğin setler</div>
                  {userSets.map((s) => (
                    <div key={s.id} className="im-set">
                      <span>
                        {s.name} <em>{s.icons.length} ikon</em>
                      </span>
                      <button className="ip-icon-btn danger" title="Seti kaldır" aria-label={`${s.name} setini kaldır`} onClick={() => removeUserSet(s.id)}>
                        <G name="trash" size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <input ref={fileRef} type="file" multiple accept=".svg,.png,.jpg,.jpeg,.webp,.gif,.zip" hidden onChange={(e) => onFiles(e.target.files).finally(() => (e.target.value = ''))} />
            </div>
          </div>,
          document.body,
        )}
    </aside>
  )
}
