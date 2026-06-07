import "server-only";

import {
  getRealtimeModel,
  hashForProof,
  hasOpenAIKey,
} from "@/lib/ai/client";
import type {
  OpenAIProofEvent,
  OpenAIProofStatus,
  RealtimeState,
} from "@/lib/game/types";
import { getHostSecretFromRequest } from "@/lib/store/auth";
import {
  appendOpenAIProofEvent,
  validateRealtimeActor,
} from "@/lib/store/memory";
import { checkRateLimit, rateLimitResponse } from "@/lib/store/rate-limit";

export type RealtimeAuthBody = {
  roomId?: string;
  hostSecret?: string;
  playerId?: string;
  playerSecret?: string;
  roomEpoch?: string;
};

export type RealtimeProofBody = RealtimeAuthBody & {
  realtimeState?: RealtimeState;
  callIdHash?: string;
  errorCode?: string;
};

type RoutePayload = Record<string, unknown>;

export type RealtimeRouteResult = {
  status: number;
  payload: RoutePayload;
  headers?: Record<string, string>;
};

type RealtimeClientSecretResponse = {
  value?: string;
  expires_at?: number;
  client_secret?: {
    value?: string;
    expires_at?: number;
  };
  id?: string;
  error?: {
    type?: string;
    code?: string;
  };
};

const REALTIME_CLIENT_SECRET_ENDPOINT =
  "https://api.openai.com/v1/realtime/client_secrets";
const REALTIME_CALLS_ENDPOINT = "https://api.openai.com/v1/realtime/calls";

function normalizeRoomId(roomId: unknown) {
  if (typeof roomId !== "string" || roomId.trim().length === 0) {
    return "demo";
  }
  return roomId.trim().slice(0, 80);
}

function publicProofPayload(proof: OpenAIProofEvent) {
  return {
    proofId: proof.proofId,
    tech: proof.tech,
    source: proof.source,
    status: proof.status,
    model: proof.model,
    realtimeState: proof.realtimeState,
    realtimeEndpoint: proof.realtimeEndpoint,
    realtimeCallIdHash: proof.realtimeCallIdHash,
    redactedFailureCode: proof.redactedFailureCode,
    fallbackReason: proof.fallbackReason,
    latencyMs: proof.latencyMs,
    createdAt: proof.createdAt,
  };
}

function routeRateLimitResponse(
  result: Extract<ReturnType<typeof checkRateLimit>, { ok: false }>,
): RealtimeRouteResult {
  const limited = rateLimitResponse(result);
  return {
    status: limited.init.status,
    payload: limited.body,
    headers: limited.init.headers,
  };
}

function sanitizeErrorCode(errorCode: unknown) {
  if (typeof errorCode !== "string") {
    return undefined;
  }
  const normalized = errorCode.trim().slice(0, 80);
  if (!/^[a-zA-Z0-9_.:-]+$/u.test(normalized)) {
    return "browser_realtime_error";
  }
  return normalized;
}

function normalizeClientHash(callIdHash: unknown) {
  if (typeof callIdHash !== "string") {
    return undefined;
  }
  const normalized = callIdHash.trim();
  if (!/^[a-fA-F0-9]{16,128}$/u.test(normalized)) {
    return null;
  }
  return normalized.toLowerCase();
}

function containsForbiddenProofMaterial(value: unknown): boolean {
  if (!value || typeof value !== "object") {
    return false;
  }

  const forbidden = new Set([
    "authorization",
    "client_secret",
    "clientSecret",
    "headers",
    "openaiResponse",
    "rawCallId",
    "sdp",
    "sessionDescription",
    "token",
    "value",
  ]);

  return Object.keys(value).some((key) => forbidden.has(key));
}

