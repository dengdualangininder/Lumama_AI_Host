import { NextResponse } from "next/server";
import { z } from "zod";
import { getHostSecretFromRequest } from "@/lib/store/auth";
import {
  getHostProjection,
  seedBotPlayers,
  validateRoomHost,
} from "@/lib/store/memory";
import { checkRateLimit, rateLimitResponse } from "@/lib/store/rate-limit";

const SeedBotsBody = z.object({
  roomId: z.string().trim().min(1).max(80),
  hostSecret: z.string().optional(),
  count: z.number().int().min(1).max(5).optional(),
});

export async function POST(request: Request) {
  const parsed = SeedBotsBody.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_seed_bots" }, { status: 400 });
  }
  const hostSecret = getHostSecretFromRequest(request, parsed.data.hostSecret);
  const auth = validateRoomHost(parsed.data.roomId, hostSecret);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const rate = checkRateLimit(`seed-bots:${parsed.data.roomId}:host`, 10, 60_000);
  if (!rate.ok) {
    const limited = rateLimitResponse(rate);
    return NextResponse.json(limited.body, limited.init);
  }

  const result = seedBotPlayers({
    roomId: parsed.data.roomId,
    hostSecret,
    count: parsed.data.count,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    ...result,
    projection: getHostProjection(parsed.data.roomId),
  });
}
