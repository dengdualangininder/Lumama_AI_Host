# GPT Image 2 Visual System

## Rule

All public raster visuals for VibeStage must be generated with OpenAI `gpt-image-2` unless Sean explicitly changes the rule.

This includes:

- boss art
- role-card crests
- victory poster
- share card
- OG/preview image
- deck/demo hero art

The deterministic UI shell can still use HTML/CSS for layout, typography, controls, HP bars, and responsiveness. Do not use stock art, emoji boss art, random SVG illustration, non-OpenAI raster illustration, or DALL-E fallback.

If the copied source spec mentions emoji/CSS boss art fallback, this document overrides it. CSS may frame layout only; it may not replace the illustrative boss visual.

## Official Doc Check

OpenAI Image Generation guide currently documents `gpt-image-2` for Image API generation/editing and notes:

- Image API is best for one-off generation or edit.
- Responses API is better for multi-turn editable image experiences.
- `gpt-image-2` supports sizes such as `1024x1024`, `1536x1024`, `1024x1536`, and larger constrained resolutions.
- `quality: "low"` is best for fast drafts and latency-sensitive flows.
- image generation can take up to around 2 minutes for complex prompts, so it must not block game state.
- `gpt-image-2` does not currently support transparent background.

Source:

https://developers.openai.com/api/docs/guides/image-generation

## Event-Start Access Preflight

At event start, verify the event API key can access `gpt-image-2` and that any required OpenAI organization verification is satisfied.

Rules:

- do not generate pre-event demo assets for this check
- if access fails, mark `gpt-image-2` proof `incomplete`
- keep the game loop playable with layout-only pending/failed visual state
- do not fallback to DALL-E, stock, emoji, SVG, or non-OpenAI raster art

## MVP Visual Assets

| Asset | Priority | Size | Timing | Notes |
|---|---|---:|---|---|
| Boss stage art | P0 | `1536x1024` | reserve slot in stage shell; generate after room create or via host button during event window | non-critical path but mandatory proof |
| Victory poster | P1 | `1536x1024` | generate after victory | shareable recap |
| Role-card crests | P1 | `1024x1024` | batch after player joins if time | optional; do not block role text |
| OG/demo card | P1 | `1536x1024` | generate during allowed build window before final deploy | for polish |

## Latency Strategy

Do not put image generation in the critical path.

Recommended flow:

```text
Room create
-> fallback text game config returns immediately; AI config enhancement is host-authenticated follow-up
-> stage loads
-> host clicks Generate Boss Art
-> route calls Image API with gpt-image-2 quality low
-> write image bytes to local public asset path or blob store
-> store short asset URL, version, and provenance in state
-> host previews draft
-> stage swaps art only after approval/publish
```

If generation takes too long, the stage still works, but the UI must show `pending` or `failed` visual state and never substitute non-`gpt-image-2` illustration. Final demo proof needs a live `published` asset or an event-window cached `gpt-image-2` asset with provenance when model access is available; `pending/failed` keeps the game playable but marks visual proof `incomplete`.

## VisualAsset Contract

```ts
type VisualAssetStatus =
  | "idle"
  | "pending"
  | "needs_approval"
  | "published"
  | "rejected"
  | "failed";

interface VisualAsset {
  id: string;
  roomId: string;
  type:
    | "boss_art"
    | "victory_poster"
    | "role_crest"
    | "share_card"
    | "og_card"
    | "demo_hero";
  status: VisualAssetStatus;
  model: "gpt-image-2";
  promptHash: string;
  safePromptSummary?: string;
  draftImageUrl?: string; // host-only preview
  publicImageUrl?: string; // stage-safe URL after approval
  assetVersion: number;
  errorCode?: string;
  createdAt: string;
  generatedAt?: string;
  eventWindowStart: string;
  eventWindowEnd?: string;
  generatedDuringEventWindow: boolean;
}
```

Server-only fields:

- raw prompt
- OpenAI request ID
- raw error
- generated image bytes/base64
- moderation details

Never expose the OpenAI request ID, raw prompt, image bytes, or raw error details on the public stage. Show generic pending/error copy.

Generated art needs host preview/approval before replacing the public stage image. `needs_approval` is not public art. Only `published` assets can appear in the stage boss slot.

`generatedDuringEventWindow` is computed server-side from `eventWindowStart`, optional `eventWindowEnd`, and `generatedAt`. Old caches must be rejected or clearly marked non-demo.

## Prompt: Boss Stage Art

Build this prompt from room theme, boss name, boss description, and weaknesses.

```text
Create a bold stage-screen illustration for a live AI game show called VibeStage.

Subject:
The Boring Demo Dragon, a funny memorable boss monster that feeds on vague startup pitches, empty dashboards, and silent audiences.

Scene:
A bright live-event stage with a giant playful dragon-shaped boss, dramatic game-show lighting, and clear space on the right for UI overlays.

Style:
Premium arcade game show, energetic but not cyberpunk, clean shapes, strong silhouette, polished product-demo visual.

Composition:
Landscape 1536x1024, boss on left two-thirds, readable negative space on right, high contrast, no complex text, no logos.

Mood:
Playful, competitive, live-room energy, audience participation.

Must avoid:
No fake UI text, no unreadable lettering, no OpenAI logo, no copyrighted characters, no scary gore, no dark neon cliche.
```

Suggested request:

```ts
await openai.images.generate({
  model: "gpt-image-2",
  prompt,
  size: "1536x1024",
  quality: "low",
  output_format: "jpeg"
});
```

## Prompt: Victory Poster

```text
Create a celebratory victory poster for VibeStage Boss Rush.

Subject:
A live room of players defeating The Boring Demo Dragon together through clear ideas, sketches, and audience energy.

Scene:
Game-show stage, defeated playful dragon boss in background, winners in foreground represented as stylized avatars and role-card symbols.

Style:
Polished arcade event poster, modern entertainment product, vivid but controlled color, strong hierarchy, no complex text.

Composition:
Landscape 1536x1024, center space for deterministic overlay text, high contrast, clean edges.

Must avoid:
No fake logos, no garbled text, no copyrighted characters, no photoreal real-person likenesses.
```

Overlay deterministic text in React/CSS:

```text
Boss Defeated
MVP: {winnerName}
Winning combo: {winningCombo}
```

## Visual QA

Before final demo:

- view boss art on projector-sized browser viewport
- make sure boss silhouette is visible at a glance
- avoid complex text inside generated image
- place important text as HTML overlay, not inside generated image
- use cached image if generation is slow
- cache only images generated during the allowed event build window
- store provenance: model, generatedAt, prompt hash, local asset path, and server-side raw request ID
- public polling state contains only short URL/version/provenance; no data URL/base64
- preload the short image URL, then crossfade once after `assetVersion` changes
- log request IDs server-side only; never expose API key
- branch safely on `moderation_blocked`
- host previews generated art before it appears on the public stage
