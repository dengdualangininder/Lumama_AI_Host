# Security Constants Contract

This is a hackathon MVP, but any phone-reachable URL is public and cost-bearing.

## Public Exposure Modes

| Mode | Allowed Server | Notes |
|---|---|---|
| local laptop only | `next dev` | no phone demo |
| LAN demo | `next dev --hostname 0.0.0.0` allowed | still enable route guards |
| tunnel/public demo | `next build && next start` only | do not expose dev overlay/HMR/source maps |

Tunnel/public demo requires a final artifact/log scan before judges.

## Route Limits

Use in-memory counters for MVP.

| Route / Action | Limit |
|---|---:|
| room creates | 5 per IP per 10 minutes |
| joins | 20 per room, 10 per IP per 10 minutes |
| submissions | 2 per player per round, 20 per room per round |
| score attempts | 1 active scoring job per submission, 3 retries per submission |
| Realtime tokens | 3 per player per 10 minutes, 10 per room per 10 minutes |
| visual generation | 1 active job per room/type, 3 total per room/type |
| reset | 1 every 10 seconds per host |
| finish boss | 1 successful completion per room epoch |

On limit hit:

- return `429`
- include generic retry copy
- do not call OpenAI
- do not expose internal counter state

## Cheap Room Creation

`/api/rooms/create` must be cheap:

```text
create room
-> issue hostSecret and roomEpoch
-> create fallback game config immediately
-> do not call OpenAI
```

AI game config, role enhancement, scoring, Realtime token, and visual generation happen behind host/player-authenticated routes with rate limits.

## State Projection Auth

| Projection | Auth |
|---|---|
| `view=stage` | room code only; public redacted |
| `view=player` | `roomId + playerId + playerSecret` |
| `view=host` | `roomId + hostSecret` |

Negative tests must verify:

- missing `hostSecret` cannot read host view
- wrong `playerSecret` cannot read player view
- stage view does not expose secrets, raw prompts, raw OpenAI responses, base64 images, ephemeral Realtime secrets, stack traces, or raw tool args

## XSS Rendering Contract

`hostSecret` and `playerSecret` are bearer credentials. User content appears on multiple clients, so rendering must be text-only.

Rules:

- never use `dangerouslySetInnerHTML`
- no raw Markdown HTML
- no scriptable SVG/image fallback for user content
- escape names, vibes, attack text, MC lines, AI reasons, and feed entries
- clamp lengths server-side and client-side
- set a basic CSP for production/tunnel mode

Negative test payload:

```text
<img src=x onerror=fetch('/api/admin/reset')>
```

Expected:

- payload is rendered as inert text
- admin route is not called
- console has no XSS execution error

## Host Secret Negative Test

`hostSecret` must be absent from:

- `location.href`
- URL query/hash
- QR payload
- direct player URL
- DOM text
- public state projection
- console logs
- screenshots
- browser traces
- localStorage

It may exist only in same-tab `sessionStorage` under:

```text
vibestage:<roomId>:host
```

## Secret Scan

Run from bundle root:

```bash
rg -n "NEXT_PUBLIC_OPENAI|OPENAI_API_KEY\\s*=\\s*[^\\s#]+|SUPABASE_SERVICE_ROLE_KEY\\s*=\\s*[^\\s#]+|Authorization: Bearer|sk-[A-Za-z0-9]" project 2>/dev/null
```

After `next build`, inspect:

- `project/.next/static`
- browser network responses
- browser console
- terminal logs
- screenshots
- browser traces/HAR if captured

Allowed exception:

- ephemeral Realtime client secret only in `/api/realtime/session` response and direct WebRTC auth path.
