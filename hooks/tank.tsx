// The tank: a dorsal fin cruising above the prompt while Claude works, and a quota line under it.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionContextUsage, SessionRateLimit, Timer } from 'claude-code'

import type { TankPhase, TankQuota, TankSignal, TankUsage } from '../types'
import { BAND_ROWS, MAX_COLUMNS, frameCells, newWorld, stepWorld } from './sprites'
import type { Scene } from './sprites'
import { pendingArrival, thresholdOf } from './signal'

// the same value signal.ts's `signalAtom` names: declared here too, since the validator
// reads a state source only where it is written with literal plugin and key
const signalAtom = atom({ plugin: 'shark-tank', key: 'signal' } as const, { phase: 'none', at: 0 } as TankSignal)
const usageAtom = atom({ plugin: 'shark-tank', key: 'usage' } as const, {
  ctxPercent: null,
  fiveHour: null,
  sevenDay: null,
} as TankUsage)
const toolsAtom = atom({ plugin: 'shark-tank', key: 'tools' } as const, 0)
const enabledAtom = atom({ plugin: 'shark-tank', key: 'enabled' } as const, true)

const RASTER_KEY = 'tank'
const FRAME_MS = 120
const ARRIVAL_MS = 10_000
const NEAR_PERCENT = 70
const MIN_COLUMNS = 10
const AMBER = '#c9a85a'
const ACTIVE_PHASES: readonly TankPhase[] = ['handoff', 'distill', 'refresh', 'away']

// ---------- pure helpers (exported for tests) ----------

export function toUsage(context: SessionContextUsage, rateLimits: readonly SessionRateLimit[]): TankUsage {
  const quota = (kind: string): TankQuota | null => {
    const one = rateLimits.find(r => r.kind === kind)
    if (!one) return null
    return one.resetsAt ? { percent: one.percentUsed, resetsAt: one.resetsAt } : { percent: one.percentUsed }
  }
  const ctxPercent =
    typeof context.tokens === 'number' && context.window > 0 ? (context.tokens / thresholdOf(context.window)) * 100 : null
  return { ctxPercent, fiveHour: quota('five_hour'), sevenDay: quota('seven_day') }
}