export async function createRealtimeClientSecret(
  request: Request,
  body: RealtimeAuthBody,
): Promise<RealtimeRouteResult> {
  const started = Date.now();
  const roomId = normalizeRoomId(body.roomId);
  const auth = validateRealtimeActor({
    roomId,
    hostSecret: getHostSecretFromRequest(request, body.hostSecret),
    playerId: body.playerId,
    playerSecret:
      body.playerSecret ?? request.headers.get("x-vibestage-player-secret"),
    roomEpoch: body.roomEpoch,
  });
  if (!auth.ok) {
    return { status: auth.status, payload: { error: auth.error } };
  }

  const rate = checkRateLimit(
    `realtime:${roomId}:${auth.actor}:${auth.actorId}`,
    auth.actor === "player" ? 3 : 10,
    10 * 60_000,
  );
  if (!rate.ok) {
    return routeRateLimitResponse(rate);
  }

  const model = getRealtimeModel();
  if (!hasOpenAIKey()) {
    const proof = appendOpenAIProofEvent({
      roomId,
      roomEpoch: auth.room.roomEpoch,
      tech: "realtime-webrtc",
      source: "direct-route-fallback",
      status: "incomplete",
      model,
      wrapper: "lib/ai/realtime.ts",
      realtimeState: "failed_with_code",
      realtimeEndpoint: "client_secrets",
      fallbackReason: "OPENAI_API_KEY_missing",
      latencyMs: Date.now() - started,
    });
    return {
      status: 503,
      payload: {
        status: proof.status,
        proofId: proof.proofId,
        proof: publicProofPayload(proof),
        realtimeState: proof.realtimeState,
        error: proof.fallbackReason,
      },
    };
  }

  try {
    const sessionConfig = {
      session: {
        type: "realtime",
        model,
        instructions:
          "You are the live MC host of VibeStage Boss Rush, an AI vibe-coding battle. Keep every spoken line to one or two high-energy English sentences. Never read code, secrets, or tokens aloud.",
        audio: { output: { voice: "marin" } },
      },
    };
    const safetyIdentifier = hashForProof({
      roomId,
      actor: auth.actor,
      actorId: auth.actorId,
    });
    const response = await fetch(REALTIME_CLIENT_SECRET_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
        "OpenAI-Safety-Identifier": safetyIdentifier,
      },
      body: JSON.stringify(sessionConfig),
      signal: AbortSignal.timeout(10_000),
    });

    const requestId = response.headers.get("x-request-id");
    const data = (await response.json().catch(() => ({}))) as
      RealtimeClientSecretResponse;
    const value = data.value ?? data.client_secret?.value;
    const expiresAt = data.expires_at ?? data.client_secret?.expires_at;

    if (!response.ok || !value) {
      const proof = appendOpenAIProofEvent({
        roomId,
        roomEpoch: auth.room.roomEpoch,
        tech: "realtime-webrtc",
        source: "realtime-webrtc",
        status: "failed",
        model,
        wrapper: "lib/ai/realtime.ts",
        requestIdHash: requestId ? hashForProof(requestId) : undefined,
        realtimeState: "failed_with_code",
        realtimeEndpoint: "client_secrets",
        redactedFailureCode:
          data.error?.code ?? data.error?.type ?? `http_${response.status}`,
        latencyMs: Date.now() - started,
      });
      return {
        status: 502,
        payload: {
          status: proof.status,
          proofId: proof.proofId,
          proof: publicProofPayload(proof),
          realtimeState: proof.realtimeState,
          error: proof.redactedFailureCode,
        },
      };
    }

    const proof = appendOpenAIProofEvent({
      roomId,
      roomEpoch: auth.room.roomEpoch,
      tech: "realtime-webrtc",
      source: "realtime-webrtc",
      status: "success",
      model,
      wrapper: "lib/ai/realtime.ts",
      requestIdHash: requestId ? hashForProof(requestId) : undefined,
      responseIdHash: data.id ? hashForProof(data.id) : undefined,
      realtimeState: "token_minted",
      realtimeEndpoint: "client_secrets",
      latencyMs: Date.now() - started,
    });

    return {
      status: 200,
      payload: {
        value,
        expiresAt,
        proofId: proof.proofId,
        proof: publicProofPayload(proof),
        realtimeEndpoint: "calls",
        realtimeCallsUrl: REALTIME_CALLS_ENDPOINT,
        model,
      },
      headers: {
        "Cache-Control": "no-store, private",
      },
    };
  } catch (error) {
    const proof = appendOpenAIProofEvent({
      roomId,
      roomEpoch: auth.room.roomEpoch,
      tech: "realtime-webrtc",
      source: "realtime-webrtc",
      status: "failed",
      model,
      wrapper: "lib/ai/realtime.ts",
      realtimeState: "failed_with_code",
      realtimeEndpoint: "client_secrets",
      redactedFailureCode:
        error instanceof Error ? error.name : "realtime_client_secret_error",
      latencyMs: Date.now() - started,
    });
    return {
      status: 502,
      payload: {
        status: proof.status,
        proofId: proof.proofId,
        proof: publicProofPayload(proof),
        realtimeState: proof.realtimeState,
        error: proof.redactedFailureCode,
      },
    };
  }
}

export function recordRealtimeBrowserProof(
  request: Request,
  body: RealtimeProofBody,
): RealtimeRouteResult {
  const roomId = normalizeRoomId(body.roomId);
  const auth = validateRealtimeActor({
    roomId,
    hostSecret: getHostSecretFromRequest(request, body.hostSecret),
    playerId: body.playerId,
    playerSecret:
      body.playerSecret ?? request.headers.get("x-vibestage-player-secret"),
    roomEpoch: body.roomEpoch,
  });
  if (!auth.ok) {
    return { status: auth.status, payload: { error: auth.error } };
  }

  const rate = checkRateLimit(
    `realtime-proof:${roomId}:${auth.actor}:${auth.actorId}`,
    30,
    60_000,
  );
  if (!rate.ok) {
    return routeRateLimitResponse(rate);
  }

  if (containsForbiddenProofMaterial(body)) {
    return {
      status: 400,
      payload: { error: "raw_realtime_material_rejected" },
    };
  }

  const realtimeState = body.realtimeState;
  if (
    !realtimeState ||
    ![
      "offer_created",
      "webrtc_auth_attempted",
      "live",
      "failed_with_code",
    ].includes(realtimeState)
  ) {
    return { status: 400, payload: { error: "invalid_realtime_state" } };
  }

  const normalizedCallIdHash = normalizeClientHash(body.callIdHash);
  if (normalizedCallIdHash === null) {
    return { status: 400, payload: { error: "invalid_call_id_hash" } };
  }

  const statusByState: Record<RealtimeState, OpenAIProofStatus> = {
    token_minted: "success",
    offer_created: "incomplete",
    webrtc_auth_attempted: "incomplete",
    live: "success",
    failed_with_code: "failed",
  };

  const proof = appendOpenAIProofEvent({
    roomId,
    roomEpoch: auth.room.roomEpoch,
    tech: "realtime-webrtc",
    source: "realtime-webrtc",
    status: statusByState[realtimeState],
    model: getRealtimeModel(),
    wrapper: "app/api/realtime/proof/route.ts",
    realtimeState,
    realtimeEndpoint: "calls",
    realtimeCallIdHash: normalizedCallIdHash ?? undefined,
    redactedFailureCode:
      realtimeState === "failed_with_code"
        ? sanitizeErrorCode(body.errorCode) ?? "browser_realtime_error"
        : undefined,
  });

  return {
    status: 200,
    payload: {
      status: proof.status,
      realtimeState: proof.realtimeState,
      proofId: proof.proofId,
      proof: publicProofPayload(proof),
    },
    headers: {
      "Cache-Control": "no-store, private",
    },
  };
}
