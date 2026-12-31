# shark-tank

**Claude 工作時，提示欄上方有一片鯊魚背鰭在游，底下顯示 context 用量和訂閱額度。**

這是一個 Claude Code mod，也就是會改變 Claude Code 畫面和行為的外掛。它內建 [ctx-handoff](https://github.com/cablate/ctx-handoff-mod)：對話太長時，自動寫交接摘要、清空對話，再接到新對話繼續。

[English](README.md) · **繁體中文** · [技術筆記](docs/TECHNICAL.md) · [回報問題](https://github.com/ianlkl11234s/shark-tank/issues)

```
ctx ⣿⣿⣀⣀⣀ 36% · 5h ⣿⣀⣀⣀⣀ 1% ⟳ 4:56:10 · 7d ⣿⣿⣀⣀⣀ 38% ⟳ 2天6時
```

## 能做什麼

- **背鰭**：Claude 工作時游動，呼叫工具時濺起水花，沒有工作在跑時收起來。
- **底下那一行**：
  - `ctx`：離下一次交接還有多遠。context 是 Claude 在這段對話裡正記著的文字量。
  - `5h`、`7d`：訂閱的 5 小時與 7 天額度，以及重置倒數。Claude Code 沒有回報額度時（例如用 API key）不顯示。
- **自動交接**：context 到 60 萬 token 或上限的 80%（取較小者）時啟動。
- **專案經驗**：在背景記下對話裡學到的事，下次開新對話時帶入。

## 安裝

需要支援 mod（function hooks）的 Claude Code，本專案以 2.1.289 開發。這套 API 還在 early access，之後可能會改。

```bash
git clone https://github.com/ianlkl11234s/shark-tank.git ~/.claude/mods/shark-tank
```

只試一次：

```bash
claude --plugin-dir ~/.claude/mods/shark-tank
```

每次都載入，就在 `~/.claude/settings.json` 加上：

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "~/.claude/mods/shark-tank" } }
```

輸入 `/shark` 確認有在執行。

## 指令

| 指令 | 作用 |
|---|---|
| `/shark`、`/shark on`、`/shark off` | 看狀態，或開關背鰭和額度列 |
| `/handoff` | 交接狀態與 context 用量 |
| `/handoff now` | 立刻寫摘要，開新對話 |
| `/handoff dry` | 試寫一份摘要，不清空對話 |
| `/handoff distill` | 立刻整理專案經驗（加 `on`、`off` 開關） |
| `/handoff refresh on\|off` | 開關閒置時的快取刷新 |
| `/handoff resume`、`continue`、`resend` | 離開太久後，或摘要沒送達時使用 |

## 怎麼做到的

- **用文字畫圖：** 終端機畫不了像素，所以 [`sprites.ts`](hooks/sprites.ts) 用點字字元，每個字元有 2×4 個點。背鰭先在 3 行高的區塊上用點畫好，再打包成字元。
- **有事才動：** [`tank.tsx`](hooks/tank.tsx) 只在背鰭該游的時候開 120 毫秒的計時器，游完就停。大多數的格只更新圖，不重畫整個區塊。
- **同一個門檻、一個訊號：** `ctx` 長條和交接用 [`signal.ts`](hooks/signal.ts) 裡同一個函式算交接點。[`handoff-core.ts`](hooks/handoff-core.ts) 把目前階段寫進一個共用值，鯊魚缸只讀它，借來的程式和畫圖的程式因此分得開。
- **挑安全的時機（來自 ctx-handoff）：** 清空對話可能打斷背景工作或子代理（幫忙做事的分身）。[`handoff-core.ts`](hooks/handoff-core.ts) 在它們執行時延後交接，但有大小上限。
- **筆記裡不留金鑰（來自 ctx-handoff）：** 金鑰寫成跳脫字元時，看原始文字認不出來。[`handoff-core.ts`](hooks/handoff-core.ts) 解析後逐一檢查每個值，疑似機密就整行丟掉。

## 安裝前請先知道

- **它會自己清空對話。** 到交接點就執行，沒有指令可以關掉。
- **它會寫檔案。** 專案經驗寫在 Claude Code 該專案記憶資料夾的 `ctx-handoff.md`。看起來像金鑰或密碼的內容會拒寫，但這只是比對字樣，無法保證全部擋下。
- **會多用 token。** 整理專案經驗要花 token。另外，閒置 55 分鐘後會刷新 prompt cache（讓回覆較省錢的對話暫存），最多 3 次，之後存一份摘要等你回來。
- **畫面訊息是繁體中文。**
- **不要和原版 ctx-handoff 同時安裝**，兩邊都會加入 `/handoff`。
- **macOS 上有部分測試不通過。** `claude plugin test .` 的 114 個測試通過 77 個。失敗的 37 個都在 ctx-handoff 的測試裡，它們使用 Windows 檔案路徑。

## 致謝與授權

- `hooks/handoff-core.ts` 與其測試來自 cablate 的 [cablate/ctx-handoff-mod](https://github.com/cablate/ctx-handoff-mod)，MIT 授權，原授權聲明保留在 [LICENSE](LICENSE)。
- 其餘部分同樣以 [MIT 授權](LICENSE)釋出。

---

Migu 的個人專案。歡迎到 [Threads](https://www.threads.com/@ianlkl1314) 打招呼。
