/** What handoff-core tells the tank; `none` means nothing special is going on. */
export type TankPhase = 'none' | 'handoff' | 'arrived' | 'distill' | 'refresh' | 'away'

export type TankSignal = {
  phase: TankPhase
  /** `$.clock.now()` when the phase began */
  at: number
  /** distill: items kept so far (Memories + Rules) */
  pearls?: number
  /** refresh: which idle cache refresh this is, 1..3 */
  refreshN?: number
}

export type TankQuota = { percent: number; resetsAt?: string }

export type TankUsage = {
  /** context tokens ÷ handoff threshold, 0..100+; null when unknown */
  ctxPercent: number | null
  fiveHour: TankQuota | null
  sevenDay: TankQuota | null
}

declare module 'claude-code' {
  interface PluginState {
    'shark-tank': {
      signal: TankSignal
      usage: TankUsage
      /** bumps on every tool call; the tank releases one bubble per bump */
      tools: number
      enabled: boolean
    }
  }
}
