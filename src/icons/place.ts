import type { Editor } from '../model/editor'
import { createGroup, createImage, createImageAsset, createText } from '../model/factory'
import type { ImageAsset, Vec } from '../model/types'
import { iconDataUrl, type IconDef } from './sets'

export const ICON_SIZE = 64

/** İkonu sayfaya resim şekli olarak ekler; aynı ikonun varlığı (asset) tekrar kullanılır */
export function placeIcon(editor: Editor, icon: IconDef, at: Vec, withLabel: boolean) {
  const st = editor.state
  const scale = ICON_SIZE / Math.max(icon.w, icon.h)
  const w = Math.round(icon.w * scale)
  const h = Math.round(icon.h * scale)
  const existing = Object.values(st.records).find((r) => r.typeName === 'asset' && (r.meta as any)?.iconId === icon.id) as ImageAsset | undefined
  const asset = existing ?? createImageAsset(iconDataUrl(icon), icon.w, icon.h, `${icon.name}.svg`, icon.src ? icon.src.slice(5, icon.src.indexOf(';')) : 'image/svg+xml', { iconId: icon.id })
  const x = Math.round(at.x - w / 2)
  const y = Math.round(at.y - h / 2)
  const idx = editor.nextIndex(st.pageId)
  let topId: string
  editor.change((d) => {
    if (!existing) d[asset.id] = asset
    if (withLabel) {
      // ikon ve alt yazısı tek bir grup: birlikte seçilir ve taşınır (.tldr'de "group" şekli)
      const g = createGroup(st.pageId, idx, x, y)
      g.opacity = st.style.opacity
      const img = createImage(g.id, 'a1', 0, 0, w, h, asset.id, icon.name)
      const t = createText(g.id, 'a2', 0, h + 4, icon.name, { ...st.style, size: 's' }, 'middle')
      t.meta = { iconLabel: true }
      d[g.id] = g
      d[img.id] = img
      d[t.id] = t
      topId = g.id
    } else {
      const img = createImage(st.pageId, idx, x, y, w, h, asset.id, icon.name)
      img.opacity = st.style.opacity
      d[img.id] = img
      topId = img.id
    }
  })
  editor.reparentToFrames([topId!])
  editor.set({ selected: [topId!], tool: 'select' })
}

export async function placeImageFile(editor: Editor, file: File, at: Vec) {
  const src = await new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result as string)
    r.onerror = () => rej(r.error)
    r.readAsDataURL(file)
  })
  const size = await new Promise<{ w: number; h: number }>((res) => {
    const img = new Image()
    img.onload = () => res({ w: img.naturalWidth || 200, h: img.naturalHeight || 200 })
    img.onerror = () => res({ w: 200, h: 200 })
    img.src = src
  })
  const scale = Math.min(1, 480 / Math.max(size.w, size.h))
  const w = Math.round(size.w * scale)
  const h = Math.round(size.h * scale)
  const asset = createImageAsset(src, size.w, size.h, file.name, file.type || 'image/png')
  const img = createImage(editor.state.pageId, editor.nextIndex(editor.state.pageId), at.x - w / 2, at.y - h / 2, w, h, asset.id, file.name)
  editor.change((d) => {
    d[asset.id] = asset
    d[img.id] = img
  })
  editor.select([img.id])
}
