import { isShape, pageBox, boxUnion, childrenOf, type Box } from '../model/geometry'
import type { RecordMap } from '../model/types'
import { PatternDefs, ShapeTree } from '../canvas/shapes'
import { serializeTldr } from '../model/tldr'

export function download(name: string, data: Blob | string, type = 'application/octet-stream') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportTldr(records: RecordMap): string {
  return JSON.stringify(serializeTldr(records), null, 1)
}

/** Seçili şekilleri (ya da boşsa tüm sayfayı) SVG metnine çevirir */
export async function exportSvg(records: RecordMap, pageId: string, ids: string[], opts: { background?: boolean; padding?: number } = {}): Promise<{ svg: string; box: Box } | null> {
  const { renderToStaticMarkup } = await import('react-dom/server')
  const roots = ids.length ? ids.map((id) => records[id]).filter(isShape) : childrenOf(records, pageId)
  const box = boxUnion(roots.map((s) => pageBox(records, s)))
  if (!box) return null
  const pad = opts.padding ?? 24
  // ok etiketleri ve bölge başlıkları için biraz pay
  const vb = { x: box.x - pad, y: box.y - pad - 20, w: box.w + pad * 2, h: box.h + pad * 2 + 20 }
  const markup = renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={Math.ceil(vb.w)} height={Math.ceil(vb.h)} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}>
      <PatternDefs />
      {opts.background !== false && <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="#ffffff" />}
      {roots.map((s) => {
        // iç içe bir şekil seçildiyse sayfa koordinatına taşı
        const parent = records[s.parentId]
        if (isShape(parent)) {
          const b = pageBox(records, s)
          const lb = pageBox(records, { ...s, parentId: pageId })
          return <ShapeTree key={s.id} shape={{ ...s, parentId: pageId, x: s.x + b.x - lb.x, y: s.y + b.y - lb.y }} ctx={{ records, forExport: true }} />
        }
        return <ShapeTree key={s.id} shape={s} ctx={{ records, forExport: true }} />
      })}
    </svg>,
  )
  return { svg: markup, box: vb }
}

export async function exportPng(records: RecordMap, pageId: string, ids: string[], scale = 2): Promise<Blob | null> {
  const res = await exportSvg(records, pageId, ids)
  if (!res) return null
  const img = new Image()
  const url = URL.createObjectURL(new Blob([res.svg], { type: 'image/svg+xml' }))
  try {
    await new Promise<void>((ok, fail) => {
      img.onload = () => ok()
      img.onerror = () => fail(new Error('SVG yüklenemedi'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(res.box.w * scale)
    canvas.height = Math.ceil(res.box.h * scale)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise((ok) => canvas.toBlob((b) => ok(b), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}
