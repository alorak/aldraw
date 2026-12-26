// tldraw 5.x çizim segmentlerinin "path" alanı: ilk nokta 3 adet Float32 (x, y, basınç),
// sonraki noktalar bir öncekine göre 3 adet Float16 fark; hepsi little-endian, base64.
// dim=2 olduğunda basınç yazılmaz. Bu dosya biçime göre bağımsız olarak yazılmıştır.
import type { Vec } from './types'

export interface PVec extends Vec {
  z: number
}

const f32 = new Float32Array(1)
const u32 = new Uint32Array(f32.buffer)

function toHalf(v: number): number {
  f32[0] = v
  const x = u32[0]
  const sign = (x >>> 16) & 0x8000
  let exp = ((x >>> 23) & 0xff) - 127 + 15
  let mant = x & 0x7fffff
  if (exp >= 31) return sign | 0x7c00
  if (exp <= 0) {
    if (exp < -10) return sign
    mant = (mant | 0x800000) >> (1 - exp)
    return sign | ((mant + 0x1000) >> 13)
  }
  const h = sign | (exp << 10) | (mant >> 13)
  // yuvarlama
  return mant & 0x1000 ? h + 1 : h
}

function fromHalf(h: number): number {
  const s = h & 0x8000 ? -1 : 1
  const e = (h >> 10) & 0x1f
  const m = h & 0x3ff
  if (e === 0) return s * Math.pow(2, -14) * (m / 1024)
  if (e === 31) return m ? NaN : s * Infinity
  return s * Math.pow(2, e - 15) * (1 + m / 1024)
}

function toB64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}
function fromB64(b64: string): Uint8Array {
  const s = atob(b64)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

export function encodePath(points: PVec[]): string {
  if (!points.length) return ''
  const buf = new Uint8Array(12 + (points.length - 1) * 6)
  const dv = new DataView(buf.buffer)
  dv.setFloat32(0, points[0].x, true)
  dv.setFloat32(4, points[0].y, true)
  dv.setFloat32(8, points[0].z, true)
  // hatanın birikmemesi için farkı, çözüldüğünde elde edilecek konuma göre alıyoruz
  let px = Math.fround(points[0].x)
  let py = Math.fround(points[0].y)
  let pz = Math.fround(points[0].z)
  for (let i = 1; i < points.length; i++) {
    const o = 12 + (i - 1) * 6
    const hx = toHalf(points[i].x - px)
    const hy = toHalf(points[i].y - py)
    const hz = toHalf(points[i].z - pz)
    dv.setUint16(o, hx, true)
    dv.setUint16(o + 2, hy, true)
    dv.setUint16(o + 4, hz, true)
    px += fromHalf(hx)
    py += fromHalf(hy)
    pz += fromHalf(hz)
  }
  return toB64(buf)
}

export function decodePath(b64: string, dim?: number): PVec[] {
  if (!b64) return []
  const bytes = fromB64(b64)
  const dv = new DataView(bytes.buffer)
  const out: PVec[] = []
  if (dim === 2) {
    let x = dv.getFloat32(0, true)
    let y = dv.getFloat32(4, true)
    out.push({ x, y, z: 0.5 })
    for (let o = 8; o + 4 <= bytes.length; o += 4) {
      x += fromHalf(dv.getUint16(o, true))
      y += fromHalf(dv.getUint16(o + 2, true))
      out.push({ x, y, z: 0.5 })
    }
    return out
  }
  let x = dv.getFloat32(0, true)
  let y = dv.getFloat32(4, true)
  let z = dv.getFloat32(8, true)
  out.push({ x, y, z })
  for (let o = 12; o + 6 <= bytes.length; o += 6) {
    x += fromHalf(dv.getUint16(o, true))
    y += fromHalf(dv.getUint16(o + 2, true))
    z += fromHalf(dv.getUint16(o + 4, true))
    out.push({ x, y, z })
  }
  return out
}
