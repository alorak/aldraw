import { TLDR_FILE_FORMAT_VERSION, TLDR_SCHEMA } from './schema'
import type { BaseRecord, RecordMap } from './types'
import { toRichText } from './util'

export interface TldrFile {
  tldrawFileFormatVersion: number
  schema: { schemaVersion: number; sequences: Record<string, number> }
  records: BaseRecord[]
}

// Oturuma ait (dosyaya yazılmayan) kayıt türleri
const SESSION_TYPES = new Set(['instance', 'instance_page_state', 'camera', 'pointer', 'instance_presence'])

export function serializeTldr(records: RecordMap): TldrFile {
  const out = Object.values(records).filter((r) => !SESSION_TYPES.has(r.typeName))
  return {
    tldrawFileFormatVersion: TLDR_FILE_FORMAT_VERSION,
    schema: TLDR_SCHEMA,
    records: out,
  }
}

export interface ParseResult {
  records: RecordMap
  pageId: string
  warnings: string[]
}

// Eski sürüm dosyalarda eksik kalabilecek alanlara varsayılan değer verir.
const SHAPE_DEFAULTS: Record<string, Record<string, unknown>> = {
  geo: { geo: 'rectangle', dash: 'draw', url: '', growY: 0, scale: 1, flipX: false, flipY: false, labelColor: 'black', color: 'black', fill: 'none', size: 'm', font: 'draw', align: 'middle', verticalAlign: 'middle' },
  text: { color: 'black', size: 'm', font: 'draw', textAlign: 'start', w: 8, scale: 1, autoSize: true },
  arrow: { kind: 'arc', labelColor: 'black', color: 'black', fill: 'none', dash: 'draw', size: 'm', arrowheadStart: 'none', arrowheadEnd: 'arrow', font: 'draw', bend: 0, labelPosition: 0.5, scale: 1, elbowMidPoint: 0.5 },
  image: { playing: true, url: '', crop: null, flipX: false, flipY: false, altText: '' },
  frame: { name: '', color: 'black' },
  note: { color: 'black', labelColor: 'black', size: 'm', font: 'draw', fontSizeAdjustment: 0, align: 'middle', verticalAlign: 'middle', growY: 0, url: '', scale: 1 },
}

function normalizeShape(r: any) {
  r.rotation ??= 0
  r.isLocked ??= false
  r.opacity ??= 1
  r.meta ??= {}
  r.props ??= {}
  const d = SHAPE_DEFAULTS[r.type]
  if (d) for (const [k, v] of Object.entries(d)) if (r.props[k] === undefined) r.props[k] = v
  // eski sürümlerde düz "text" alanı vardı
  if (['geo', 'text', 'arrow', 'note'].includes(r.type) && !r.props.richText) {
    r.props.richText = toRichText(typeof r.props.text === 'string' ? r.props.text : '')
    delete r.props.text
  }
}

export function parseTldr(json: string): ParseResult {
  const data = JSON.parse(json)
  if (!data || !Array.isArray(data.records)) throw new Error('Geçerli bir .tldr dosyası değil')
  const warnings: string[] = []
  const seq: Record<string, number> = data.schema?.sequences ?? {}
  const newer = Object.entries(seq).filter(([k, v]) => TLDR_SCHEMA.sequences[k] !== undefined && v > TLDR_SCHEMA.sequences[k])
  if (newer.length) warnings.push('Dosya daha yeni bir sürümle kaydedilmiş; bazı alanlar tanınmayabilir.')
  const records: RecordMap = {}
  for (const raw of data.records as any[]) {
    if (!raw || typeof raw.id !== 'string' || typeof raw.typeName !== 'string') continue
    if (SESSION_TYPES.has(raw.typeName)) continue
    const r = structuredClone(raw)
    if (r.typeName === 'shape') normalizeShape(r)
    records[r.id] = r
  }
  if (!records['document:document']) records['document:document'] = { id: 'document:document', typeName: 'document', gridSize: 10, name: '', meta: {} }
  const pages = Object.values(records).filter((r) => r.typeName === 'page') as any[]
  pages.sort((a, b) => (a.index < b.index ? -1 : 1))
  let pageId = pages[0]?.id
  if (!pageId) {
    pageId = 'page:page'
    records[pageId] = { id: pageId, typeName: 'page', name: 'Sayfa 1', index: 'a1', meta: {} }
  }
  if (pages.length > 1) warnings.push(`Dosyada ${pages.length} sayfa var; ilk sayfa açıldı, diğerleri korunuyor.`)
  return { records, pageId, warnings }
}
