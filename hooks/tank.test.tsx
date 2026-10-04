import { expect, mock, test } from 'claude-code/testing'
import type { On, SessionRateLimit } from 'claude-code'

import { decodeCells } from './sprites'
import { thresholdOf } from './signal'

const NOW = Date.parse('2026-10-04T12:00:00Z')
const COLS = 60
const props = (isWorking: boolean) => ({
  hasSurvey: false,
  isWorking,
  maxRows: 10,
  bodyColumns: COLS,
  scroll: { offset: 0, bodyRows: 9 },
  view: {},
})
const BAND = { plugin: 'shark-tank', component: 'AbovePrompt' as const }
const LIMITS: SessionRateLimit[] = [
  { kind: 'five_hour', percentUsed: 72, resetsAt: new Date(NOW + (2 * 3600 + 14 * 60 + 5) * 1000).toISOString() },
  { kind: 'seven_day', percentUsed: 36, resetsAt: new Date(NOW + (3 * 86400 + 4 * 3600) * 1000).toISOString() },
]
const WINDOW = 1_000_000
const measure = (tokens: number | undefined, rateLimits: SessionRateLimit[]) => ({
  context: tokens === undefined ? { window: WINDOW } : { tokens, window: WINDOW },
  rateLimits,
  changed: ['context' as const, 'rateLimits' as const],
})
/** What lies beneath the plugins in a session: the clock, and the engine echoing events. */
function world(on: On) {
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  return mock.clock(on, { now: NOW })
}
const COMMAND = { origin: { kind: 'composer' as const }, presentation: { isFullscreen: false, columns: 80 } }

test('idle with phase none: no Raster, but the quota line', async ($, on) => {
  world(on)
  await $.session.measure(measure(Math.round(thresholdOf(WINDOW) * 0.48), LIMITS))
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface, props: props(false) })
    expect(await ui.find({ type: 'Raster' })).toBeUndefined()
    const line = await ui.find({ type: 'Text', text: /5h/ })
    expect(line?.text).toContain('ctx ⣿⣿⣿⣀⣀ 48%')
    expect(line?.text).toContain('5h ⣿⣿⣿⣿⣀ 72% ⟳ 2:14:05')
    expect(line?.text).toContain('7d ⣿⣿⣀⣀⣀ 36% ⟳ 3天4時')
    await ui.unmount()
  }
})

test('working: a Raster whose cells hold columns × rows × 12 bytes', async ($, on) => {
  world(on)
  await $.session.measure(measure(1000, LIMITS))
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: props(true) })
  const raster = await ui.find({ type: 'Raster' })
  expect(raster).toBeDefined()
  const { columns, rows, cells } = raster!.props as { columns: number; rows: number; cells: string }
  expect(columns).toBe(COLS)
  expect(rows).toBe(3)
  expect(atob(cells).length).toBe(columns * rows * 12)
  // the fin is there: some braille glyphs in the top row
  expect(/[⠁-⣿]/.test(decodeCells(cells, columns)[0] ?? '')).toBe(true)
  await ui.unmount()
})

test('working on desktop: no Raster, quota line still drawn', async ($, on) => {
  world(on)
  await $.session.measure(measure(1000, LIMITS))
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop', props: props(true) })
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /5h/ })).toBeDefined()
  await ui.unmount()
})

test('no rate limits: no 5h / 7d at all, never 0%', async ($, on) => {
  world(on)
  await $.session.measure(measure(1000, []))
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: props(false) })
  const line = await ui.find({ type: 'Text', text: /ctx/ })
  expect(line?.text).not.toContain('5h')
  expect(line?.text).not.toContain('7d')
  await ui.unmount()
})

test('missing resetsAt hides only the countdown', async ($, on) => {
  world(on)
  await $.session.measure(measure(1000, [{ kind: 'five_hour', percentUsed: 10 }]))
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: props(false) })
  const line = await ui.find({ type: 'Text', text: /5h/ })
  expect(line?.text).toContain('5h ⣿⣀⣀⣀⣀ 10%')
  expect(line?.text).not.toContain('⟳')
  await ui.unmount()
})

