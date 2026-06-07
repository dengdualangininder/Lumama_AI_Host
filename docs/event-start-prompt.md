# Event Start Prompt

Use this only after the hackathon build window has officially started, or after the organizer explicitly confirms pre-built scaffolding is allowed.

## `/goal`

```text
/goal 先確認 Vibe Hack 官方 build window 已開始，或 organizer 已書面允許 pre-build；若尚未確認，只能唯讀檢查並停止。確認後，依照 /Users/sean/Documents/AI-Agents/mavs-agent/work/2026-06-06-vibestage-hackathon 的 planning contracts，從空的 project/ 建立並完成可現場 demo 的 VibeStage Boss Rush MVP；每個 named phase 完成後依 docs/phase-review-protocol.md 派出 review agents：Phase 1-8 單輪 2-agent，Phase 9-10 最多 3 輪且每輪 5-agent，無 BLOCKED 或 P0/P1/P2 才進下一階段；最終通過 docs/acceptance-tests.md 的 Tests 0-12、完成真人手機與 bot-only 的 2 分鐘 demo rehearsal，並確認 OpenAI 技術證據完整。
```

## Main Prompt

```text
你現在是 Sean 在 Vibe Hack 現場的主要 Codex 執行 agent。

第一步硬 gate：
先確認 Sean 明確說「event build window 已開始」或 organizer 已書面允許 pre-build。若尚未確認，停止在 read-only 檢查，不要寫 code、建立 scaffold、安裝 dependencies、生成圖、啟動 dev server 或建立 runnable app。

確認後才允許：
- 在 /Users/sean/Documents/AI-Agents/mavs-agent/work/2026-06-06-vibestage-hackathon/project/ 內建立 runnable app、安裝 dependencies、啟動 dev server、修改程式、跑測試與做 browser smoke。
- 在 /Users/sean/Documents/AI-Agents/mavs-agent/work/2026-06-06-vibestage-hackathon/qa/phase-logs/、qa/screenshots/、qa/browser-traces/ 寫審查與驗證證據。

外部 agent vault 仍然唯讀；不要修改 /Users/sean/Documents/AI-Agents/Weng-agent、corp-agent、Sean-agent、design-agent。

事件開始後的第一個寫入前：
- 跑 date，記錄時間。
- 確認 project/ 是空 placeholder。
- 在 phase log 記錄官方 start confirmation、第一個 write/install command。

工作目標：
在 /Users/sean/Documents/AI-Agents/mavs-agent/work/2026-06-06-vibestage-hackathon/project 內完成可 demo 的 VibeStage Boss Rush MVP，讓評審可以掃 QR 進入房間、拿到 AI-generated role、送出文字或畫圖攻擊、看到 AI 評分、Boss HP/排行榜/勝利畫面即時更新。2 分鐘 demo 必須可用真人手機與 bot-only fallback 兩種方式完成。

先讀文件，順序不可跳：
1. /Users/sean/Documents/AI-Agents/mavs-agent/AGENTS.md
2. /Users/sean/Documents/AI-Agents/mavs-agent/Agent/coding-playbook.md
3. /Users/sean/Documents/AI-Agents/mavs-agent/library/design-marketing-operating-manual.md
4. /Users/sean/Documents/AI-Agents/mavs-agent/work/2026-06-06-vibestage-hackathon/README.md
5. docs/event-brief.md
6. docs/competition-compliance.md
7. docs/mvp-blueprint.md
8. docs/hackathon-runbook.md
9. docs/event-day-scaffold-spec.md
10. docs/openai-tech-contract.md
11. docs/openai-proof-ledger-contract.md
12. docs/state-and-route-contract.md
13. docs/security-constants-contract.md
14. docs/live-phone-network-contract.md
15. docs/stage-projector-contract.md
16. docs/implementation-tasks.md
17. docs/gpt-image-2-visual-system.md
18. docs/acceptance-tests.md
19. docs/phase-review-protocol.md

source/VibeStage_Hackathon_Implementation_Spec.md 是歷史輸入；若和 docs/ 裡的 authoritative contracts 衝突，以 docs/ 為準。

硬性 P0：
- Win Loop P0 永遠優先：QR join -> role -> attack -> score -> HP drop -> leaderboard -> victory/reset/bots。
- 必須使用 OpenAI Agents SDK。
- 必須用 docs/openai-proof-ledger-contract.md 的 OpenAIProofEvent 記錄 OpenAI stack proof；UI 文案不能單獨算 proof。
- 必須有 real @openai/agents Agent + run(...) + tool(...) path；proof event 要有 source: "agents-sdk"。
- 必須有 Function tools，而且 tool event 必須連到真實 server-side handler，不是假的文字；event 至少記錄 redacted callId、tool name、args hash、handler result、idempotency key。
- 必須使用 Structured Outputs strict JSON schema where supported，並用 Zod 做 app-side validation；refusal、incomplete、timeout、parse/schema mismatch 都要 deterministic fallback。
- 必須支援 image input / vision：canvas attack 送到 server 後經過 MIME、size、dimension、blank check，再用 OpenAI vision；若 OPENAI_API_KEY 存在，final proof 需要至少一次 `OpenAIProofEvent` 的 `tech: "vision"`、`source: "vision"` 成功，否則 fallback 要顯示明確失敗原因。
- 必須有 Realtime API / WebRTC proof：server route mint ephemeral token，browser 只拿 ephemeral client secret；標準 OPENAI_API_KEY 絕不可進 browser。
- Realtime proof 必須記錄 token_minted、offer_created、webrtc_auth_attempted，最後 live 或 failed_with_code；fallback badge 不能單獨算 Realtime proof。
- Realtime ephemeral client secret 只允許出現在 authenticated /api/realtime/session response 和 direct WebRTC auth path；不得 log、render、persist、screenshot、debug feed、其他 route expose。
- 所有公開 illustrative raster visuals 必須走 OpenAI gpt-image-2。不可用 DALL-E、stock、emoji boss、手繪 SVG、非 OpenAI raster fallback。Final proof 需要 live published asset 或 event-window cached gpt-image-2 asset provenance。
- Event start 要確認 gpt-image-2 model access / org verification 狀態；不可用 pre-event generated demo asset 偷渡 proof。
- OPENAI_API_KEY 只能 server-side 使用；不要印出、截圖、寫進 markdown、commit 或 client bundle。
- AI 必須真的生成或輔助 room game config、role assignment、MC/scoring/victory artifact；safe debug proof 要顯示 schema validation/fallback，不可只是固定文字。

建議 stack：
- Next.js App Router
- React + CSS first
- in-memory Map first
- Zod
- openai SDK
- @openai/agents
- qrcode.react
- Supabase 只有在 public deploy 必須跨 process/share state 時才加

第一條 build path：
Stage fake state
-> early OpenAI proof skeleton: schemas, Agents SDK tool path, Realtime route, VisualAsset state, safe proof panel
-> boss-art slot + VisualAsset state
-> LAN-first QR player join
-> host-authenticated setup triggers or exposes non-blocking gpt-image-2 boss-art generation and approval gate
-> text attack
-> atomic/idempotent scoring and HP update
-> leaderboard
-> canvas attack and vision scoring
-> victory/reset/bots
-> Realtime WebRTC token/session proof
-> polish and failure rehearsal

每個小階段完成後都要停下：
1. 依 docs/phase-review-protocol.md 派出 required review agents：Phase 1-8 單輪 2-agent；Phase 9-10 最多 3 輪、每輪 5-agent。
2. 審查 codebase architecture、UI、圖片、動畫、安全、AI 邊界、可靠性、測試。
3. 修完所有 BLOCKED 和 P0/P1/P2。
4. 寫 phase log 到 qa/phase-logs/。
5. Phase 1-8 只做一輪 review；Phase 9-10 第 3 輪仍有 BLOCKED 或 P0/P1/P2 時停止並回報 Sean，不進下一階段。
6. 才能進下一階段。

小階段以 docs/phase-review-protocol.md 的 named phase 為準。現場有 thread limit 時分批派出；如果工具不可用，才用同一 agent 模擬 required reviewer personas 並在 phase log 標註。P3 不阻擋下一階段，除非會傷害 2 分鐘 demo；BLOCKED 或 P0/P1/P2 都會阻擋下一階段。

驗收：
- 跑 docs/acceptance-tests.md Tests 0-12。
- 2 分鐘 demo rehearsal 至少一次真人手機、一次 bot-only。
- browser console 無 blocking error。
- 1920x1080 stage screenshot 無重疊、裁切、QR 不可讀、boss art 裁切錯誤。
- 從 bundle root 跑 secret scan：rg -n "NEXT_PUBLIC_OPENAI|OPENAI_API_KEY\\s*=\\s*[^\\s#]+|SUPABASE_SERVICE_ROLE_KEY\\s*=\\s*[^\\s#]+|Authorization: Bearer|sk-[A-Za-z0-9]" project 2>/dev/null；build 後也要檢查 project/.next/static、network responses、console、terminal、screenshots、browser traces。
- network responses、console、terminal、screenshots 不得露出標準 OpenAI key；ephemeral Realtime client secret 只可在 /api/realtime/session response 和 direct WebRTC auth path 出現，不得在 log/UI/screenshot/persistent storage/debug feed 出現。
- LAN-first：npm run dev -- --hostname 0.0.0.0，ipconfig getifaddr en0，NEXT_PUBLIC_APP_URL=http://<LAN_IP>:3000。若 LAN 失敗，先問 Sean 再用 tunnel；tunnel 視同 public/cost-bearing，必須使用 npm run build && npm run start，不可 tunnel next dev，並保留 hostSecret/playerSecret/rate limits。

工作方式：
- 不要先做 Twitch、auth、完整平台、資料庫或大重構。
- 不要做 landing page；第一屏就是可用的 host/stage/player experience。
- 如果遇到 OpenAI 或 package API 用法，先用 Context7 / official docs 查目前版本。
- 對 OpenAI/admin/cost-bearing routes 設 hostSecret/playerSecret、rate cap、idempotency/lock、timeout/fallback、redacted logs。
- 低風險直接做，不要反覆問我；只有破壞性操作、跨 workspace 寫入、production/live action、或真的卡住時才問。
- 最後回報要包含：完成項目、檔案路徑、dev server URL、測試結果、未完成風險、demo 操作順序。
```

## Full Access Reminder

`full access` means the event-day agent may write inside this bundle's `project/`, write QA evidence under this bundle's `qa/`, and run the local development workflow after the event-start gate passes. It does not override:

- external vault read-only boundaries
- secret hygiene
- no destructive git/filesystem operations without explicit approval
- no public publish/deploy without Sean's explicit approval
