// Canvas 2D renderer for AppleGeese on top of Blood's ui.web frame planes.
//
// Blood's stock web renderer paints only quads and text runs; this renderer also paints
// `tris` and `strokes` produced by `View.canvas`, interleaved with quads and labels in
// Blood's exact (layer, draw band, primitive rank) order.
import { STRIDE, QUAD, QUAD_OVERLAY, NO_CLIP } from './abi.js'
import { decodeHalf, drawQuads2d, labels } from './render.js'

const STROKE_OVERLAY = QUAD_OVERLAY // 4
const CAP_ROUND = 1
const CAP_DASH = 16
const STROKE_LINE = 0
const STROKE_BEZIER = 1
const STROKE_ARC = 2

function linToSrgbByte(c) {
  if (!(c > 0)) return 0
  if (c >= 1) return 255
  const s = c < 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
  return Math.min(255, Math.max(0, Math.round(255 * s)))
}

function inkCss(d, off) {
  const rawA = decodeHalf(d.getUint16(off + 6, true))
  if (!(rawA > 0) || !Number.isFinite(rawA)) return 'transparent'
  const a = Math.min(1, rawA)
  const r = linToSrgbByte(decodeHalf(d.getUint16(off, true)) / rawA)
  const g = linToSrgbByte(decodeHalf(d.getUint16(off + 2, true)) / rawA)
  const b = linToSrgbByte(decodeHalf(d.getUint16(off + 4, true)) / rawA)
  return `rgba(${r},${g},${b},${a})`
}

function halfNonNeg(d, off) {
  const v = decodeHalf(d.getUint16(off, true))
  return Number.isFinite(v) && v > 0 ? v : 0
}

function clipForItem(ctx, frame, clipIx, hasFlag, flagWord, flagBit) {
  if (hasFlag && !(flagWord & flagBit)) return
  if (clipIx === NO_CLIP || !(clipIx < frame.clipCount)) return
  const d = new DataView(frame.clips.buffer, frame.clips.byteOffset + clipIx * STRIDE.clip, STRIDE.clip)
  const x = d.getFloat32(0, true), y = d.getFloat32(4, true)
  const w = d.getFloat32(8, true), h = d.getFloat32(12, true)
  if (!(w > 0 && h > 0)) return
  const r0 = halfNonNeg(d, 16), r1 = halfNonNeg(d, 20), r2 = halfNonNeg(d, 24), r3 = halfNonNeg(d, 28)
  ctx.beginPath()
  if (r0 || r1 || r2 || r3) ctx.roundRect(x, y, w, h, [r0, r1, r2, r3])
  else ctx.rect(x, y, w, h)
  ctx.clip()
}

function drawTris(ctx, frame, width, height, scale, wantOverlay, band) {
  const count = frame.triCount || 0
  if (!count) return
  const d = new DataView(frame.tris.buffer, frame.tris.byteOffset, count * STRIDE.tri)
  ctx.save()
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  try {
    for (let i = 0; i < count; i++) {
      const p = i * STRIDE.tri
      const metaFlags = d.getUint32(p + 52, true)
      if (((metaFlags & QUAD_OVERLAY) !== 0) !== wantOverlay) continue
      if (((metaFlags & 0xff00) >>> 8) !== band) continue
      const ax = d.getFloat32(p, true), ay = d.getFloat32(p + 4, true)
      const bx = d.getFloat32(p + 8, true), by = d.getFloat32(p + 12, true)
      const cx = d.getFloat32(p + 16, true), cy = d.getFloat32(p + 20, true)
      if (!Number.isFinite(ax + ay + bx + by + cx + cy)) continue
      ctx.save()
      try {
        const clipIx = d.getUint32(p + 48, true)
        if (clipIx !== NO_CLIP && clipIx < frame.clipCount) {
          clipForItem(ctx, frame, clipIx, false, 0, 0)
          ctx.beginPath()
          ctx.moveTo(ax, ay)
          ctx.lineTo(bx, by)
          ctx.lineTo(cx, cy)
          ctx.closePath()
        } else {
          ctx.beginPath()
          ctx.moveTo(ax, ay)
          ctx.lineTo(bx, by)
          ctx.lineTo(cx, cy)
          ctx.closePath()
        }
        ctx.fillStyle = inkCss(d, p + 24)
        ctx.fill()
      } finally {
        ctx.restore()
      }
    }
  } finally {
    ctx.restore()
  }
}

