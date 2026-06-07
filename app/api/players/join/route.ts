import { NextResponse } from "next/server";
import { z } from "zod";
import { joinPlayer } from "@/lib/store/memory";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/store/rate-limit";

const JoinBody = z.object({
  roomId: z.string().trim().min(1).max(80),
  displayName: z.string().trim().min(1).max(48),
  vibe: z.string().trim().max(80).optional(),
});

export async function POST(request: Request) {
  const parsed = JoinBody.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_join" }, { status: 400 });
  }
  const ip = getClientIp(request);
  const rate = checkRateLimit(`join:${ip}`, 10, 10 * 60_000);
  const roomRate = checkRateLimit(`join-room:${parsed.data.roomId}`, 20, 10 * 60_000);
  if (!rate.ok) {
    const limited = rateLimitResponse(rate);
    return NextResponse.json(limited.body, limited.init);
  }
  if (!roomRate.ok) {
    const limited = rateLimitResponse(roomRate);
    return NextResponse.json(limited.body, limited.init);
  }

  const result = joinPlayer(parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result, { status: 201 });
}
