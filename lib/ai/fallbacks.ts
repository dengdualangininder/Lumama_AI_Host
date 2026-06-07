import { DEFAULT_BOSS_NAME, DEFAULT_THEME } from "@/lib/game/seed";
import type { RoleCard } from "@/lib/game/types";

export function fallbackRoomConfig() {
  return {
    theme: DEFAULT_THEME,
    bossName: DEFAULT_BOSS_NAME,
    hp: 120,
  };
}

export function fallbackRoleCard(name = "Live Room Striker"): RoleCard {
  return {
    name,
    power: "Turns fuzzy ideas into obvious stage moments.",
    attackStyle: "Clear, visual, and fast.",
    generatedBy: "fallback",
  };
}

export function fallbackScoreResult() {
  return {
    score: 72,
    bossHpDelta: 12,
    reason: "Fallback score: clear enough to hurt the demo boss.",
    mcLine: "The room lands a clean hit while AI scoring is warming up.",
  };
}
