import type {
  ArrowBinding,
  ArrowShape,
  FrameShape,
  GeoKind,
  GeoShape,
  ImageAsset,
  ImageShape,
  PageRecord,
  RecordMap,
  TextShape,
  Vec,
} from './types'
import { newAssetId, newBindingId, newPageId, newShapeId, toRichText } from './util'

export interface StyleDefaults {
  color: GeoShape['props']['color']
  fill: GeoShape['props']['fill']
  dash: GeoShape['props']['dash']
  size: GeoShape['props']['size']
  font: GeoShape['props']['font']
  arrowKind: ArrowShape['props']['kind']
  arrowheadStart: ArrowShape['props']['arrowheadStart']
  arrowheadEnd: ArrowShape['props']['arrowheadEnd']
}

export const DEFAULT_STYLE: StyleDefaults = {
  color: 'black',
  fill: 'none',
  dash: 'solid',
  size: 's',
  font: 'sans',
  arrowKind: 'arc',
  arrowheadStart: 'none',
  arrowheadEnd: 'arrow',
}

const base = (parentId: string, index: string, x: number, y: number) => ({
  id: newShapeId(),
  typeName: 'shape' as const,
  x,
  y,
  rotation: 0,
  index,
  parentId,
  isLocked: false,
  opacity: 1,
  meta: {},
})

export function createGeo(parentId: string, index: string, x: number, y: number, w: number, h: number, geo: GeoKind, s: StyleDefaults): GeoShape {
  return {
    ...base(parentId, index, x, y),
    type: 'geo',
    props: {
      geo,
      dash: s.dash,
      url: '',
      w,
      h,
      growY: 0,
      scale: 1,
      flipX: false,
      flipY: false,
      labelColor: 'black',
      color: s.color,
      fill: s.fill,
      size: s.size,
      font: s.font,
      align: 'middle',
      verticalAlign: 'middle',
      richText: toRichText(''),
    },
  }
}

export function createText(parentId: string, index: string, x: number, y: number, text: string, s: StyleDefaults, align: TextShape['props']['textAlign'] = 'start'): TextShape {
  return {
    ...base(parentId, index, x, y),
    type: 'text',
    props: { color: s.color, size: s.size, font: s.font, textAlign: align, w: 8, richText: toRichText(text), scale: 1, autoSize: true },
  }
}

export function createArrow(parentId: string, index: string, start: Vec, end: Vec, s: StyleDefaults): ArrowShape {
  return {
    ...base(parentId, index, start.x, start.y),
    type: 'arrow',
    props: {
      kind: s.arrowKind,
      labelColor: 'black',
      color: s.color,
      fill: 'none',
      dash: s.dash,
      size: s.size,
      arrowheadStart: s.arrowheadStart,
      arrowheadEnd: s.arrowheadEnd,
      font: s.font,
      start: { x: 0, y: 0 },
      end: { x: end.x - start.x, y: end.y - start.y },
      bend: 0,
      richText: toRichText(''),
      labelPosition: 0.5,
      scale: 1,
      elbowMidPoint: 0.5,
    },
  }
}

export function createImage(parentId: string, index: string, x: number, y: number, w: number, h: number, assetId: string, altText = ''): ImageShape {
  return {
    ...base(parentId, index, x, y),
    type: 'image',
    props: { w, h, playing: true, url: '', assetId, crop: null, flipX: false, flipY: false, altText },
  }
}

export function createFrame(parentId: string, index: string, x: number, y: number, w: number, h: number, name: string, color: FrameShape['props']['color'] = 'black'): FrameShape {
  return { ...base(parentId, index, x, y), type: 'frame', props: { w, h, name, color } }
}

export function createImageAsset(src: string, w: number, h: number, name: string, mimeType: string, meta: Record<string, unknown> = {}): ImageAsset {
  return {
    id: newAssetId(),
    typeName: 'asset',
    type: 'image',
    props: { w, h, name, isAnimated: false, mimeType, src, fileSize: src.length },
    meta,
  }
}

export function createBinding(arrowId: string, targetId: string, terminal: 'start' | 'end', anchor: Vec = { x: 0.5, y: 0.5 }, isPrecise = false): ArrowBinding {
  return {
    id: newBindingId(),
    typeName: 'binding',
    type: 'arrow',
    fromId: arrowId,
    toId: targetId,
    props: { terminal, normalizedAnchor: anchor, isExact: false, isPrecise, snap: 'none' },
    meta: {},
  }
}

export function createEmptyDoc(): { records: RecordMap; pageId: string } {
  const pageId = newPageId()
  const page: PageRecord = { id: pageId, typeName: 'page', name: 'Sayfa 1', index: 'a1', meta: {} }
  return {
    pageId,
    records: {
      'document:document': { id: 'document:document', typeName: 'document', gridSize: 10, name: '', meta: {} },
      [pageId]: page,
    },
  }
}

import { encodePath, type PVec } from './b64points'
import type { AnyShape } from './types'

export function createDraw(parentId: string, index: string, x: number, y: number, points: PVec[], s: StyleDefaults, kind: 'draw' | 'highlight'): AnyShape {
  const segments = [{ type: 'free', path: encodePath(points) }]
  const props =
    kind === 'draw'
      ? { color: s.color, fill: 'none', dash: 'draw', size: s.size, segments, isComplete: true, isClosed: false, isPen: false, scale: 1, scaleX: 1, scaleY: 1 }
      : { color: s.color, size: s.size, segments, isComplete: true, isPen: false, scale: 1, scaleX: 1, scaleY: 1 }
  return { ...base(parentId, index, x, y), type: kind, props }
}

export function createLine(parentId: string, index: string, x: number, y: number, end: Vec, s: StyleDefaults): AnyShape {
  return {
    ...base(parentId, index, x, y),
    type: 'line',
    props: {
      color: s.color,
      dash: s.dash,
      size: s.size,
      spline: 'line',
      points: {
        a1: { id: 'a1', index: 'a1', x: 0, y: 0 },
        a2: { id: 'a2', index: 'a2', x: end.x, y: end.y },
      },
      scale: 1,
    },
  }
}

export function createGroup(parentId: string, index: string, x: number, y: number): AnyShape {
  return { ...base(parentId, index, x, y), type: 'group', props: {} }
}
