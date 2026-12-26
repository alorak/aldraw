import { useEffect, useMemo, useRef, useState } from 'react'
import { BUILTIN_SETS, iconDataUrl, importIconFiles, loadUserSets, saveUserSets, type IconDef, type UserIconSet } from '../icons/sets'
import { placeIcon } from '../icons/place'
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

  async function onFiles(files: FileList | null) {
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
    setSetId(BUILTIN_SETS[0].id)
  }

  return (
    <aside className={`icon-palette ${collapsed ? 'collapsed' : ''}`} aria-hidden={collapsed || undefined} inert={collapsed || undefined} onPointerDown={(e) => e.stopPropagation()}>
      <div className="ip-head">
        <strong>İkonlar</strong>
        <button className="tb-btn small" title={mobile ? 'Kapat' : 'Paneli küçült (I)'} aria-label={mobile ? 'Kapat' : 'Paneli küçült'} onClick={onClose}>
          {mobile ? '×' : <G name="collapse" />}
        </button>
      </div>
      <select className="ip-set" value={setId} onChange={(e) => setSetId(e.target.value)}>
        <optgroup label="Gömülü setler">
          {BUILTIN_SETS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </optgroup>
        {userSets.length > 0 && (
          <optgroup label="İçe aktardıkların">
            {userSets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.icons.length})
              </option>
            ))}
          </optgroup>
        )}
      </select>
      <input className="ip-search" placeholder="Ara (ör. router, firewall)" value={query} onChange={(e) => setQuery(e.target.value)} />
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
            <img src={urls.get(icon.id)} alt="" draggable={false} />
            <span>{icon.name}</span>
          </button>
        ))}
        {!filtered.length && <p className="ip-empty">İkon yok.</p>}
      </div>
      <label className="ip-check">
        <input type="checkbox" checked={withLabel} onChange={(e) => setWithLabel(e.target.checked)} /> Altına ad yaz
      </label>
      <div className="ip-foot">
        <button className="text-btn" title="Cisco, AWS, Azure gibi resmi paketleri kendi indirdiğin ZIP ile ekleyebilirsin; tarayıcında saklanır." onClick={() => fileRef.current?.click()}>
          <G name="upload" size={16} /> SVG / PNG / ZIP içe aktar
        </button>
        {userSets.some((s) => s.id === setId) && (
          <button className="text-btn danger" onClick={() => removeUserSet(setId)}>
            Bu seti kaldır
          </button>
        )}
        <input ref={fileRef} type="file" multiple accept=".svg,.png,.jpg,.jpeg,.webp,.gif,.zip" hidden onChange={(e) => onFiles(e.target.files).finally(() => (e.target.value = ''))} />
        {msg && <p className="ip-msg">{msg}</p>}
      </div>
    </aside>
  )
}
