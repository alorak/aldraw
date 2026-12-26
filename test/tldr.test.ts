// Üretilen .tldr dosyasını tldraw 5.7 şemasıyla (@tldraw/tlschema, MIT; yalnızca test bağımlılığı) doğrular.
import { describe, expect, it } from 'vitest'
import { b64Vecs, createTLSchema } from '@tldraw/tlschema'
import { Editor } from '../src/model/editor'
import { createArrow, createBinding, createDraw, createFrame, createGeo, createImage, createImageAsset, createLine, createText, DEFAULT_STYLE } from '../src/model/factory'
import { encodePath, decodePath } from '../src/model/b64points'
import { parseTldr, serializeTldr } from '../src/model/tldr'
import { TLDR_SCHEMA } from '../src/model/schema'
import { keyAfter, sequentialKeys, toRichText } from '../src/model/util'
import { pageBox } from '../src/model/geometry'

function buildDoc() {
  const ed = new Editor()
  const page = ed.state.pageId
  const s = { ...DEFAULT_STYLE }
  const frame = createFrame(page, 'a1', -50, -50, 600, 400, 'DMZ', 'blue')
  const a = createGeo(page, 'a2', 0, 0, 120, 80, 'rectangle', s)
  a.props.richText = toRichText('Sunucu\nikinci satır')
  const b = createGeo(frame.id, 'a1', 300, 100, 140, 80, 'cloud', { ...s, fill: 'pattern', color: 'blue' })
  const t = createText(page, 'a3', 10, 200, 'Merhaba', s)
  const asset = createImageAsset('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=', 64, 64, 'router.svg', 'image/svg+xml', { iconId: 'x' })
  const img = createImage(page, 'a4', 400, 300, 64, 64, asset.id, 'router')
  const arrow = createArrow(page, 'a5', { x: 0, y: 0 }, { x: 100, y: 100 }, { ...s, arrowKind: 'elbow' })
  arrow.props.richText = toRichText('10 Gbps')
  const draw = createDraw(page, 'a6', 5, 5, [{ x: 0, y: 0, z: 0.5 }, { x: 10.25, y: 3.5, z: 0.5 }, { x: 22, y: 9, z: 0.6 }], s, 'draw')
  const hl = createDraw(page, 'a7', 5, 5, [{ x: 0, y: 0, z: 0.5 }, { x: 40, y: 0, z: 0.5 }], { ...s, color: 'yellow' }, 'highlight')
  const line = createLine(page, 'a8', 0, 300, { x: 200, y: 10 }, s)
  const b1 = createBinding(arrow.id, a.id, 'start')
  const b2 = createBinding(arrow.id, b.id, 'end')
  ed.change((d) => {
    for (const r of [frame, a, b, t, asset, img, arrow, draw, hl, line, b1, b2]) d[r.id] = r
  })
  return ed
}

describe('.tldr uyumluluğu', () => {
  it('her kayıt tldraw 5.7 şemasından geçer', () => {
    const ed = buildDoc()
    const file = serializeTldr(ed.state.records)
    const schema = createTLSchema()
    expect(file.schema).toEqual(schema.serialize())
    for (const r of file.records) {
      const type = (schema.types as any)[r.typeName]
      expect(type, r.typeName).toBeTruthy()
      expect(() => type.validate(r), `${r.typeName} ${(r as any).type ?? ''}`).not.toThrow()
    }
  })

  it('şema geçişi hatasız çalışır ve dosya geri okunur', () => {
    const ed = buildDoc()
    const file = JSON.parse(JSON.stringify(serializeTldr(ed.state.records)))
    const schema = createTLSchema()
    const store = Object.fromEntries(file.records.map((r: any) => [r.id, r]))
    const res = schema.migrateStoreSnapshot({ store, schema: file.schema })
    expect(res.type).toBe('success')
    const back = parseTldr(JSON.stringify(file))
    expect(Object.keys(back.records).length).toBe(file.records.length)
  })

  it('bağlı ok hedeflerine göre konumlanır', () => {
    const ed = buildDoc()
    const arrow = Object.values(ed.state.records).find((r: any) => r.type === 'arrow') as any
    const target = Object.values(ed.state.records).find((r: any) => r.type === 'geo' && r.props.geo === 'rectangle') as any
    const box = pageBox(ed.state.records, target)
    // elbow ok, kaynak dikdörtgenin sağ kenarından çıkar
    expect(arrow.x).toBeCloseTo(box.x + box.w + 2, 5)
    expect(arrow.meta.elbowAxis).toBe('x')
    // hedef taşınınca ok da güncellenir
    ed.translate([target.id], -40, 0)
    const moved = ed.state.records[arrow.id] as any
    expect(moved.x).toBeCloseTo(arrow.x - 40, 5)
  })

  it('daha eski şema dosyasındaki düz metni zengin metne çevirir', () => {
    const old = {
      tldrawFileFormatVersion: 1,
      schema: { schemaVersion: 2, sequences: { ...TLDR_SCHEMA.sequences, 'com.tldraw.shape.geo': 8 } },
      records: [
        { id: 'document:document', typeName: 'document', gridSize: 10, name: '', meta: {} },
        { id: 'page:p', typeName: 'page', name: 'P', index: 'a1', meta: {} },
        { id: 'shape:g', typeName: 'shape', type: 'geo', x: 0, y: 0, rotation: 0, index: 'a1', parentId: 'page:p', isLocked: false, opacity: 1, meta: {}, props: { geo: 'rectangle', w: 10, h: 10, text: 'eski' } },
      ],
    }
    const r = parseTldr(JSON.stringify(old))
    expect((r.records['shape:g'] as any).props.richText.content[0].content[0].text).toBe('eski')
  })
})

