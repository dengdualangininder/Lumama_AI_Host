"use client";

import { useEffect, useMemo, useState } from "react";
import { CanvasAttack } from "./CanvasAttack";
import type { PlayerProjection } from "@/lib/game/types";

type PlayerClientProps = {
  roomId: string;
};

type PlayerCredentials = {
  roomEpoch: string;
  playerId: string;
  playerSecret: string;
};

type PlayerFlowState =
  | "join"
  | "joining"
  | "roleLoading"
  | "waitingForRound"
  | "textReady"
  | "drawingReady"
  | "submitting"
  | "scoring"
  | "submitted"
  | "scored"
  | "errorRetry";

export function PlayerClient({ roomId }: PlayerClientProps) {
  const storageKey = `vibestage:${roomId}:player`;
  const [credentials, setCredentials] = useState<PlayerCredentials | null>(null);
  const [projection, setProjection] = useState<PlayerProjection | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [vibe, setVibe] = useState("");
  const [attackText, setAttackText] = useState("");
  const [flowState, setFlowState] = useState<PlayerFlowState>("join");
  const [error, setError] = useState("");

  useEffect(() => {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      return;
    }
    try {
      const saved = JSON.parse(raw) as PlayerCredentials;
      if (saved.playerId && saved.playerSecret && saved.roomEpoch) {
        setCredentials(saved);
        setFlowState("roleLoading");
      }
    } catch {
      localStorage.removeItem(storageKey);
    }
  }, [storageKey]);

  useEffect(() => {
    if (!credentials) {
      return;
    }
    const activeCredentials = credentials;
    let ignore = false;
    let timer: number | undefined;

    async function poll() {
      try {
        const next = await fetchPlayerProjection(activeCredentials);
        if (!ignore) {
          setProjection((previous) =>
            previous && previous.stateVersion > next.stateVersion
              ? previous
              : next,
          );
          setFlowState(flowForProjection(next));
          setError("");
        }
      } catch (caught) {
        if (!ignore) {
          localStorage.removeItem(storageKey);
          setCredentials(null);
          setProjection(null);
          setFlowState("join");
          setError(caught instanceof Error ? caught.message : "resume_failed");
        }
      } finally {
        if (!ignore) {
          timer = window.setTimeout(poll, 1000);
        }
      }
    }

    poll();
    return () => {
      ignore = true;
      if (timer) {
        window.clearTimeout(timer);
      }
    };
  }, [credentials, storageKey]);

  const currentRound = projection?.currentRound ?? null;
  const role = projection?.role ?? null;
  const canSubmitText =
    flowState === "textReady" && attackText.trim().length > 0 && !!credentials;
  const stateLabel = useMemo(() => flowState, [flowState]);

  async function joinRoom() {
    setFlowState("joining");
    setError("");
    try {
      const response = await fetch("/api/players/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId, displayName, vibe }),
      });
      const data = (await response.json()) as
        | (PlayerCredentials & { player?: unknown; role?: unknown })
        | { error?: string };
      if (!response.ok || !("playerId" in data)) {
        throw new Error("error" in data && data.error ? data.error : "join_failed");
      }
      const nextCredentials: PlayerCredentials = {
        roomEpoch: data.roomEpoch,
        playerId: data.playerId,
        playerSecret: data.playerSecret,
      };
      localStorage.setItem(storageKey, JSON.stringify(nextCredentials));
      setCredentials(nextCredentials);
      setFlowState("roleLoading");
    } catch (caught) {
      setFlowState("errorRetry");
      setError(caught instanceof Error ? caught.message : "join_failed");
    }
  }

  async function submitTextAttack() {
    if (!credentials) {
      return;
    }
    setFlowState("submitting");
    setError("");
    try {
      const response = await fetch("/api/submissions/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-vibestage-player-secret": credentials.playerSecret,
        },
        body: JSON.stringify({
          roomId,
          roomEpoch: credentials.roomEpoch,
          playerId: credentials.playerId,
          type: "text",
          text: attackText,
        }),
      });
      const data = (await response.json()) as
        | { projection?: PlayerProjection; error?: string }
        | PlayerProjection;
      if (!response.ok) {
        throw new Error("error" in data && data.error ? data.error : "submit_failed");
      }
      if ("projection" in data && data.projection) {
        setProjection(data.projection);
      }
      setFlowState("submitted");
      setAttackText("");
    } catch (caught) {
      setFlowState("errorRetry");
      setError(caught instanceof Error ? caught.message : "submit_failed");
    }
  }

  async function submitCanvasAttack(imageDataUrl: string) {
    if (!credentials) {
      return;
    }
    setFlowState("submitting");
    setError("");
    try {
      const response = await fetch("/api/submissions/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-vibestage-player-secret": credentials.playerSecret,
        },
        body: JSON.stringify({
          roomId,
          roomEpoch: credentials.roomEpoch,
          playerId: credentials.playerId,
          type: "canvas",
          imageDataUrl,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as
        | { projection?: PlayerProjection; error?: string }
        | PlayerProjection;
      if (!response.ok) {
        throw new Error(
          "error" in data && data.error ? data.error : "submit_failed",
        );
      }
      if ("projection" in data && data.projection) {
        setProjection(data.projection);
      }
      setFlowState("submitted");
    } catch (caught) {
      setFlowState("errorRetry");
      setError(caught instanceof Error ? caught.message : "submit_failed");
    }
  }

  async function fetchPlayerProjection(creds: PlayerCredentials) {
    const response = await fetch(
      `/api/rooms/${roomId}/state?view=player&playerId=${encodeURIComponent(
        creds.playerId,
      )}&roomEpoch=${encodeURIComponent(creds.roomEpoch)}`,
      {
        headers: {
          "x-vibestage-player-secret": creds.playerSecret,
        },
      },
    );
    const data = (await response.json().catch(() => ({}))) as
      | PlayerProjection
      | { error?: string };
    if (!response.ok || !("view" in data)) {
      throw new Error("error" in data && data.error ? data.error : "player_state_failed");
    }
    return data;
  }

  function resetLocalPlayer() {
    localStorage.removeItem(storageKey);
    setCredentials(null);
    setProjection(null);
    setFlowState("join");
    setError("");
  }

  return (
    <main className="player-shell">
      <section className="player-panel" aria-labelledby="player-title">
        <p className="eyebrow">Room {roomId}</p>
        <h1 id="player-title">Player Controller</h1>
        <p className="player-copy">
          {projection
            ? `Status ${projection.status} · score ${projection.player.score}`
            : "Join the Boss Rush room and wait for the host to start a round."}
        </p>
        <div className="player-state-strip" aria-label="Player flow states">
          <span>{stateLabel}</span>
          {currentRound ? <span>{currentRound.title}</span> : <span>no round</span>}
          {projection?.ownSubmissionStatus ? (
            <span>{projection.ownSubmissionStatus}</span>
          ) : null}
        </div>

        {!credentials ? (
          <div className="player-form" aria-label="Join form">
            <label htmlFor="player-name">Display name</label>
            <input
              id="player-name"
              name="playerName"
              autoComplete="nickname"
              inputMode="text"
              placeholder="Your name"
              required
              maxLength={48}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
            />
            <label htmlFor="player-vibe">Vibe</label>
            <input
              id="player-vibe"
              name="vibe"
              autoComplete="off"
              inputMode="text"
              placeholder="Clear, weird, tactical..."
              maxLength={80}
              value={vibe}
              onChange={(event) => setVibe(event.target.value)}
            />
            <button
              type="button"
              disabled={flowState === "joining" || displayName.trim().length === 0}
              onClick={joinRoom}
            >
              {flowState === "joining" ? "Joining..." : "Join room"}
            </button>
            {error ? <p className="form-hint">{error}</p> : null}
          </div>
        ) : (
          <div className="player-form" aria-label="Attack form">
            {role ? (
              <section className="role-card" aria-label="Role card">
                <p className="eyebrow">Role</p>
                <h2>{role.name}</h2>
                <p>{role.power}</p>
                <p className="form-hint">{role.attackStyle}</p>
              </section>
            ) : null}
            {currentRound?.inputType === "text" ? (
              <>
                <label htmlFor="attack-text">Text attack</label>
                <textarea
                  id="attack-text"
                  name="attackText"
                  maxLength={180}
                  value={attackText}
                  onChange={(event) => setAttackText(event.target.value)}
                  placeholder="One sharp line that defeats a boring demo"
                />
                <button
                  type="button"
                  disabled={!canSubmitText}
                  onClick={submitTextAttack}
                >
                  {flowState === "submitting" ? "Submitting..." : "Submit attack"}
                </button>
              </>
            ) : (
              <p className="form-hint">
                {currentRound?.inputType === "canvas"
                  ? "Sketch round live."
                  : "Waiting for the host to start the next attack round."}
              </p>
            )}
            <button type="button" className="secondary-button" onClick={resetLocalPlayer}>
              Rejoin
            </button>
            {error ? <p className="form-hint">{error}</p> : null}
          </div>
        )}
        <CanvasAttack
          disabled={
            currentRound?.inputType !== "canvas" ||
            flowState === "submitted" ||
            flowState === "scoring" ||
            flowState === "scored"
          }
          submitting={flowState === "submitting"}
          onSubmit={submitCanvasAttack}
        />
      </section>
    </main>
  );
}

function flowForProjection(projection: PlayerProjection): PlayerFlowState {
  if (projection.ownSubmissionStatus === "pending") {
    return "submitted";
  }
  if (projection.ownSubmissionStatus === "scoring") {
    return "scoring";
  }
  if (projection.ownSubmissionStatus === "scored") {
    return "scored";
  }
  if (projection.currentRound?.inputType === "text") {
    return "textReady";
  }
  if (projection.currentRound?.inputType === "canvas") {
    return "drawingReady";
  }
  return projection.role ? "waitingForRound" : "roleLoading";
}
