# shark-tank 🦈

> A Claude Code mod: a shark fin cruises above the prompt while Claude works, with a one-line ctx / 5h / 7d quota bar, and [ctx-handoff](https://github.com/cablate/ctx-handoff-mod)'s automatic handoff built in.

Claude 在跑的時候，提示欄上方有一片背鰭在水面游動；底下一行顯示 context 用量、5 小時與 7 天額度和重置倒數。另外內建 ctx-handoff：對話快到 context 上限時，會自動寫交接摘要、`/clear`，再接到新對話。

```
  ⠄⠂⠄ ⠁  ⣸⣦⡀ ⠁      ⠁      ⠁      ⠁
    ⠈⠁⠉ ⠈⠉⠉⠉
⡀        ⡀        ⡀        ⡀        ⡀
ctx ⣿⣿⣀⣀⣀ 36% · 5h ⣿⣀⣀⣀⣀ 1% ⟳ 4:56:10 · 7d ⣿⣿⣀⣀⣀ 38% ⟳ 2天6時
> _
```

## 畫面

鯊魚缸用點字字元（U+2800–28FF）畫在 3 行高的區塊裡，每格 2×4 個點，整片水面是 12 點高。顏色直接用終端機的底色，不另外畫水。

| Claude 在做什麼 | 畫面 |
|---|---|
| 閒置 | 鯊魚缸收起，只留額度列 |
| 執行中 | 背鰭等速來回游，後面拖著浪花 |
| 呼叫工具 | 背鰭後方濺起水花 |
| context 到交接點的 70% 以上 | 水面右側出現一顆浮標，燈慢慢明滅；額度列多一句提醒 |
| 自動交接中 | 背鰭游出右邊，新的背鰭從左邊游進來 |
| 背景整理經驗 | 小跟班在海底放珍珠，一顆代表一條記下的經驗 |
| 閒置時刷新快取 | 小跟班在上層繞一圈 |
| 離開太久 | 水面只剩一個瓶中信 |

提醒的原則是告知但不催促：不用紅色、不加速、不閃爍，也不重複跳通知。

### 額度列

```
ctx ⣿⣿⣿⣀⣀ 48% · 5h ⣿⣿⣿⣿⣀ 72% ⟳ 2:14:05 · 7d ⣿⣿⣀⣀⣀ 36% ⟳ 3天4時
```

- **ctx**：目前的 context ÷ 交接點。交接點是 min(600k tokens, 上限 × 80%)，跟 ctx-handoff 實際觸發的門檻相同。
- **5h／7d**：取自 Claude Code 回報的訂閱額度。用 API key（沒有訂閱額度資料）時這兩段不顯示，不會顯示成 0%。
- **⟳**：重置倒數。執行中每秒更新，閒置時每分鐘更新。

## 安裝

需要支援 function-hooks mod 的 Claude Code（以 2.1.289 開發）。這套 API 還在 early access，之後的版本可能會改。

```bash
git clone https://github.com/ianlkl11234s/shark-tank.git ~/.claude/mods/shark-tank
```

接著二選一：

- **每次都載入**：在使用者層級的 `settings.json`（`~/.claude/settings.json`，或你的 `CLAUDE_CONFIG_DIR` 底下那份）加上
  ```json
  { "env": { "CLAUDE_CODE_PLUGIN_DIRS": "~/.claude/mods/shark-tank" } }
  ```
- **只試一次**：`claude --plugin-dir ~/.claude/mods/shark-tank`

載入後輸入 `/shark` 確認有在跑。

> ⚠️ 不要和原版 ctx-handoff 同時安裝，兩邊都會註冊 `/handoff`。

## 指令

| 指令 | 作用 |
|---|---|
| `/shark` | 顯示鯊魚缸狀態 |
| `/shark on`／`/shark off` | 開關鯊魚缸（會記住，下次 session 沿用） |
| `/handoff` | 交接狀態與 context 用量 |
| `/handoff now` | 立刻產生交接摘要並 `/clear` |
| `/handoff dry` | 試產一份交接摘要，不 `/clear`（適合先看看效果） |
| `/handoff distill` | 立刻整理本專案的經驗 |
| `/handoff resume`／`continue` | 離開太久後：用交接摘要開新對話／繼續原對話 |
| `/handoff resend` | 重新送出沒送達的交接摘要 |
| `/handoff refresh on\|off` | 開關閒置時的快取刷新 |
| `/handoff distill on\|off` | 開關背景整理經驗 |

## 裝了之後會發生的事

ctx-handoff 會主動做下面這些事，安裝前請先知道：

- **自動交接**：context 到交接點時，產生摘要、`/clear`、把摘要送進新對話。交接期間你打的字會保留，帶進新對話。
- **寫檔**：背景整理會把經驗寫進專案的 `ctx-handoff.md`，也會存記憶與規則。內容疑似含金鑰或密碼時會拒寫。
- **閒置刷新快取**：閒置 55 分鐘後，用一個背景 fork 幫 prompt cache 續命，最多 3 次，會用到少量 token；之後改存一份離席交接摘要。用 `/handoff refresh off` 關掉。

門檻、閒置時間、刷新次數等常數在 `hooks/handoff-core.ts` 開頭；交接點的計算在 `hooks/signal.ts`。

## 結構

```
.claude-plugin/plugin.json   manifest
types/index.d.ts             $.state 契約（signal / usage / tools / enabled）
hooks/
  hooks.json                 → register.ts
  register.ts                同時註冊 handoff-core 與 tank
  signal.ts                  共用常數：交接點計算、跨 /clear 的到達旗標
  handoff-core.ts            ctx-handoff 主程式，只在關鍵時間點加了 phase 通知
  tank.tsx                   提示欄上方的區塊、動畫計時器、額度列、/shark
  sprites.ts                 背鰭與小跟班點陣、點字打包（純函式）
  *.test.ts(x)               claude plugin test
```

handoff-core 和 tank 只透過 `$.state` 的 `shark-tank.signal` 溝通：handoff-core 寫入目前的 phase（`handoff`、`arrived`、`distill`、`refresh`、`away`、`none`），tank 讀取後切換畫面，兩個模組不直接互相呼叫。

## 開發

```bash
claude plugin validate .
claude plugin test .
```

目前是 114 個測試中 77 個通過。失敗的 37 個都是 ctx-handoff 原有的測試：它們用 Windows 路徑（`C:/Users/...`）當假資料，在 macOS／Linux 上對不到檔案，原版 repo 在同樣環境也是這 37 個失敗。tank 的測試全部通過。

寫 mod 時踩到的兩個引擎限制：

- `$` 只能在同一個檔案內傳進函式，state 的參照也要在使用它的檔案裡宣告，所以 `signal.ts` 只放常數。
- 同一個 plugin 不能對同一個事件註冊兩個沒有 matcher 的 hook。tank 的 `session.start`、`tool.call` 加了必定命中的 matcher（`/^/`）來跟 handoff-core 共存。

## 致謝與授權

- `hooks/handoff-core.ts` 與其測試來自 [cablate/ctx-handoff-mod](https://github.com/cablate/ctx-handoff-mod)，MIT 授權，原授權聲明保留在 `LICENSE`。
- 其餘部分同樣以 MIT 授權釋出。
