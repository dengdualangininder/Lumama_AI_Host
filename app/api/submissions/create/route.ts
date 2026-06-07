import { NextResponse } from "next/server";
import { z } from "zod";
import { createSubmission, validateRoomPlayer } from "@/lib/store/memory";
import { checkRateLimit, rateLimitResponse } from "@/lib/store/rate-limit";

const CreateSubmissionBody = z.object({
  roomId: z.string().trim().min(1).max(80),
  roomEpoch: z.string().trim().min(1).max(80),
  playerId: z.string().trim().min(1).max(80),
  playerSecret: z.string().optional(),
  type: z.enum(["text", "canvas"]),
  text: z.string().max(180).optional(),
  imageDataUrl: z.string().max(800_000).optional(),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const parsed = CreateSubmissionBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_submission_create" },
      { status: 400 },
    );
  }
  const playerSecret =
    request.headers.get("x-vibestage-player-secret") ??
    parsed.data.playerSecret ??
    null;
  const auth = validateRoomPlayer({
    roomId: parsed.data.roomId,
    playerId: parsed.data.playerId,
    playerSecret,
    roomEpoch: parsed.data.roomEpoch,
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const rate = checkRateLimit(
    `submission:${parsed.data.roomId}:${parsed.data.playerId}`,
    4,
    60_000,
  );
  if (!rate.ok) {
    const limited = rateLimitResponse(rate);
    return NextResponse.json(limited.body, limited.init);
  }

  const result = createSubmission({
    ...parsed.data,
    playerSecret,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result, { status: 201 });
}
