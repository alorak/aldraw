import { idbGet, idbSet } from '../io/idb'

export interface IconDef {
  id: string
  name: string
  svg?: string // SVG metni
  src?: string // hazır data URL (kullanıcının PNG/JPG ikonları)
  w: number
  h: number
  license?: string | null
}

export interface IconSet {
  id: string
  name: string
  license: string
  source: string
  load: () => Promise<IconDef[]>
}

export const BUILTIN_SETS: IconSet[] = [
  { id: 'affinity-square', name: 'Ağ (renkli)', license: 'Unlicense', source: 'affinity (ecceman)', load: () => import('./generated/affinity-square.json').then((m) => m.default as IconDef[]) },
  { id: 'affinity-naked', name: 'Ağ (sade)', license: 'Unlicense', source: 'affinity (ecceman)', load: () => import('./generated/affinity-naked.json').then((m) => m.default as IconDef[]) },
  { id: 'carbon', name: 'Altyapı', license: 'Apache-2.0', source: 'IBM Carbon', load: () => import('./generated/carbon.json').then((m) => m.default as IconDef[]) },
  { id: 'k8s', name: 'Kubernetes', license: 'Apache-2.0 / CC-BY-4.0', source: 'Kubernetes community', load: () => import('./generated/k8s.json').then((m) => m.default as IconDef[]) },
  { id: 'simple-icons', name: 'Logolar', license: 'CC0 (logolar sahiplerinin markasıdır)', source: 'Simple Icons', load: () => import('./generated/simple-icons.json').then((m) => m.default as IconDef[]) },
]

export function iconDataUrl(icon: IconDef): string {
  if (icon.src) return icon.src
  const bytes = new TextEncoder().encode(icon.svg ?? '')
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return `data:image/svg+xml;base64,${btoa(bin)}`
}

// ---- Kullanıcının içe aktardığı ikonlar (tarayıcıda, IndexedDB'de saklanır)
export interface UserIconSet {
  id: string
  name: string
  icons: IconDef[]
}

const USER_KEY = 'user-icon-sets'
export async function loadUserSets(): Promise<UserIconSet[]> {
  return (await idbGet<UserIconSet[]>(USER_KEY)) ?? []
}
export async function saveUserSets(sets: UserIconSet[]) {
  await idbSet(USER_KEY, sets)
}

// SVG'den betik ve dış bağlantıları temizler; boyutları viewBox'tan tamamlar.
export function sanitizeSvg(text: string): { svg: string; w: number; h: number } | null {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = doc.documentElement
  if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return null
  doc.querySelectorAll('script,foreignObject,iframe,object,embed').forEach((n) => n.remove())
  doc.querySelectorAll('*').forEach((el) => {
    for (const a of [...el.attributes]) {
      const name = a.name.toLowerCase()
      const v = a.value.trim().toLowerCase()
      if (name.startsWith('on')) el.removeAttribute(a.name)
      else if ((name === 'href' || name === 'xlink:href') && !(v.startsWith('#') || v.startsWith('data:image/'))) el.removeAttribute(a.name)
    }
  })
  let w = parseFloat(root.getAttribute('width') ?? '')
  let h = parseFloat(root.getAttribute('height') ?? '')
  const vb = root.getAttribute('viewBox')?.split(/[\s,]+/).map(Number)
  if (vb && vb.length === 4) {
    if (!(w > 0) || String(root.getAttribute('width')).includes('%')) w = vb[2]
    if (!(h > 0) || String(root.getAttribute('height')).includes('%')) h = vb[3]
  }
  if (!(w > 0)) w = 64
  if (!(h > 0)) h = 64
  root.setAttribute('width', String(w))
  root.setAttribute('height', String(h))
  if (!vb) root.setAttribute('viewBox', `0 0 ${w} ${h}`)
  if (!root.getAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  return { svg: new XMLSerializer().serializeToString(root), w, h }
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result as string)
    r.onerror = () => rej(r.error)
    r.readAsDataURL(blob)
  })
}
export function imageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((res) => {
    const img = new Image()
    img.onload = () => res({ w: img.naturalWidth || 64, h: img.naturalHeight || 64 })
    img.onerror = () => res({ w: 64, h: 64 })
    img.src = src
  })
}

const IMG_EXT = /\.(svg|png|jpe?g|gif|webp)$/i
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }

async function iconFromBytes(name: string, bytes: Uint8Array, prefix: string): Promise<IconDef | null> {
  const ext = name.split('.').pop()!.toLowerCase()
  const base = name.split('/').pop()!.replace(IMG_EXT, '')
  const id = `${prefix}:${name}`
  if (ext === 'svg') {
    const s = sanitizeSvg(new TextDecoder().decode(bytes))
    return s ? { id, name: base, ...s } : null
  }
  const mime = MIME[ext]
  if (!mime) return null
  const src = await readAsDataUrl(new Blob([bytes as BlobPart], { type: mime }))
  const { w, h } = await imageSize(src)
  return { id, name: base, src, w, h }
}

/** SVG/PNG/JPG dosyalarını ve ZIP arşivlerini ikon setine çevirir */
export async function importIconFiles(files: File[]): Promise<UserIconSet[]> {
  const { unzipSync } = await import('fflate')
  const sets: UserIconSet[] = []
  const loose: IconDef[] = []
  const setId = () => `user-${crypto.randomUUID().slice(0, 8)}`
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      const id = setId()
      const entries = unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (e) => IMG_EXT.test(e.name) && !e.name.startsWith('__MACOSX') && !e.name.split('/').pop()!.startsWith('.') })
      const icons: IconDef[] = []
      for (const [name, bytes] of Object.entries(entries)) {
        const icon = await iconFromBytes(name, bytes, id)
        if (icon) icons.push(icon)
      }
      icons.sort((a, b) => a.name.localeCompare(b.name, 'tr'))
      if (icons.length) sets.push({ id, name: f.name.replace(/\.zip$/i, ''), icons })
    } else if (IMG_EXT.test(f.name)) {
      const icon = await iconFromBytes(f.name, new Uint8Array(await f.arrayBuffer()), 'user-loose')
      if (icon) loose.push({ ...icon, id: `user-loose:${crypto.randomUUID().slice(0, 8)}` })
    }
  }
  if (loose.length) sets.push({ id: 'user-loose', name: 'İçe aktarılanlar', icons: loose })
  return sets
}