describe('çizim yolu kodlaması', () => {
  it('tldraw çözücüsüyle aynı noktaları verir', () => {
    const pts = Array.from({ length: 50 }, (_, i) => ({ x: 100 + i * 3.3, y: 50 + Math.sin(i) * 20, z: 0.5 }))
    const enc = encodePath(pts)
    const theirs = b64Vecs.decodePoints(enc)
    const ours = decodePath(enc)
    expect(theirs.length).toBe(pts.length)
    theirs.forEach((p, i) => {
      expect(ours[i].x).toBeCloseTo(p.x, 6)
      expect(ours[i].y).toBeCloseTo(p.y, 6)
      expect(p.x).toBeCloseTo(pts[i].x, 1)
      expect(p.y).toBeCloseTo(pts[i].y, 1)
    })
    const theirsEnc = b64Vecs.encodePoints(pts)
    decodePath(theirsEnc).forEach((p, i) => expect(p.x).toBeCloseTo(pts[i].x, 1))
  })
})

describe('sıra anahtarları', () => {
  it('artan ve geçerli', () => {
    const keys = sequentialKeys(200)
    expect([...keys].sort()).toEqual(keys)
    expect(keyAfter('az')).toBe('b10')
    expect(keyAfter('a1V')).toBe('a2')
  })
})

import { placeIcon } from '../src/icons/place'

describe('ikon grubu', () => {
  const icon = { id: 'test:router', name: 'Router', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10"/>', w: 10, h: 10 }
  it('ikon ve alt yazı tek grup olarak eklenir, taşınınca birlikte gider ve şemadan geçer', () => {
    const ed = new Editor()
    placeIcon(ed, icon, { x: 100, y: 100 }, true)
    const [gid] = ed.state.selected
    const g = ed.state.records[gid] as any
    expect(g.type).toBe('group')
    const kids = Object.values(ed.state.records).filter((r: any) => r.parentId === gid) as any[]
    expect(kids.map((k) => k.type).sort()).toEqual(['image', 'text'])
    const label = kids.find((k) => k.type === 'text')
    const img = kids.find((k) => k.type === 'image')
    // alt yazı ikonun altında ortalı
    const lw = pageBox(ed.state.records, label).w
    expect(label.x + lw / 2).toBeCloseTo(img.x + img.props.w / 2, 3)
    // tıklama grubu seçer
    expect(ed.hitTest({ x: 100, y: 100 })?.id).toBe(gid)
    const labelX = pageBox(ed.state.records, label).x
    ed.translate([gid], 50, 0)
    expect((ed.state.records[gid] as any).x).toBe(g.x + 50)
    expect(pageBox(ed.state.records, ed.state.records[label.id] as any).x).toBeCloseTo(labelX + 50, 3)
    const schema = createTLSchema()
    for (const r of serializeTldr(ed.state.records).records) expect(() => (schema.types as any)[r.typeName].validate(r)).not.toThrow()
  })

  it('grup çözülünce şekiller sayfaya yerinde döner', () => {
    const ed = new Editor()
    placeIcon(ed, icon, { x: 100, y: 100 }, true)
    const [gid] = ed.state.selected
    const before = Object.values(ed.state.records).filter((r: any) => r.parentId === gid).map((k: any) => pageBox(ed.state.records, k))
    ed.ungroup([gid])
    expect(ed.state.records[gid]).toBeUndefined()
    const after = ed.state.selected.map((id) => pageBox(ed.state.records, ed.state.records[id] as any))
    expect(after.map((b) => Math.round(b.x)).sort()).toEqual(before.map((b) => Math.round(b.x)).sort())
    ed.group(ed.state.selected)
    expect((ed.state.records[ed.state.selected[0]] as any).type).toBe('group')
  })
})