function drawStrokes(ctx, frame, width, height, scale, wantOverlay, band) {
  const count = frame.strokes ? Math.floor(frame.strokes.byteLength / STRIDE.stroke) : 0
  if (!count) return
  const d = new DataView(frame.strokes.buffer, frame.strokes.byteOffset, count * STRIDE.stroke)
  ctx.save()
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.lineJoin = 'round'
  try {
    for (let i = 0; i < count; i++) {
      const p = i * STRIDE.stroke
      const caps = d.getUint32(p + 56, true)
      if (((caps & STROKE_OVERLAY) !== 0) !== wantOverlay) continue
      if (((caps & 0xff00) >>> 8) !== band) continue
      const widthPt = d.getFloat32(p + 24, true) * 2
      const lenPt = d.getFloat32(p + 28, true)
      const s0 = decodeHalf(d.getUint16(p + 32, true))
      const s1 = decodeHalf(d.getUint16(p + 34, true))
      const dashPeriod = decodeHalf(d.getUint16(p + 38, true))
      const ink = inkCss(d, p + 40)
      if (!(widthPt > 0.05) || !(s1 > s0) || ink === 'transparent') continue

      ctx.save()
      try {
        ctx.beginPath()
        ctx.lineWidth = widthPt
        ctx.lineCap = (caps & CAP_ROUND) ? 'round' : 'butt'
        ctx.strokeStyle = ink

        const kind = d.getUint32(p + 60, true)
        if (kind === STROKE_ARC) {
          const cx = d.getFloat32(p, true), cy = d.getFloat32(p + 4, true)
          const a0 = d.getFloat32(p + 8, true), a1 = d.getFloat32(p + 12, true)
          const r = d.getFloat32(p + 16, true)
          if (!Number.isFinite(cx + cy + a0 + a1 + r) || !(r >= 0)) { ctx.restore(); continue }
          const start = a0 + (a1 - a0) * s0
          const end = a0 + (a1 - a0) * s1
          ctx.arc(cx, cy, r, start, end, end < start)
          ctx.stroke()
        } else {
          const x0 = d.getFloat32(p, true), y0 = d.getFloat32(p + 4, true)
          const qx = d.getFloat32(p + 8, true), qy = d.getFloat32(p + 12, true)
          const x1 = d.getFloat32(p + 16, true), y1 = d.getFloat32(p + 20, true)
          if (!Number.isFinite(x0 + y0 + qx + qy + x1 + y1)) { ctx.restore(); continue }
          ctx.moveTo(x0, y0)
          if (kind === STROKE_BEZIER) ctx.quadraticCurveTo(qx, qy, x1, y1)
          else ctx.lineTo(x1, y1)

          const len = Number.isFinite(lenPt) && lenPt > 0 ? lenPt : Math.max(1, Math.hypot(x1 - x0, y1 - y0))
          if ((caps & CAP_DASH) && dashPeriod > 0.05) {
            const duty = Math.min(1, Math.max(0.01, (d.getUint32(p + 52, true) & 0xff) / 255))
            ctx.setLineDash([dashPeriod * duty, dashPeriod * (1 - duty)])
            ctx.lineDashOffset = -len * s0
          } else if (s0 > 0.0005 || s1 < 0.9995) {
            ctx.setLineDash([len * (s1 - s0), len * 4 + 64])
            ctx.lineDashOffset = -len * s0
          }
          ctx.stroke()
        }
      } finally {
        ctx.restore()
      }
    }
  } finally {
    ctx.restore()
  }
}

function layerMaxBand(frame, wantOverlay) {
  let maxBand = 0
  const qn = frame.count || 0
  if (qn) {
    const qd = new DataView(frame.quads.buffer, frame.quads.byteOffset, qn * STRIDE.quad)
    for (let i = 0; i < qn; i++) {
      const flags = qd.getUint32(i * STRIDE.quad + QUAD.flags, true)
      if (((flags & QUAD_OVERLAY) !== 0) !== wantOverlay) continue
      const b = (flags & 0xff00) >>> 8
      if (b > maxBand) maxBand = b
    }
  }
  const sn = frame.strokes ? Math.floor(frame.strokes.byteLength / STRIDE.stroke) : 0
  if (sn) {
    const sd = new DataView(frame.strokes.buffer, frame.strokes.byteOffset, sn * STRIDE.stroke)
    for (let i = 0; i < sn; i++) {
      const caps = sd.getUint32(i * STRIDE.stroke + 56, true)
      if (((caps & STROKE_OVERLAY) !== 0) !== wantOverlay) continue
      const b = (caps & 0xff00) >>> 8
      if (b > maxBand) maxBand = b
    }
  }
  const tn = frame.triCount || 0
  if (tn) {
    const td = new DataView(frame.tris.buffer, frame.tris.byteOffset, tn * STRIDE.tri)
    for (let i = 0; i < tn; i++) {
      const flags = td.getUint32(i * STRIDE.tri + 52, true)
      if (((flags & QUAD_OVERLAY) !== 0) !== wantOverlay) continue
      const b = (flags & 0xff00) >>> 8
      if (b > maxBand) maxBand = b
    }
  }
  for (const r of frame.runs || []) {
    if (!!r.overlay !== wantOverlay || !(r.w > 0 && r.h > 0)) continue
    const b = r.band || 0
    if (b > maxBand) maxBand = b
  }
  return Math.min(255, maxBand)
}

export async function renderer(back) {
  const ctx = back.getContext('2d', { alpha: true })
  if (!ctx) throw Error('Canvas 2D context unavailable')
  let destroyed = false

  const draw = (frame, w, h, scale) => {
    if (destroyed || !(w > 0 && h > 0)) return false
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, back.width || Math.round(w * scale), back.height || Math.round(h * scale))

    for (const wantOverlay of [false, true]) {
      const layer = wantOverlay ? 'overlay' : 'base'
      const maxBand = layerMaxBand(frame, wantOverlay)
      for (let b = 0; b <= maxBand; b++) {
        drawQuads2d(ctx, frame, w, h, scale, layer, false, b)
        drawTris(ctx, frame, w, h, scale, wantOverlay, b)
        drawStrokes(ctx, frame, w, h, scale, wantOverlay, b)
        labels(ctx, frame.runs, w, h, scale, layer, false, b)
      }
    }
    return false
  }
  const destroy = () => { destroyed = true }
  return ['Canvas 2D', draw, destroy]
}
