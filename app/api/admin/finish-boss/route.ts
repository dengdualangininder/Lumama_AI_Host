import { NextResponse } from "next/server";
import { z } from "zod";
import { getHostSecretFromRequest } from "@/lib/store/auth";
import { finishBoss, validateRoomHost } from "@/lib/store/memory";
import { checkRateLimit, rateLimitResponse } from "@/lib/store/rate-limit";

const FinishBossBody = z.object({
  roomId: z.string().trim().min(1).max(80),
  hostSecret: z.string().optional(),
});

export async function POST(request: Request) {
  const parsed = FinishBossBody.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_finish_boss" }, { status: 400 });
  }
  const hostSecret = getHostSecretFromRequest(request, parsed.data.hostSecret);
  const auth = validateRoomHost(parsed.data.roomId, hostSecret);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const rate = checkRateLimit(`finish-boss:${parsed.data.roomId}:host`, 3, 10 * 60_000);
  if (!rate.ok) {
    const limited = rateLimitResponse(rate);
    return NextResponse.json(limited.body, limited.init);
  }

  const result = finishBoss({
    roomId: parsed.data.roomId,
    hostSecret,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result.projection);
}
