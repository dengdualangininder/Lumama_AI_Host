import { NextResponse } from "next/server";
import { z } from "zod";
import { runScoreSubmissionByType } from "@/lib/ai/agents";
import { getHostSecretFromRequest } from "@/lib/store/auth";
import {
  finishBoss,
  getHostProjection,
  resolveScoreTarget,
  seedBotCanvasAttack,
  seedBotPlayers,
  seedBotTextAttack,
  validateRoomHost,
} from "@/lib/store/memory";
import { checkRateLimit, rateLimitResponse } from "@/lib/store/rate-limit";

const DemoStepBody = z.object({
  roomId: z.string().trim().min(1).max(80),
  hostSecret: z.string().optional(),
  action: z.enum([
    "seed_bots",
    "seed_attack_for_current_round",
    "score_pending",
    "finish_boss_if_needed",
  ]),
});

export async function POST(request: Request) {
  const parsed = DemoStepBody.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_demo_step" }, { status: 400 });
  }
  const hostSecret = getHostSecretFromRequest(request, parsed.data.hostSecret);
  const auth = validateRoomHost(parsed.data.roomId, hostSecret);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const rate = checkRateLimit(`demo-step:${parsed.data.roomId}:host`, 30, 60_000);
  if (!rate.ok) {
    const limited = rateLimitResponse(rate);
    return NextResponse.json(limited.body, limited.init);
  }

  const { roomId, action } = parsed.data;
  let stepResult: Record<string, unknown> = {};

  if (action === "seed_bots") {
    const result = seedBotPlayers({ roomId, hostSecret });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    stepResult = { action, added: result.added, players: result.players };
  } else if (action === "seed_attack_for_current_round") {
    const { room } = auth;
    const currentRound =
      room.rounds.find((round) => round.id === room.currentRoundId) ?? null;
    if (!currentRound || currentRound.status !== "active") {
      return NextResponse.json({ error: "no_active_round" }, { status: 409 });
    }

    let submissionId: string;
    let canvasDependency: string | undefined;

    if (currentRound.inputType === "text") {
      const result = seedBotTextAttack({ roomId, hostSecret });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error },
          { status: result.status },
        );
      }
      submissionId = result.submissionId;
    } else {
      const result = seedBotCanvasAttack({ roomId, hostSecret });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error },
          { status: result.status },
        );
      }
      submissionId = result.submissionId;
      canvasDependency = result.canvasDependency;
    }

    stepResult = {
      action,
      submissionId,
      ...(canvasDependency ? { canvasDependency } : {}),
    };
  } else if (action === "score_pending") {
    const target = resolveScoreTarget({ roomId, hostSecret });
    if (!target.ok) {
      return NextResponse.json({ error: target.error }, { status: target.status });
    }
    const result = await runScoreSubmissionByType({
      roomId,
      submissionId: target.submissionId,
      type: target.type,
    });
    if (result.applied && !result.applied.ok) {
      return NextResponse.json(
        { error: result.applied.error },
        { status: result.applied.status },
      );
    }
    stepResult = {
      action,
      scored: [{ submissionId: target.submissionId }],
      proofId: result.proof.proofId,
      status: result.proof.status,
    };
  } else if (action === "finish_boss_if_needed") {
    const { room } = auth;
    if (room.boss.hp <= 0) {
      stepResult = { action, skipped: true, reason: "boss_already_defeated" };
    } else {
      const result = finishBoss({ roomId, hostSecret });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error },
          { status: result.status },
        );
      }
      stepResult = { action, finished: true };
    }
  }

  return NextResponse.json({
    ...stepResult,
    projection: getHostProjection(roomId),
  });
}
