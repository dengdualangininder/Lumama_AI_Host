# Live Phone And Network Contract

This contract protects the core demo promise:

```text
scan QR -> role card -> submit attack -> stage changes
```

## URL Source Of Truth

Do not rely on a stale `localhost` value for QR.

The stage QR and short URL must be derived from one runtime base URL selected by the host:

```text
appBaseUrl = host-selected LAN/tunnel URL || NEXT_PUBLIC_APP_URL || request origin
```

Precedence:

1. host-selected URL from the host controls
2. `NEXT_PUBLIC_APP_URL`
3. request origin

The displayed QR must never point to `localhost`, `127.0.0.1`, or `::1` for judge phones.

## LAN First

Use LAN first:

```bash
npm run dev -- --hostname 0.0.0.0
ipconfig getifaddr en0
```

Set:

```text
NEXT_PUBLIC_APP_URL=http://<LAN_IP>:3000
```

If `NEXT_PUBLIC_APP_URL` changes, restart the dev server before QR testing.

## QR Preflight

Before judge demo:

1. Display QR on `/stage/[roomId]`.
2. Decode the QR or copy the visible short URL.
3. Confirm it is not `localhost`, `127.0.0.1`, or `::1`.
4. Open the exact URL on a real phone.
5. Join and reach role card within 15 seconds.
6. Submit one text attack from that phone.
7. Confirm the stage updates.

This QR preflight is a hard gate.

## Tunnel Fallback

Venue Wi-Fi may block LAN peer access. Prepare this before freeze:

- preferred fallback: Sean's phone hotspot or a single approved secure tunnel
- use a tunnel only after Sean confirms exposure
- treat tunnel as public and cost-bearing
- do not tunnel `next dev`

For tunnel/public demo:

```bash
npm run build
npm run start
```

Then tunnel the production server, not the dev server.

Tunnel/public mode requires:

- generic error pages
- no public stack traces
- no dev overlay or HMR endpoint exposure
- `hostSecret` for host/admin/cost routes
- `playerSecret` for player mutation routes
- route rate limits enabled
- secret/source/static artifact scan before demo

## Player Resume And Reset

Client storage keys must be scoped:

```text
vibestage:<roomId>:player
```

Stored value:

```json
{
  "roomId": "...",
  "roomEpoch": "...",
  "playerId": "...",
  "playerSecret": "..."
}
```

Rules:

- validate resume with server before showing actionable controls
- if secret/epoch is invalid, clear storage and show join form
- reset always creates a new `roomId`, room code, `hostSecret`, and `roomEpoch`
- old `playerSecret`s never work after reset
- show a visible "rejoin" path when resume fails

Use `sessionStorage` unless reload persistence is required. If localStorage is used, all rendered user text must be escaped and XSS tests must pass.

## Role Card SLA

Role assignment must be fallback-first:

```text
join accepted
-> deterministic fallback role committed immediately or within 1 second
-> AI role enhancement attempts in background
-> if AI is not ready by 6-8 seconds, keep fallback role and continue
```

Phone copy must not leave users stuck at `roleLoading`. Show retry/rejoin if the join path fails.

## Real Phone Mobile QA

At least one real phone must pass:

- scan-to-role-card under 15 seconds
- text attack submit
- canvas draw and submit
- submit target at least 44px high
- no page scroll while drawing
- portrait viewport has no clipped controls
- blank canvas submit disabled
- keyboard does not hide the active action
