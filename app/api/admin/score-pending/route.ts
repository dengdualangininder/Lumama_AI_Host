import { NextResponse } from "next/server";
import { z } from "zod";
import { runScoreSubmissionByType } from "@/lib/ai/agents";
import { getHostSecretFromRequest } from "@/lib/store/auth";
import {
  getHostProjection,
  resolveScoreTarget,
  validateRoomHost,
} from "@/lib/store/memory";
import { checkRateLimit, rateLimitResponse } from "@/lib/store/rate-limit";

const ScorePendingBody = z.object({
  roomId: z.string().trim().min(1).max(80),
  hostSecret: z.string().optional(),
});

export async function POST(request: Request) {
  const parsed = ScorePendingBody.safeParse(
    await request.json().catch(() => ({})),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_score_pending" }, { status: 400 });
  }
  const hostSecret = getHostSecretFromRequest(request, parsed.data.hostSecret);
  const auth = validateRoomHost(parsed.data.roomId, hostSecret);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const rate = checkRateLimit(`score-pending:${parsed.data.roomId}:host`, 12, 60_000);
  if (!rate.ok) {
    const limited = rateLimitResponse(rate);
    return NextResponse.json(limited.body, limited.init);
  }

  const target = resolveScoreTarget({
    roomId: parsed.data.roomId,
    hostSecret,
  });
  if (!target.ok) {
    return NextResponse.json({ error: target.error }, { status: target.status });
  }

  const result = await runScoreSubmissionByType({
    roomId: parsed.data.roomId,
    submissionId: target.submissionId,
    type: target.type,
  });
  if (result.applied && !result.applied.ok) {
    return NextResponse.json(
      { error: result.applied.error },
      { status: result.applied.status },
    );
  }

  return NextResponse.json({
    ok: true,
    scored: [{ submissionId: target.submissionId }],
    projection: getHostProjection(parsed.data.roomId),
    proofId: result.proof.proofId,
    status: result.proof.status,
  });
}
