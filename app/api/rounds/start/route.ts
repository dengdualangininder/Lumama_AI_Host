import { NextResponse } from "next/server";
import { z } from "zod";
import { getHostSecretFromRequest } from "@/lib/store/auth";
import { startRound, validateRoomHost } from "@/lib/store/memory";
import { checkRateLimit, rateLimitResponse } from "@/lib/store/rate-limit";

const StartRoundBody = z.object({
  roomId: z.string().trim().min(1).max(80),
  hostSecret: z.string().optional(),
  roundId: z.string().trim().min(1).max(80).optional(),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const parsed = StartRoundBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_round_start" }, { status: 400 });
  }
  const hostSecret = getHostSecretFromRequest(request, parsed.data.hostSecret);
  const auth = validateRoomHost(parsed.data.roomId, hostSecret);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const rate = checkRateLimit(`round-start:${parsed.data.roomId}:host`, 12, 60_000);
  if (!rate.ok) {
    const limited = rateLimitResponse(rate);
    return NextResponse.json(limited.body, limited.init);
  }

  const result = startRound({
    ...parsed.data,
    hostSecret,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result.projection);
}
