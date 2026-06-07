# Event-Day Scaffold Spec

This is the scaffold to create during the hackathon build window.

Do not treat this file as pre-built code. It is a build checklist and file contract.

Precondition:

- the official event build window has started, or organizer confirmation permits pre-built scaffolding
- `project/` is empty before the first event-day write
- record timestamp and first write/install command in `qa/phase-logs/`

## Minimal Dependencies

Pin versions checked on 2026-06-06:

```json
{
  "next": "16.2.7",
  "react": "19.2.7",
  "react-dom": "19.2.7",
  "openai": "6.42.0",
  "@openai/agents": "0.11.6",
  "zod": "4.4.3",
  "qrcode.react": "4.2.0"
}
```

Re-check with `npm view @openai/agents version` at event start. If it differs, record the version decision in the phase log before install.

Optional after core loop works:

- `@supabase/supabase-js`
- animation helper library
- component library

## Bootstrap Recipe From Empty `project/`

Run only after the precondition above is true.

```bash
cd /Users/sean/Documents/AI-Agents/mavs-agent/work/2026-06-06-vibestage-hackathon/project
date
npm init -y
npm pkg set type=module
npm pkg set scripts.dev="next dev --hostname 0.0.0.0"
npm pkg set scripts.build="next build"
npm pkg set scripts.start="next start"
npm pkg set scripts.typecheck="tsc --noEmit"
npm install next@16.2.7 react@19.2.7 react-dom@19.2.7 openai@6.42.0 @openai/agents@0.11.6 zod@4.4.3 qrcode.react@4.2.0
npm install -D typescript @types/node @types/react @types/react-dom
```

Minimum root files to create:

```text
package.json
tsconfig.json
next-env.d.ts
next.config.mjs
.gitignore
.env.example
app/layout.tsx
app/page.tsx
app/globals.css
```

`.env.example` contains names only:

```bash
OPENAI_API_KEY=
NEXT_PUBLIC_APP_URL=http://localhost:3000
OPENAI_TEXT_MODEL=
OPENAI_VISION_MODEL=
OPENAI_IMAGE_MODEL=gpt-image-2
```

Use the real key only in ignored `.env.local` or an existing ignored `.env`; never print it.

LAN-first dev URL:

```bash
npm run dev
ipconfig getifaddr en0
```

Set `NEXT_PUBLIC_APP_URL` to `http://<LAN_IP>:3000` when testing phone QR. If venue Wi-Fi blocks LAN access, ask Sean before using a tunnel and treat the tunnel as public/cost-bearing. Tunnel/public demo must use production mode: `npm run build && npm run start`; do not tunnel `next dev`.

## Early OpenAI Proof Skeleton

Create these before polishing the game loop so required OpenAI technology cannot slip to the end:

```text
lib/ai/schemas.ts             # strict JSON schema names + Zod validators
lib/ai/agents.ts              # real @openai/agents Agent/run/tool path
lib/ai/fallbacks.ts           # deterministic fallbacks
lib/ai/client.ts              # server-only OpenAI client
app/api/realtime/session/route.ts
app/api/visuals/generate/route.ts
components/stage/OpenAIProofPanel.tsx
```

Skeleton exit criteria:

- `OPENAI_API_KEY` is server-only
- `/api/realtime/session` returns an ephemeral secret only to the caller
- safe proof panel can show status without tokens/raw responses
- one Agents SDK tool event can be recorded from a real handler path
- `VisualAsset` state exists before actual image generation

## Required Files

```text
app/
  page.tsx
  host/page.tsx
  stage/[roomId]/page.tsx
  play/[roomId]/page.tsx
  api/rooms/create/route.ts
  api/rooms/[roomId]/state/route.ts
  api/players/join/route.ts
  api/rounds/start/route.ts
  api/submissions/create/route.ts
  api/submissions/score/route.ts
  api/admin/score-pending/route.ts
  api/admin/finish-boss/route.ts
  api/admin/reset/route.ts
  api/realtime/session/route.ts
  api/visuals/generate/route.ts

components/
  stage/StageClient.tsx
  play/PlayerClient.tsx
  play/CanvasAttack.tsx

lib/
  ai/client.ts
  ai/agents.ts
  ai/schemas.ts
  ai/fallbacks.ts
  game/types.ts
  game/seed.ts
  store/memory.ts
  visuals/prompts.ts
  visuals/generate.ts
```

## First Commit Exit Criteria

- `npm run dev` starts
- `/stage/demo` renders mock stage
- stage reserves boss-art slot with `VisualAsset` state
- host-authenticated setup path triggers or exposes non-blocking `gpt-image-2` boss-art generation and approval gate
- `/play/demo` renders mobile controller shell
- no OpenAI key in client bundle
- LAN URL is known or tunnel decision is recorded
- early OpenAI proof skeleton exists
- phase review runs before moving to game-state implementation, using the current `docs/phase-review-protocol.md` reviewer count
