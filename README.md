# shark-tank

**A shark fin swims above your Claude Code prompt while Claude works, with your context and usage limits underneath.**

It is a mod: a plugin that changes what Claude Code looks like and how it behaves. It also includes [ctx-handoff](https://github.com/cablate/ctx-handoff-mod). When a conversation gets long, it writes a summary, clears the conversation and carries on in a new one.

**English** · [繁體中文](README.zh-TW.md) · [Technical notes](docs/TECHNICAL.md) (in Chinese) · [Report a problem](https://github.com/ianlkl11234s/shark-tank/issues)

```
ctx ⣿⣿⣀⣀⣀ 36% · 5h ⣿⣀⣀⣀⣀ 1% ⟳ 4:56:10 · 7d ⣿⣿⣀⣀⣀ 38% ⟳ 2天6時
```

## What it does

- **The fin** swims while Claude is working and splashes when Claude uses a tool. It hides when nothing is running.
- **The line below** shows three things:
  - `ctx`: how close you are to the next handoff. The context is the text Claude currently holds in the conversation.
  - `5h` and `7d`: your 5-hour and 7-day subscription limits, with the time until each one resets. They are hidden when Claude Code reports no limits, for example with an API key.
- **Automatic handoff** starts at 600,000 tokens or 80% of the context window, whichever is lower.
- **Project notes:** in the background, it records lessons from your conversations and brings them into new ones.

## Install

You need a Claude Code version that supports mods (function hooks). This was built with 2.1.289. The mod API is in early access and may change.

```bash
git clone https://github.com/ianlkl11234s/shark-tank.git ~/.claude/mods/shark-tank
```

To try it once:

```bash
claude --plugin-dir ~/.claude/mods/shark-tank
```

To load it every time, add this to `~/.claude/settings.json`:

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "~/.claude/mods/shark-tank" } }
```

Type `/shark` to check that it is running.

## Commands

| Command | What it does |
|---|---|
| `/shark`, `/shark on`, `/shark off` | Show the status, or turn the fin and the line on or off |
| `/handoff` | Show the handoff status and context use |
| `/handoff now` | Write a summary and start a new conversation now |
| `/handoff dry` | Try writing a summary without clearing anything |
| `/handoff distill` | Update the project notes now (`on` or `off` to switch this) |
| `/handoff refresh on\|off` | Switch the idle cache refresh |
| `/handoff resume`, `continue`, `resend` | After you were away, or if a summary was not delivered |

## How it works

- **A picture made of text:** a terminal cannot draw pixels, so [`sprites.ts`](hooks/sprites.ts) uses Braille characters, which hold 2×4 dots each. The fin is drawn in dots on a band 3 lines high, then packed back into characters.
- **Animation only when something happens:** [`tank.tsx`](hooks/tank.tsx) runs a 120 ms timer while the fin should swim and stops it afterwards. Most frames update only the picture, not the whole area.
- **One number, one signal:** the `ctx` bar and the handoff use the same function for the handoff point, in [`signal.ts`](hooks/signal.ts). [`handoff-core.ts`](hooks/handoff-core.ts) writes its current stage to one shared value, and the tank only reads it. That keeps the borrowed code and the drawing apart.
- **Waiting for a safe moment (from ctx-handoff):** clearing a conversation could cut off background tasks or helper agents. [`handoff-core.ts`](hooks/handoff-core.ts) puts the handoff off while they run, up to a size limit.
- **Keys kept out of notes (from ctx-handoff):** a key can hide behind escape codes in raw text. [`handoff-core.ts`](hooks/handoff-core.ts) checks every value after decoding it, and drops the whole line if one looks like a secret.

## Before you install

- **It clears your conversation by itself** when it reaches the handoff point. There is no command to turn this off.
- **It writes files.** Project notes go to `ctx-handoff.md` in Claude Code's memory folder for the project. A pattern check rejects text that looks like a key or password, but it cannot catch everything.
- **It uses extra tokens.** Updating the project notes costs tokens. Also, after 55 idle minutes it refreshes the prompt cache (the stored copy of your conversation that makes replies cheaper), up to 3 times. Then it saves a summary for your return.
- **Messages are in Traditional Chinese.**
- **Do not install it together with the original ctx-handoff.** Both add `/handoff`.
- **Some tests fail on macOS.** `claude plugin test .` passed 77 of 114 tests. The 37 failures are in the ctx-handoff tests, which use Windows file paths.

## Credits and license

- `hooks/handoff-core.ts` and its tests come from [cablate/ctx-handoff-mod](https://github.com/cablate/ctx-handoff-mod) by cablate, under the MIT License. The original notice is kept in [LICENSE](LICENSE).
- The rest is also released under the [MIT License](LICENSE).

---

A personal project by Migu. Say hello on [Threads](https://www.threads.com/@ianlkl1314).
