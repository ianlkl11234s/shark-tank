import type { Register } from 'claude-code'

import { register as handoff } from './handoff-core'
import { register as tank } from './tank'

export const register: Register = (on, options) => {
  handoff(on, options)
  tank(on, options)
}
