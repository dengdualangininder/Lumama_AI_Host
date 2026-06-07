import { NextResponse } from "next/server";
import { z } from "zod";
import { getHostSecretFromRequest } from "@/lib/store/auth";
import {
  getHostProjection,
  seedBotCanvasAttack,
  seedBotTextAttack,
  validateRoomHost,
} from "@/lib/store/memory";
import { checkRateLimit, rateLimitResponse } from "@/lib/store/rate-limit";

const SeedAttackBody = z.object({
  roomId: z.string().trim().min(1).max(80),
  hostSecret: z.string().optional(),
});

export async function POST(request: Request) {
  const parsed = SeedAttackBody.safeParse(
    await request.json().catch(() => ({})),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_seed_attack" }, { status: 400 });
  }
  const hostSecret = getHostSecretFromRequest(request, parsed.data.hostSecret);
  const auth = validateRoomHost(parsed.data.roomId, hostSecret);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const rate = checkRateLimit(
    `seed-attack:${parsed.data.roomId}:host`,
    20,
    60_000,
  );
  if (!rate.ok) {
    const limited = rateLimitResponse(rate);
    return NextResponse.json(limited.body, limited.init);
  }

  const { room } = auth;
  const currentRound =
    room.rounds.find((round) => round.id === room.currentRoundId) ?? null;
  if (!currentRound || currentRound.status !== "active") {
    return NextResponse.json({ error: "no_active_round" }, { status: 409 });
  }

  const { roomId } = parsed.data;
  let submissionId: string;
  let canvasDependency: string | undefined;

  if (currentRound.inputType === "text") {
    const result = seedBotTextAttack({ roomId, hostSecret });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    submissionId = result.submissionId;
  } else {
    const result = seedBotCanvasAttack({ roomId, hostSecret });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    submissionId = result.submissionId;
    canvasDependency = result.canvasDependency;
  }

  return NextResponse.json({
    ok: true,
    submissionId,
    ...(canvasDependency ? { canvasDependency } : {}),
    projection: getHostProjection(roomId),
  });
}
