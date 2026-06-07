import "server-only";

import { hashForProof } from "@/lib/ai/client";
import { DEFAULT_BOSS_NAME } from "@/lib/game/seed";

export function buildBossArtPrompt() {
  const prompt = `Create a bold stage-screen illustration for a live AI game show called VibeStage.

Subject:
${DEFAULT_BOSS_NAME}, a funny memorable boss monster that feeds on vague startup pitches, empty dashboards, and silent audiences.

Scene:
A bright live-event stage with a giant playful dragon-shaped boss, dramatic game-show lighting, and clear space on the right for UI overlays.

Style:
Premium arcade game show, energetic but not cyberpunk, clean shapes, strong silhouette, polished product-demo visual.

Composition:
Landscape 1536x1024, boss on left two-thirds, readable negative space on right, high contrast, no complex text, no logos.

Mood:
Playful, competitive, live-room energy, audience participation.

Must avoid:
No fake UI text, no unreadable lettering, no OpenAI logo, no copyrighted characters, no scary gore, no dark neon cliche.`;

  return {
    prompt,
    promptHash: hashForProof(prompt),
    safePromptSummary:
      "Premium arcade game-show boss art, no complex text, generated only with gpt-image-2.",
  };
}
