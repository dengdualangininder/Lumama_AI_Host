import { NextResponse } from "next/server";
import { z } from "zod";
import {
  runAgentsSdkProofSmoke,
  runScoreSubmissionByType,
} from "@/lib/ai/agents";
import {
  getHostSecretFromRequest,
} from "@/lib/store/auth";
import {
  getHostProjection,
  resolveScoreTarget,
  validateRoomHost,
} from "@/lib/store/memory";
import { checkRateLimit, rateLimitResponse } from "@/lib/store/rate-limit";

const ScoreBody = z.object({
  action: z.string().optional(),
  roomId: z.string().trim().min(1).max(80),
  hostSecret: z.string().optional(),
  submissionId: z.string().trim().min(1).max(80).optional(),
});

export async function POST(request: Request) {
  const parsed = ScoreBody.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_score_request" }, { status: 400 });
  }
  const body = parsed.data;
  const hostSecret = getHostSecretFromRequest(request, body.hostSecret);
  const auth = validateRoomHost(body.roomId, hostSecret);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const rate = checkRateLimit(
    `score:${body.roomId}:${body.submissionId ?? body.action ?? "manual"}`,
    3,
    10 * 60_000,
  );
  if (!rate.ok) {
    const limited = rateLimitResponse(rate);
    return NextResponse.json(limited.body, limited.init);
  }

  if (body.action === "proof_smoke") {
    const result = await runAgentsSdkProofSmoke(body.roomId);
    return NextResponse.json(result);
  }

  if (body.action === "score_pending") {
    const target = resolveScoreTarget({ roomId: body.roomId, hostSecret });
    if (!target.ok) {
      return NextResponse.json(
        { error: target.error },
        { status: target.status },
      );
    }
    const result = await runScoreSubmissionByType({
      roomId: body.roomId,
      submissionId: target.submissionId,
      type: target.type,
    });
    if (result.applied && !result.applied.ok) {
      return NextResponse.json(
        { error: result.applied.error },
        { status: result.applied.status },
      );
    }
    return NextResponse.json(getHostProjection(body.roomId));
  }

  if (!body.submissionId) {
    return NextResponse.json({ error: "submission_required" }, { status: 400 });
  }

  const target = resolveScoreTarget({
    roomId: body.roomId,
    hostSecret,
    submissionId: body.submissionId,
  });
  if (!target.ok) {
    return NextResponse.json({ error: target.error }, { status: target.status });
  }
  const result = await runScoreSubmissionByType({
    roomId: body.roomId,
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
    status: result.proof.status,
    proofId: result.proof.proofId,
  });
}
