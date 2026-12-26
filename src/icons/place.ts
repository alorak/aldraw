import type { Editor } from '../model/editor'
import { createImage, createImageAsset, createText } from '../model/factory'
import type { ImageAsset, Vec } from '../model/types'
import { measureLine } from '../model/text'
import { TEXT_FONT_SIZE } from '../model/styles'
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
  const img = createImage(st.pageId, idx, x, y, w, h, asset.id, icon.name)
  img.opacity = st.style.opacity
  const ids = [img.id]
  editor.change((d) => {
    if (!existing) d[asset.id] = asset
    d[img.id] = img
    if (withLabel) {
      const t = createText(st.pageId, editor.nextIndex(st.pageId) + 'V', 0, y + h + 4, icon.name, { ...st.style, size: 's' }, 'middle')
      // metni ikonun altına ortala
      t.x = Math.round(at.x - (measureLine(icon.name, TEXT_FONT_SIZE.s, t.props.font) + 4) / 2)
      d[t.id] = t
      ids.push(t.id)
    }
  })
  editor.reparentToFrames(ids)
  editor.set({ selected: ids, tool: 'select' })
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