test('ctx % is tokens over thresholdOf(window), and ≥ 70% adds the amber note', async ($, on) => {
  world(on)
  // 0.75 × 600k = 450k tokens: 45% of the window, 75% of the threshold
  await $.session.measure(measure(450_000, []))
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface, props: props(false) })
    expect((await ui.find({ type: 'Text', text: /ctx/ }))?.text).toContain('ctx ⣿⣿⣿⣿⣀ 75%')
    const note = (await ui.findAll({ type: 'Text', text: /接近交接點/ })).at(-1)
    expect(note?.props.color).toBe('#c9a85a')
    await ui.unmount()
  }
})

test('no tokens yet: no ctx segment', async ($, on) => {
  world(on)
  await $.session.measure(measure(undefined, LIMITS))
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: props(false) })
  const line = await ui.find({ type: 'Text', text: /5h/ })
  expect(line?.text).not.toContain('ctx')
  await ui.unmount()
})

test('/shark off hands the band back to next; /shark on brings it back', async ($, on) => {
  world(on)
  const stored: Record<string, unknown> = {}
  on('store.get', (_$, e) => ({ value: stored[e.key] }))
  on('store.set', (_$, e) => {
    stored[e.key] = e.value
    return { value: undefined }
  })
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine band</Text>
  })
  await $.session.measure(measure(1000, LIMITS))
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: props(true) })
  expect(await ui.find({ type: 'Raster' })).toBeDefined()

  const off = await $.command.run({ command: 'shark', args: 'off', ...COMMAND })
  expect(off.text).toContain('關閉')
  expect(stored.enabled).toBe(false)
  await ui.redraw()
  expect(await ui.find({ type: 'Text', text: 'engine band' })).toBeDefined()
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()

  const status = await $.command.run({ command: 'shark', args: '', ...COMMAND })
  expect(status.text).toContain('關閉')

  await $.command.run({ command: 'shark', args: 'on', ...COMMAND })
  await ui.redraw()
  expect(await ui.find({ type: 'Raster' })).toBeDefined()
  await ui.unmount()
})

test('a survey keeps the band', async ($, on) => {
  world(on)
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>survey</Text>
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: { ...props(true), hasSurvey: true } })
  expect(await ui.find({ type: 'Text', text: 'survey' })).toBeDefined()
  await ui.unmount()
})

test('while working the tank is blitted every 120 ms', async ($, on) => {
  const clock = world(on)
  let blits = 0
  on('ui.blit', () => {
    blits += 1
    return { value: {} }
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: props(true) })
  await $.turn.start({ text: 'hi', turnId: 't1' })
  await clock.advance(1200)
  expect(blits).toBeGreaterThan(5)
  await ui.unmount()
})

test('the frame timer stops once the turn ends and the band hides the tank', async ($, on) => {
  const clock = world(on)
  let blits = 0
  on('ui.blit', () => {
    blits += 1
    return { value: {} }
  })
  await $.session.measure(measure(1000, LIMITS))
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: props(true) })
  await $.turn.start({ text: 'hi', turnId: 't1' })
  await clock.advance(600)
  await $.turn.complete({ answer: 'ok', durationMs: 600, isAborted: false, turnId: 't1', reason: 'answer' })
  await ui.redraw(props(false))
  await clock.advance(240)
  const after = blits
  await clock.advance(2400)
  expect(blits).toBe(after)
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  await ui.unmount()
})

test('isWorking flipping with no turn event still starts the frames', async ($, on) => {
  const clock = world(on)
  let blits = 0
  on('ui.blit', () => {
    blits += 1
    return { value: {} }
  })
  await $.session.measure(measure(1000, LIMITS))
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: props(false) })
  await ui.redraw(props(true))
  await clock.advance(600)
  expect(blits).toBeGreaterThan(0)
  await ui.unmount()
})

test('session.start (matched on cwd) seeds usage and registers /shark', async ($, on) => {
  world(on)
  mock.store(on, { enabled: true })
  const registered: string[] = []
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: NOW, context: { tokens: 1000, window: WINDOW }, rateLimits: LIMITS } }))
  on('command.register', (_$, e) => {
    registered.push(e.name)
    return { value: { command: e.name } }
  })
  await $.session.start({ cwd: '/tmp/x', surface: 'terminal', isInteractive: true })
  expect(registered).toContain('shark')
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: props(false) })
  expect((await ui.find({ type: 'Text', text: /5h/ }))?.text).toContain('72%')
  await ui.unmount()
})
