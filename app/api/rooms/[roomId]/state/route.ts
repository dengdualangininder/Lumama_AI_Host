import { NextResponse } from "next/server";
import {
  getHostProjection,
  getPlayerProjection,
  getStageProjection,
  validateRoomHost,
} from "@/lib/store/memory";
import { getHostSecretFromRequest } from "@/lib/store/auth";

type StateRouteContext = {
  params: Promise<{ roomId: string }>;
};

export async function GET(request: Request, { params }: StateRouteContext) {
  const { roomId } = await params;
  const url = new URL(request.url);
  const view = url.searchParams.get("view") ?? "stage";

  if (!["stage", "player", "host"].includes(view)) {
    return NextResponse.json({ error: "invalid_view" }, { status: 400 });
  }

  if (view === "stage") {
    try {
      return NextResponse.json(getStageProjection(roomId));
    } catch (error) {
      return stateErrorResponse(error, "room_not_found", 404);
    }
  }

  if (view === "host") {
    const auth = validateRoomHost(roomId, getHostSecretFromRequest(request));
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    return NextResponse.json(getHostProjection(roomId));
  }

  const playerId = url.searchParams.get("playerId");
  const roomEpoch = url.searchParams.get("roomEpoch");
  const playerSecret = request.headers.get("x-vibestage-player-secret");
  if (!playerId || !playerSecret || !roomEpoch) {
    return NextResponse.json({ error: "player_auth_required" }, { status: 401 });
  }
  try {
    return NextResponse.json(
      getPlayerProjection(roomId, playerId, playerSecret, roomEpoch),
    );
  } catch (error) {
    return stateErrorResponse(error, "player_not_joined", 403);
  }
}

function stateErrorResponse(error: unknown, fallbackCode: string, fallbackStatus: number) {
  const status =
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
      ? error.status
      : fallbackStatus;
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : fallbackCode;
  return NextResponse.json({ error: code }, { status });
}
