import { NextResponse } from "next/server";
import { getHostSecretFromRequest } from "@/lib/store/auth";
import { validateRoomHost } from "@/lib/store/memory";
import { checkRateLimit, rateLimitResponse } from "@/lib/store/rate-limit";
import { runBossVisualProof } from "@/lib/visuals/generate";
import type { BossVisualMode } from "@/lib/visuals/generate";

type VisualGenerateBody = {
  roomId?: string;
  hostSecret?: string;
  action?: "preflight" | "generate" | "approve" | "reject";
};

const ACTION_TO_MODE: Record<NonNullable<VisualGenerateBody["action"]>, BossVisualMode> = {
  preflight: "preflight",
  generate: "generate",
  approve: "approve",
  reject: "reject",
};

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as VisualGenerateBody;
  const roomId = body.roomId ?? "demo";
  const auth = validateRoomHost(
    roomId,
    getHostSecretFromRequest(request, body.hostSecret),
  );

  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const action = body.action ?? "preflight";
  const rate = checkRateLimit(
    `visual:${roomId}:${action}`,
    3,
    10 * 60_000,
  );
  if (!rate.ok) {
    const limited = rateLimitResponse(rate);
    return NextResponse.json(limited.body, limited.init);
  }

  const mode = ACTION_TO_MODE[action] ?? "preflight";
  const result = await runBossVisualProof(roomId, mode);

  const status =
    result.status === "failed"
      ? 502
      : result.status === "incomplete"
        ? 503
        : 200;

  return NextResponse.json(result, { status });
}
