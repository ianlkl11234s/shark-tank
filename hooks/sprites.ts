// The tank's picture: sprites, the world that moves them, and the braille packing.
// Ported from the approved demo (shape `fin`, render `br3`, style `bare`). Pure: no `$`.

import type { TankPhase } from '../types'

/** Dot rows of the dorsal fin breaking the surface, facing right. */
export const FIN = ['.....D......', '.....DD.....', '.....DDD....', '....DDDDD...', '...DDDDDDD..']
/** The little companion (distill / refresh). */
export const MINI = ['.D...', 'DBBBE', 'D.WW.']

/** Style `bare`: transparent water, grey shark, a few surface dots. */
export const BARE = {
  fin: 0x4b5563,
  eye: 0xe5e7eb,
  surface: 0x2f353f,
  sandHi: 0x2c313a,
  mini: 0x5b6370,
  splash: 0x6b7280,
  foam: 0x6b7280,
  pearl: 0xd1d5db,
  buoy: 0x9ca3af,
  lamp: 0xc9a85a,
  lampDim: 0x5a4d2e,
  bottle: 0x7a8a7f,
} as const

/** Terminal default color (bit 24 alone). */
export const DEFAULT_COLOR = 0x01000000
export const BAND_ROWS = 3
export const DOT_ROWS = BAND_ROWS * 4
export const MAX_COLUMNS = 512
const SPLASH_LIFE = 8 // ticks of 120 ms ≈ 1 s
const MAX_PEARLS = 12

export type Scene = {
  phase: TankPhase
  /** context ≥ 70% of the handoff threshold */
  isNear: boolean
  /** distill: how many pearls should lie on the seabed */
  pearls: number
}

type Dot = { x: number; y: number; t: number }
type Mover = { x: number; dir: 1 | -1 }

export type World = {
  tick: number
  main: Mover & { isVisible: boolean }
  mini: (Mover & { y: number }) | null
  splashes: Dot[]
  pearls: number[]
  /** tool calls not yet turned into splashes */
  pendingSplash: number
  lastPhase: TankPhase
}

export const newWorld = (): World => ({
  tick: 0,
  main: { x: 4, dir: 1, isVisible: true },
  mini: null,
  splashes: [],
  pearls: [],
  pendingSplash: 0,
  lastPhase: 'none',
})

const flip = (rows: readonly string[]) => rows.map(r => [...r].reverse().join(''))
const wag = (rows: readonly string[], w: number) =>
  rows.map((r, i) => (i + 1 < rows.length ? rows[i + 1]!.slice(0, w) : '.'.repeat(w)) + r.slice(w))

/** Advances the world one frame (120 ms) for a canvas W×H dots. */
export function stepWorld(w: World, scene: Scene, W: number, H: number): void {
  w.tick += 1
  const m = w.main
  const sw = FIN[0]!.length
  const { phase } = scene
  const entered = phase !== w.lastPhase
  w.lastPhase = phase

  if (phase === 'handoff') {
    m.dir = 1
    m.x += 1
    if (m.x > W + 2) m.isVisible = false
  } else if (phase === 'away') {
    m.isVisible = false
  } else {
    if (phase === 'arrived' && entered) {
      m.x = -sw - 2
      m.dir = 1
    }
    m.isVisible = true
    if (phase !== 'refresh') {
      m.x += m.dir
      if (m.x + sw >= W - 1 && m.dir > 0) m.dir = -1
      if (m.x <= 1 && m.dir < 0) m.dir = 1
    }
  }
  m.x = Math.max(-sw - 6, Math.min(W + 6, m.x))

  // tool calls: a few drops thrown up behind the fin, gone in about a second
  while (w.pendingSplash > 0) {
    w.pendingSplash -= 1
    if (!m.isVisible || w.splashes.length > 24) continue
    const back = m.dir > 0 ? m.x - 1 : m.x + sw
    for (let i = 0; i < 3; i++) w.splashes.push({ x: back - m.dir * (1 + i * 2), y: 3 - (i % 2), t: 0 })
  }
  w.splashes.forEach(s => {
    s.t += 1
    if (s.t % 3 === 0) s.y -= 1
  })
  w.splashes = w.splashes.filter(s => s.t < SPLASH_LIFE && s.y >= 0)

  if (phase === 'distill' || phase === 'refresh') {
    if (!w.mini) w.mini = { x: -6, y: 0, dir: 1 }
    const k = w.mini
    k.x += k.dir
    if (phase === 'distill') {
      if (k.x >= W - 8) k.dir = -1
      if (k.x <= 2 && k.dir < 0) k.dir = 1
      k.y = H - 1 - MINI.length
      const want = Math.min(MAX_PEARLS, Math.max(0, scene.pearls))
      const px = k.x + 2
      if (w.pearls.length < want && px >= 0 && px < W && !w.pearls.some(p => Math.abs(p - px) < 2)) w.pearls.push(px)
    } else {
      k.y = 1
      if (k.x > W + 2) k.x = -6
    }
  } else {
    w.mini = null
  }
  if (phase === 'handoff' || phase === 'arrived' || phase === 'away' || phase === 'refresh') w.pearls = []
}

