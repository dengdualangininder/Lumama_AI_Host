"use client";

import { useEffect, useRef, useState } from "react";
import type { StageProofSummary } from "@/lib/game/types";

type RealtimeMCStatusValue = "idle" | "connecting" | "live" | "fallback";

type ProofPayload = {
  proofId?: string;
  tech?: "realtime-webrtc";
  source?: StageProofSummary["source"];
  status?: StageProofSummary["status"];
  realtimeState?: StageProofSummary["realtimeState"];
  realtimeEndpoint?: StageProofSummary["realtimeEndpoint"];
  realtimeCallIdHash?: string;
  redactedFailureCode?: string;
  fallbackReason?: string;
  createdAt?: string;
};

type RoutePayload = {
  value?: string;
  proofId?: string;
  proof?: ProofPayload;
  realtimeState?: StageProofSummary["realtimeState"];
  realtimeCallsUrl?: string;
  error?: string;
};

type RealtimeMCStatusProps = {
  roomId: string;
  roomEpoch: string;
  onProofEvent?: (event: StageProofSummary) => void;
};

const REALTIME_CALLS_URL = "https://api.openai.com/v1/realtime/calls";

export function RealtimeMCStatus({
  roomId,
  roomEpoch,
  onProofEvent,
}: RealtimeMCStatusProps) {
  const [status, setStatus] = useState<RealtimeMCStatusValue>("idle");
  const [hasHostSecret, setHasHostSecret] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const hostSecretRef = useRef<string | null>(null);
  const statusRef = useRef<RealtimeMCStatusValue>("idle");

  useEffect(() => {
    const hostSecret = readHostSecret(roomId);
    hostSecretRef.current = hostSecret;
    setHasHostSecret(Boolean(hostSecret));

    return () => {
      peerRef.current?.close();
      peerRef.current = null;
      micStreamRef.current?.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    };
  }, [roomId]);

  function updateStatus(nextStatus: RealtimeMCStatusValue) {
    statusRef.current = nextStatus;
    setStatus(nextStatus);
  }

  async function startRealtime() {
    if (statusRef.current === "connecting") {
      return;
    }

    const hostSecret = readHostSecret(roomId);
    hostSecretRef.current = hostSecret;
    setHasHostSecret(Boolean(hostSecret));
    updateStatus("connecting");

    let browserProofStarted = false;
    let browserFailureRecorded = false;

    try {
      if (!("RTCPeerConnection" in window)) {
        throw new RealtimeBrowserError("webrtc_unavailable");
      }

      const sessionResponse = await fetch("/api/realtime/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId, roomEpoch, hostSecret }),
      });
      const sessionPayload = await readJsonPayload(sessionResponse);
      publishRouteProof(sessionPayload);

      if (!sessionResponse.ok || typeof sessionPayload.value !== "string") {
        throw new RealtimeBrowserError(
          sessionPayload.error ?? `session_http_${sessionResponse.status}`,
        );
      }

      const peer = new RTCPeerConnection();
      peerRef.current?.close();
      peerRef.current = peer;

      peer.ontrack = (event) => {
        const [stream] = event.streams;
        if (audioRef.current && stream) {
          audioRef.current.srcObject = stream;
          void audioRef.current.play().catch(() => undefined);
        }
      };
      peer.onconnectionstatechange = () => {
        if (
          peer.connectionState === "failed" ||
          peer.connectionState === "closed"
        ) {
          updateStatus("fallback");
        }
      };

      // Capture the host microphone so the MC can HEAR the user and reply
      // conversationally (the session's server VAD auto-responds to speech).
      micStreamRef.current?.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
      try {
        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        micStreamRef.current = micStream;
        micStream
          .getAudioTracks()
          .forEach((track) => peer.addTrack(track, micStream));
      } catch {
        // Mic blocked/unavailable: stay listen-only so the MC can still speak.
        try {
          peer.addTransceiver("audio", { direction: "recvonly" });
        } catch {
          // Data channel below still negotiates the session.
        }
      }
      const eventChannel = peer.createDataChannel("oai-events");
      eventChannel.onopen = () => {
        // This flow never opens the microphone (recvonly audio), so the model
        // would otherwise stay silent. Explicitly request a spoken response so
        // the MC greets the room over the OpenAI Realtime API.
        eventChannel.send(
          JSON.stringify({
            type: "response.create",
            response: {
              instructions:
                "Welcome the audience to VibeStage Boss Rush in two upbeat sentences and tell players to submit their attacks now.",
            },
          }),
        );
      };

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      browserProofStarted = true;
      await recordProof("offer_created");

      if (!offer.sdp) {
        throw new RealtimeBrowserError("missing_offer_sdp");
      }

      await recordProof("webrtc_auth_attempted");
      const sdpResponse = await fetch(
        sessionPayload.realtimeCallsUrl ?? REALTIME_CALLS_URL,
        {
          method: "POST",
          body: offer.sdp,
          headers: {
            Authorization: `Bearer ${sessionPayload.value}`,
            "Content-Type": "application/sdp",
          },
        },
      );

      const callIdHash = await hashCallIdFromLocation(
        sdpResponse.headers.get("location"),
      );

      if (!sdpResponse.ok) {
        await recordProof("failed_with_code", {
          callIdHash,
          errorCode: `http_${sdpResponse.status}`,
        });
        browserFailureRecorded = true;
        throw new RealtimeBrowserError(`calls_http_${sdpResponse.status}`);
      }

      const answerSdp = await sdpResponse.text();
      await peer.setRemoteDescription({ type: "answer", sdp: answerSdp });
      await recordProof("live", { callIdHash });
      updateStatus("live");
    } catch (error) {
      updateStatus("fallback");
      if (browserProofStarted && !browserFailureRecorded) {
        await recordProof("failed_with_code", {
          errorCode:
            error instanceof RealtimeBrowserError
              ? error.code
              : "browser_realtime_error",
        });
      }
    }
  }

  async function recordProof(
    realtimeState: StageProofSummary["realtimeState"],
    details: { callIdHash?: string; errorCode?: string } = {},
  ) {
    if (!realtimeState) {
      return;
    }

    const response = await fetch("/api/realtime/proof", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roomId,
        roomEpoch,
        hostSecret: hostSecretRef.current,
        realtimeState,
        callIdHash: details.callIdHash,
        errorCode: details.errorCode,
      }),
    }).catch(() => null);

    if (!response) {
      return;
    }

    const payload = await readJsonPayload(response);
    publishRouteProof(payload);
  }

  function publishRouteProof(payload: RoutePayload) {
    const proof = payload.proof;
    const proofId = proof?.proofId ?? payload.proofId;
    const realtimeState = proof?.realtimeState ?? payload.realtimeState;
    if (!proofId || !realtimeState) {
      return;
    }

    onProofEvent?.({
      proofId,
      tech: "realtime-webrtc",
      source: proof?.source ?? "realtime-webrtc",
      status: proof?.status ?? statusFromRealtimeState(realtimeState),
      realtimeState,
      realtimeEndpoint: proof?.realtimeEndpoint,
      realtimeCallIdHash: proof?.realtimeCallIdHash,
      redactedFailureCode: proof?.redactedFailureCode,
      fallbackReason: proof?.fallbackReason,
      createdAt: proof?.createdAt ?? new Date().toISOString(),
    });
  }

  return (
    <section className="realtime-status" data-state={status}>
      <div>
        <p className="eyebrow">Realtime MC</p>
        <strong>{status}</strong>
      </div>
      <button
        type="button"
        className="secondary"
        disabled={status === "connecting"}
        onClick={startRealtime}
      >
        Start Realtime MC
      </button>
      {!hasHostSecret ? <p className="realtime-note">host auth required</p> : null}
      <audio ref={audioRef} autoPlay playsInline />
    </section>
  );
}

function readHostSecret(roomId: string) {
  if (typeof window === "undefined") {
    return null;
  }
  return window.sessionStorage.getItem(`vibestage:${roomId}:host`);
}

async function readJsonPayload(response: Response): Promise<RoutePayload> {
  return (await response.json().catch(() => ({}))) as RoutePayload;
}

function statusFromRealtimeState(
  realtimeState: StageProofSummary["realtimeState"],
): StageProofSummary["status"] {
  if (realtimeState === "live" || realtimeState === "token_minted") {
    return "success";
  }
  if (
    realtimeState === "offer_created" ||
    realtimeState === "webrtc_auth_attempted"
  ) {
    return "incomplete";
  }
  return "failed";
}

async function hashCallIdFromLocation(location: string | null) {
  const callId = location?.match(/\/realtime\/calls\/([^/?#]+)/u)?.[1];
  if (!callId || !globalThis.crypto?.subtle) {
    return undefined;
  }

  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(callId),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}

class RealtimeBrowserError extends Error {
  code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
  }
}