const bar = (p: number) => {
  const n = Math.max(0, Math.min(5, Math.ceil(p / 20)))
  return '⣿'.repeat(n) + '⣀'.repeat(5 - n)
}
const pct = (p: number) => `${Math.round(p)}%`
const hms = (s: number) =>
  `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
const dh = (s: number) => `${Math.floor(s / 86400)}天${Math.floor((s % 86400) / 3600)}時`

function reset(q: TankQuota, now: number, fmt: (s: number) => string): string {
  if (!q.resetsAt) return ''
  const at = Date.parse(q.resetsAt)
  if (Number.isNaN(at)) return ''
  return ` ⟳ ${fmt(Math.max(0, Math.floor((at - now) / 1000)))}`
}

const isNear = (u: TankUsage) => u.ctxPercent !== null && u.ctxPercent >= NEAR_PERCENT

/** The quota line: `[dim text, amber note]`; empty text when there is nothing to say. */
export function quotaLine(u: TankUsage, sig: TankSignal, now: number): { text: string; note: string } {
  const parts: string[] = []
  if (sig.phase === 'away') parts.push('交接筆記已存 · 回來後輸入 /handoff resume 接著做')
  else if (sig.phase === 'arrived') parts.push('已開新對話 · 交接筆記已帶入')
  else if (sig.phase === 'handoff') parts.push('交接中 · 正在寫摘要，你打的字會保留')
  else if (u.ctxPercent !== null) parts.push(`ctx ${bar(u.ctxPercent)} ${pct(u.ctxPercent)}`)
  if (u.fiveHour) parts.push(`5h ${bar(u.fiveHour.percent)} ${pct(u.fiveHour.percent)}${reset(u.fiveHour, now, hms)}`)
  if (u.sevenDay) parts.push(`7d ${bar(u.sevenDay.percent)} ${pct(u.sevenDay.percent)}${reset(u.sevenDay, now, dh)}`)
  if (sig.phase === 'refresh') parts.push(`cache 續命 ${Math.min(3, sig.refreshN ?? 1)}/3`)
  if (sig.phase === 'distill') parts.push(`已記下 ${sig.pearls ?? 0} 條經驗`)
  const note = isNear(u) && (sig.phase === 'none' || sig.phase === 'distill') ? '接近交接點，到了會自動摘要並開新對話' : ''
  return { text: parts.join(' · '), note }
}

// ---------- the band's live state (module memory; a reload starts it over) ----------

const band = {
  requestId: null as string | null,
  surface: null as string | null,
  columns: 0,
  isWorking: false,
  /** whether the last drawing holds the Raster (a blit needs it mounted) */
  hasRaster: false,
  /** pendingArrival as replayed by the tank: when it began */
  arrivalAt: null as number | null,
}
let world = newWorld()
let anim: Timer | null = null
let frames = 0

/** The phase the tank acts out: the signal's, or an arrival replayed from `pendingArrival`. */
function effectivePhase(sig: TankSignal, now: number): TankPhase {
  if (sig.phase !== 'none') return sig.phase
  if (pendingArrival) {
    band.arrivalAt ??= now
    if (now - band.arrivalAt < ARRIVAL_MS) return 'arrived'
  } else {
    band.arrivalAt = null
  }
  return 'none'
}

function shouldSwim(sig: TankSignal, phase: TankPhase, now: number): boolean {
  if (band.isWorking || ACTIVE_PHASES.includes(phase)) return true
  if (phase !== 'arrived') return false
  const since = sig.phase === 'arrived' ? sig.at : (band.arrivalAt ?? now)
  return now - since < ARRIVAL_MS
}

const canDraw = () => band.surface === 'terminal' && band.columns >= MIN_COLUMNS

function stop() {
  anim?.cancel()
  anim = null
}

/** Starts the frame timer when the tank should be swimming; the tick itself stops it. */
function wake($: EngineInterface) {
  if (anim || !band.requestId || !canDraw()) return
  frames = 0
  anim = $.clock.every(FRAME_MS, () => void tick($))
}

async function tick($: EngineInterface) {
  try {
    const now = await $.clock.now()
    const [sig, usage, isEnabled] = await Promise.all([read($, signalAtom), read($, usageAtom), read($, enabledAtom)])
    const phase = effectivePhase(sig, now)
    if (!isEnabled || !canDraw() || !band.requestId || !shouldSwim(sig, phase, now)) {
      stop()
      $.ui.invalidate('ui.render')
      return
    }
    if (!band.hasRaster) {
      // the band is drawn without the tank yet: ask for the drawing that holds it
      $.ui.invalidate('ui.render')
      return
    }
    const scene: Scene = { phase, isNear: isNear(usage), pearls: sig.pearls ?? 0 }
    const columns = band.columns
    stepWorld(world, scene, columns * 2, BAND_ROWS * 4)
    await $.ui.blit({ requestId: band.requestId, key: RASTER_KEY, cells: frameCells(world, scene, columns), columns, rows: BAND_ROWS })
    frames += 1
    // the countdowns tick once a second while the tank swims
    if (frames % 8 === 0 && (usage.fiveHour?.resetsAt || usage.sevenDay?.resetsAt)) $.ui.invalidate('ui.render')
  } catch {
    // decoration: a lost frame is fine
  }
}

async function writeUsage($: EngineInterface, context: SessionContextUsage, rateLimits: readonly SessionRateLimit[]) {
  const next = toUsage(context, rateLimits)
  await update($, usageAtom, () => next)
}

async function setEnabled($: EngineInterface, isOn: boolean) {
  await update($, enabledAtom, () => isOn)
  await $.store.set('enabled', isOn)
  if (!isOn) stop()
}

export const register: Register = on => {
  // handoff-core hooks session.start and tool.call without a matcher too, and one plugin may
  // not hook an event twice without one: `/^/` tests the field as a string and matches every
  // string, and `cwd` (absolute path) and `tool` (the tool's name) are always strings.
  on('session.start', { cwd: /^/ }, async ($, e, next) => {
    try {
      const stored = await $.store.get('enabled')
      if (typeof stored === 'boolean') await update($, enabledAtom, () => stored)
      const { context, rateLimits } = await $.session.usage()
      await writeUsage($, context, rateLimits)
      await $.command.register({
        name: 'shark',
        description: 'Shark tank: show status, or turn the fin above the prompt on/off',
        argumentHint: '[on|off]',
      })
      // idle: the countdowns move once a minute; also a fallback wake
      $.clock.every(60_000, () => {
        if (anim) return
        $.ui.invalidate('ui.render')
        wake($)
      })
    } catch {
      // the tank is decoration: never block a session start
    }
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    try {
      await writeUsage($, e.context, e.rateLimits)
    } catch {
      // ignore
    }
    return next(e)
  })

  on('turn.start', ($, e, next) => {
    band.isWorking = true
    wake($)
    return next(e)
  })

  on('tool.call', { tool: /^/ }, async ($, e, next) => {
    world.pendingSplash += 1
    update($, toolsAtom, n => n + 1).catch(() => {})
    wake($)
    return next(e)
  })

  // handoff-core moved the phase: the tank may have to swim (or stop) now
  on('state.set', { plugin: 'shark-tank', key: 'signal' }, async ($, e, next) => {
    const done = await next(e)
    wake($)
    return done
  })

  on('command.run', { command: 'shark' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'on' || arg === 'off') {
      await setEnabled($, arg === 'on')
      return { text: arg === 'on' ? 'shark-tank 已開啟：執行時提示欄上方會有背鰭游動。' : 'shark-tank 已關閉（下次 session 也會記得）。' }
    }
    if (arg !== '') return { text: '用法：/shark、/shark on、/shark off' }
    const [isEnabled, usage, sig] = await Promise.all([read($, enabledAtom), read($, usageAtom), read($, signalAtom)])
    const { text, note } = quotaLine(usage, sig, await $.clock.now())
    return {
      text: [
        `shark-tank：${isEnabled ? '開啟' : '關閉'} · 狀態 ${sig.phase}`,
        text || '（尚無額度資料）',
        ...(note ? [note] : []),
      ].join('\n'),
    }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const [isEnabled, sig, usage] = await Promise.all([read($, enabledAtom), read($, signalAtom), read($, usageAtom)])
    if (!isEnabled) {
      band.hasRaster = false
      return next(e)
    }
    const now = await $.clock.now()
    if (band.requestId !== e.requestId || band.surface !== e.surface) world = newWorld()
    band.requestId = e.requestId
    band.surface = e.surface
    band.isWorking = e.props.isWorking
    band.columns = Math.max(0, Math.min(MAX_COLUMNS, Math.floor(e.props.bodyColumns)))

    const phase = effectivePhase(sig, now)
    const { text, note } = quotaLine(usage, sig, now)

    if (e.surface === 'terminal') {
      const { Box, Text, Raster } = $.ui.resolve(e)
      const isSwimming = canDraw() && shouldSwim(sig, phase, now)
      band.hasRaster = isSwimming
      // the props flipped (isWorking) with no event to wake the timer: timers outlive this
      // dispatch and wake() is idempotent; only $.state.set is refused while drawing
      if (isSwimming) wake($)
      if (!isSwimming && !text && !note) return next(e)
      const scene: Scene = { phase, isNear: isNear(usage), pearls: sig.pearls ?? 0 }
      return (
        <Box flexDirection="column">
          {isSwimming && (
            <Raster key={RASTER_KEY} columns={band.columns} rows={BAND_ROWS} cells={frameCells(world, scene, band.columns)} />
          )}
          {(text || note) && (
            <Text dimColor wrap="truncate-end">
              {text}
              {text && note ? ' · ' : ''}
              {note ? <Text color={AMBER}>{note}</Text> : ''}
            </Text>
          )}
        </Box>
      )
    }

    band.hasRaster = false
    if (e.surface !== 'desktop' || (!text && !note)) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        <Text dimColor>
          {text}
          {text && note ? ' · ' : ''}
          {note ? <Text color={AMBER}>{note}</Text> : ''}
        </Text>
      </Box>
    )
  })
}