/** Paints the world into a W×H grid of foreground colors (0 = no dot). */
export function compose(w: World, scene: Scene, W: number, H: number): Uint32Array {
  const fg = new Uint32Array(W * H)
  const set = (x: number, y: number, c: number) => {
    if (x >= 0 && x < W && y >= 0 && y < H) fg[y * W + x] = c
  }
  const sprite = (rows: readonly string[], x0: number, y0: number, colorOf: (ch: string) => number) =>
    rows.forEach((r, dy) => [...r].forEach((ch, dx) => ch !== '.' && set(x0 + dx, y0 + dy, colorOf(ch))))

  for (let x = 0; x < W; x++) {
    if ((x + Math.floor(w.tick / 4)) % 14 === 0) set(x, 0, BARE.surface)
    if (x % 18 === 0) set(x, H - 1, BARE.sandHi)
  }
  w.pearls.forEach(px => set(px, H - 2, BARE.pearl))

  if (scene.isNear && (scene.phase === 'none' || scene.phase === 'distill')) {
    const bx = W - 6
    const isOn = Math.floor(w.tick / 10) % 2 === 0
    set(bx + 1, 0, isOn ? BARE.lamp : BARE.lampDim)
    set(bx, 1, BARE.buoy)
    set(bx + 1, 1, BARE.lampDim)
    set(bx + 2, 1, BARE.buoy)
    set(bx + 1, 2, BARE.buoy)
  }

  const m = w.main
  if (m.isVisible) {
    sprite(m.dir < 0 ? flip(FIN) : FIN, m.x, 0, () => BARE.fin)
    const wx = m.dir > 0 ? m.x - 1 : m.x + FIN[0]!.length
    for (let i = 0; i < 6; i++) if ((i + w.tick) % 3) set(wx - m.dir * i, FIN.length - 1, BARE.foam)
  }
  if (w.mini) {
    const rows = Math.floor(w.tick / 4) % 2 ? wag(MINI, 1) : MINI
    sprite(w.mini.dir < 0 ? flip(rows) : rows, w.mini.x, w.mini.y, ch => (ch === 'E' ? BARE.eye : BARE.mini))
  }
  w.splashes.forEach(s => set(s.x, s.y, BARE.splash))
  if (scene.phase === 'away') {
    const bx = Math.floor(W / 2) + Math.round(Math.sin(w.tick / 20) * 3)
    set(bx, 1, BARE.bottle)
    set(bx + 1, 1, BARE.bottle)
    set(bx + 2, 1, BARE.bottle)
    set(bx + 3, 0, BARE.bottle)
    set(bx + 1, 0, BARE.pearl)
  }
  return fg
}

// braille dot (dx, dy) → bit
const BIT = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
] as const

/** Packs a (cols·2)×(rows·4) dot grid into Raster words: one glyph and one color per cell. */
export function packBraille(fg: Uint32Array, columns: number, rows: number): Uint32Array {
  const W = columns * 2
  const words = new Uint32Array(columns * rows * 3)
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < columns; cx++) {
      let bits = 0
      let best = 0
      const count = new Map<number, number>()
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const c = fg[(cy * 4 + dy) * W + cx * 2 + dx] ?? 0
          if (!c) continue
          bits |= BIT[dy]![dx]!
          const n = (count.get(c) ?? 0) + 1
          count.set(c, n)
          if (!best || n > (count.get(best) ?? 0)) best = c
        }
      }
      const i = (cy * columns + cx) * 3
      words[i] = bits ? 0x2800 + bits : 0x20
      words[i + 1] = bits ? best : DEFAULT_COLOR
      words[i + 2] = DEFAULT_COLOR
    }
  }
  return words
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** Standard padded base64 of the words' little-endian bytes. */
export function wordsToBase64(words: Uint32Array): string {
  const bytes = new Uint8Array(words.length * 4)
  words.forEach((v, i) => {
    bytes[i * 4] = v & 0xff
    bytes[i * 4 + 1] = (v >>> 8) & 0xff
    bytes[i * 4 + 2] = (v >>> 16) & 0xff
    bytes[i * 4 + 3] = (v >>> 24) & 0xff
  })
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0)
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!
    out += b === undefined ? '=' : B64[(n >> 6) & 63]!
    out += c === undefined ? '=' : B64[n & 63]!
  }
  return out
}

/** The Raster `cells` of one frame. */
export function frameCells(w: World, scene: Scene, columns: number): string {
  const W = columns * 2
  return wordsToBase64(packBraille(compose(w, scene, W, DOT_ROWS), columns, BAND_ROWS))
}

/** Decodes Raster `cells` back to text rows (glyphs only), for tests and eyeballing. */
export function decodeCells(cells: string, columns: number): string[] {
  const bin = atob(cells)
  const rows: string[] = []
  let row = ''
  for (let i = 0; i + 12 <= bin.length; i += 12) {
    const cp = bin.charCodeAt(i) | (bin.charCodeAt(i + 1) << 8) | (bin.charCodeAt(i + 2) << 16)
    row += String.fromCharCode(cp)
    if (row.length === columns) {
      rows.push(row)
      row = ''
    }
  }
  return rows
}
