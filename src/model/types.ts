// .tldr (tldraw 5.7 şeması) ile uyumlu kayıt tipleri. Sadece bu uygulamanın kullandığı alanlar tiplenmiştir;
// tanımadığımız kayıtlar ve alanlar olduğu gibi korunur.

export type JsonObject = Record<string, unknown>
export interface Vec {
  x: number
  y: number
}

export type ColorName =
  | 'black'
  | 'grey'
  | 'light-violet'
  | 'violet'
  | 'blue'
  | 'light-blue'
  | 'yellow'
  | 'orange'
  | 'green'
  | 'light-green'
  | 'light-red'
  | 'red'
  | 'white'
export type FillStyle = 'none' | 'semi' | 'solid' | 'pattern' | 'fill' | 'lined-fill'
export type DashStyle = 'draw' | 'solid' | 'dashed' | 'dotted' | 'none'
export type SizeStyle = 's' | 'm' | 'l' | 'xl'
export type FontStyle = 'draw' | 'sans' | 'serif' | 'mono'
export type HAlign = 'start' | 'middle' | 'end' | 'start-legacy' | 'end-legacy' | 'middle-legacy'
export type VAlign = 'start' | 'middle' | 'end'
export type GeoKind =
  | 'cloud'
  | 'rectangle'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'star'
  | 'rhombus'
  | 'rhombus-2'
  | 'oval'
  | 'trapezoid'
  | 'arrow-right'
  | 'arrow-left'
  | 'arrow-up'
  | 'arrow-down'
  | 'x-box'
  | 'check-box'
  | 'heart'
export type Arrowhead = 'arrow' | 'triangle' | 'square' | 'dot' | 'pipe' | 'diamond' | 'inverted' | 'bar' | 'none'

export interface RichText {
  type: string
  content: unknown[]
  attrs?: unknown
}

export interface BaseRecord {
  id: string
  typeName: string
  meta?: JsonObject
  [key: string]: unknown
}

export interface ShapeRecord<T extends string = string, P = JsonObject> extends BaseRecord {
  typeName: 'shape'
  type: T
  x: number
  y: number
  rotation: number
  index: string
  parentId: string
  isLocked: boolean
  opacity: number
  props: P
  meta: JsonObject
}

export interface GeoProps {
  geo: GeoKind
  dash: DashStyle
  url: string
  w: number
  h: number
  growY: number
  scale: number
  flipX: boolean
  flipY: boolean
  labelColor: ColorName
  color: ColorName
  fill: FillStyle
  size: SizeStyle
  font: FontStyle
  align: HAlign
  verticalAlign: VAlign
  richText: RichText
}

export interface TextProps {
  color: ColorName
  size: SizeStyle
  font: FontStyle
  textAlign: 'start' | 'middle' | 'end'
  w: number
  richText: RichText
  scale: number
  autoSize: boolean
}

export interface ArrowProps {
  kind: 'arc' | 'elbow'
  labelColor: ColorName
  color: ColorName
  fill: FillStyle
  dash: DashStyle
  size: SizeStyle
  arrowheadStart: Arrowhead
  arrowheadEnd: Arrowhead
  font: FontStyle
  start: Vec
  end: Vec
  bend: number
  richText: RichText
  labelPosition: number
  scale: number
  elbowMidPoint: number
}

export interface ImageProps {
  w: number
  h: number
  playing: boolean
  url: string
  assetId: string | null
  crop: unknown
  flipX: boolean
  flipY: boolean
  altText: string
}

export interface FrameProps {
  w: number
  h: number
  name: string
  color: ColorName
}

export type GeoShape = ShapeRecord<'geo', GeoProps>
export type TextShape = ShapeRecord<'text', TextProps>
export type ArrowShape = ShapeRecord<'arrow', ArrowProps>
export type ImageShape = ShapeRecord<'image', ImageProps>
export type FrameShape = ShapeRecord<'frame', FrameProps>
export type AnyShape = ShapeRecord<string, any>

export interface ArrowBinding extends BaseRecord {
  typeName: 'binding'
  type: 'arrow'
  fromId: string
  toId: string
  props: {
    terminal: 'start' | 'end'
    normalizedAnchor: Vec
    isExact: boolean
    isPrecise: boolean
    snap: 'center' | 'edge-point' | 'edge' | 'none'
  }
  meta: JsonObject
}

export interface ImageAsset extends BaseRecord {
  typeName: 'asset'
  type: 'image'
  props: {
    w: number
    h: number
    name: string
    isAnimated: boolean
    mimeType: string | null
    src: string | null
    fileSize?: number
  }
  meta: JsonObject
}

export interface PageRecord extends BaseRecord {
  typeName: 'page'
  name: string
  index: string
  meta: JsonObject
}

export type RecordMap = Record<string, BaseRecord>

export interface Camera {
  x: number
  y: number
  z: number
}

export type ToolId = 'select' | 'hand' | 'geo' | 'text' | 'arrow' | 'frame'
