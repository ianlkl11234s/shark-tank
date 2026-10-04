// Shared constants between handoff-core and the tank. No `$` here: the engine
// follows `$` only within one file, and each file declares its own state refs
// (`{ plugin: 'shark-tank', key: 'signal' }`) — core writes it, the tank reads it.

export const THRESHOLD = 600_000
export const WINDOW_RATIO = 0.8
/** The context size at which a handoff fires: min(600k, 80% of the window). */
export const thresholdOf = (window: number) => Math.min(THRESHOLD, Math.floor(window * WINDOW_RATIO))

/** A handoff ran /clear: module memory survives it, so the tank can replay the arrival. */
export let pendingArrival = false
export const markArrival = (v: boolean) => { pendingArrival = v }
