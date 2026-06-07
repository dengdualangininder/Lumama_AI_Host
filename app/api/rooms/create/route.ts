import { NextResponse } from "next/server";
import { z } from "zod";
import { createRoom } from "@/lib/store/memory";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/store/rate-limit";

const CreateRoomBody = z.object({
  theme: z.string().trim().min(1).max(120).optional(),
});

export async function POST(request: Request) {
  const globalRate = checkRateLimit("room-create:global", 30, 10 * 60_000);
  if (!globalRate.ok) {
    const limited = rateLimitResponse(globalRate);
    return NextResponse.json(limited.body, limited.init);
  }

  const rate = checkRateLimit(
    `room-create:${getClientIp(request)}`,
    5,
    10 * 60_000,
  );
  if (!rate.ok) {
    const limited = rateLimitResponse(rate);
    return NextResponse.json(limited.body, limited.init);
  }

  const parsed = CreateRoomBody.safeParse(
    await request.json().catch(() => ({})),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_room_create" }, { status: 400 });
  }

  return NextResponse.json(createRoom(parsed.data), { status: 201 });
}
