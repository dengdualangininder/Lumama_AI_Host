"use client";

import { useEffect, useMemo, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { OpenAIProofPanel } from "@/components/stage/OpenAIProofPanel";
import { RealtimeMCStatus } from "@/components/stage/RealtimeMCStatus";
import type { HostProjection, StageProjection } from "@/lib/game/types";

type StageClientProps = {
  projection: StageProjection;
};

type Projection = StageProjection | HostProjection;
type ResetResponse = {
  roomId: string;
  hostSecret: string;
  stagePath?: string;
};
type HostActionResponse =
  | Projection
  | ResetResponse
  | {
      projection?: Projection;
      roomId?: string;
      hostSecret?: string;
      stagePath?: string;
      error?: string;
    };

export function StageClient({ projection }: StageClientProps) {
  const [current, setCurrent] = useState<Projection>(projection);
  const [hostSecret, setHostSecret] = useState<string | null>(null);
  const [directUrl, setDirectUrl] = useState(`/play/${projection.roomId}`);
  const [qrBlocked, setQrBlocked] = useState(false);
  const [actionStatus, setActionStatus] = useState("");
  const { boss, proofEvents, roomCode, roomId, visualAsset } = current;
  const isHost = current.view === "host";
  const hpPercent = Math.max(0, Math.round((boss.hp / boss.maxHp) * 100));
  const topLeader = current.leaderboard[0] ?? null;

  useEffect(() => {
    const stored = sessionStorage.getItem(`vibestage:${projection.roomId}:host`);
    setHostSecret(stored);
    const baseUrl = resolveBaseUrl();
    setQrBlocked(isLocalBaseUrl(baseUrl));
    setDirectUrl(`${baseUrl}/play/${projection.roomId}`);
  }, [projection.roomId]);

  useEffect(() => {
    let ignore = false;
    let timer: number | undefined;

    async function poll() {
      try {
        const secret =
          hostSecret ??
          sessionStorage.getItem(`vibestage:${projection.roomId}:host`);
        const url = secret
          ? `/api/rooms/${projection.roomId}/state?view=host`
          : `/api/rooms/${projection.roomId}/state?view=stage`;
        const response = await fetch(url, {
          headers: secret ? { "x-vibestage-host-secret": secret } : undefined,
        });
        if (response.ok) {
          const data = (await response.json()) as Projection;
          if (!ignore) {
            setCurrent((previous) =>
              data.stateVersion >= previous.stateVersion ? data : previous,
            );
          }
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
  }, [hostSecret, projection.roomId]);

  const activePrompt = useMemo(() => {
    if (!current.currentRound) {
      return "Create a room, invite players, then start the first attack round.";
    }
    return current.currentRound.prompt ?? current.currentRound.title;
  }, [current.currentRound]);

  async function hostAction(
    label: string,
    path: string,
    extraBody?: Record<string, unknown>,
  ) {
    const secret =
      hostSecret ?? sessionStorage.getItem(`vibestage:${projection.roomId}:host`);
    if (!secret) {
      setActionStatus("host secret missing");
      return false;
    }
    setActionStatus(`${label}...`);
    const response = await fetch(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-vibestage-host-secret": secret,
      },
      body: JSON.stringify({
        roomId: projection.roomId,
        ...extraBody,
      }),
    });
    const data = (await response.json().catch(() => ({}))) as HostActionResponse;
    if (!response.ok) {
      setActionStatus("error" in data && data.error ? data.error : "action_failed");
      return false;
    }
    if (path.endsWith("/reset") && isResetResponse(data)) {
      sessionStorage.removeItem(`vibestage:${projection.roomId}:host`);
      sessionStorage.setItem(`vibestage:${data.roomId}:host`, data.hostSecret);
      window.location.assign(data.stagePath ?? `/stage/${data.roomId}`);
      return true;
    }
    const nextProjection = getProjectionFromActionResponse(data);
    if (nextProjection) {
      setCurrent(nextProjection);
    }
    setActionStatus(`${label} complete`);
    return true;
  }

  async function scorePendingWithProof() {
    await hostAction("score pending", "/api/submissions/score", {
      action: "score_pending",
    });
  }

  async function runDemoStep() {
    if (current.view !== "host") {
      setActionStatus("host controls unavailable");
      return;
    }
    const action = current.hostControls.canSeedBots
      ? "seed_bots"
      : current.hostControls.canSeedAttack
        ? "seed_attack_for_current_round"
        : current.hostControls.canScorePending
          ? "score_pending"
          : "finish_boss_if_needed";
    await hostAction("demo step", "/api/admin/demo-step", { action });
  }

  return (
    <main className="stage-shell" aria-label="VibeStage stage screen">
      <section className="stage-main">
        <div className="stage-top">
          <div className="stage-title-block">
            <p className="eyebrow room-code">Room {roomCode}</p>
            <h1>{boss.name}</h1>
            <p className="player-copy">{activePrompt}</p>
          </div>
          <div className="hp-card">
            <p className="hp-label">Boss HP</p>
            <div className="hp-number">{boss.hp}</div>
            <div className="hp-track" aria-label={`Boss HP ${hpPercent}%`}>
              <span style={{ width: `${hpPercent}%` }} />
            </div>
            <div className="top-leader" aria-label="Top leaderboard">
              <span>{topLeader ? `#1 ${topLeader.displayName}` : "No players yet"}</span>
              <strong>{topLeader ? topLeader.score : 0}</strong>
            </div>
          </div>
        </div>
        <div className="boss-slot" data-visual-status={visualAsset.status}>
          {visualAsset.publicImageUrl ? (
            <img
              className="boss-image"
              src={visualAsset.publicImageUrl}
              alt={`${boss.name} generated by ${visualAsset.model}`}
            />
          ) : (
            <div className="boss-placeholder">
              <div className="boss-signal" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <p className="eyebrow">Boss signal</p>
              <h2>{boss.name}</h2>
              <p className="player-copy">
                gpt-image-2 asset {visualAsset.status}. Live generated art
                publishes here after host approval.
              </p>
              <p className="asset-meta">
                model {visualAsset.model} · prompt {visualAsset.promptHash}
              </p>
            </div>
          )}
          {current.status === "completed" ? (
            <div className="victory-banner">Boss defeated</div>
          ) : null}
        </div>
        <div className="stage-bottom">
          <section aria-labelledby="feed-title">
            <h2 id="feed-title">MC and tool feed</h2>
            <ul className="feed-list">
              {current.feed.slice(0, 5).map((event) => (
                <li key={event.id}>{event.message}</li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="leaderboard-title">
            <h2 id="leaderboard-title">Leaderboard</h2>
            <ul className="leaderboard-list">
              {current.leaderboard.length > 0 ? (
                current.leaderboard.map((entry) => (
                  <li key={entry.playerId}>
                    <span>{entry.rank}. {entry.displayName}</span>
                    <strong>{entry.score}</strong>
                  </li>
                ))
              ) : (
                <li>No players yet</li>
              )}
            </ul>
          </section>
        </div>
      </section>
      <aside className="stage-rail" aria-label="Join and proof rail">
        <section className="qr-panel">
          <p className="eyebrow">Join</p>
          {qrBlocked ? (
            <div className="qr-disabled">LAN URL required</div>
          ) : (
            <QRCodeCanvas value={directUrl} size={164} marginSize={2} />
          )}
          <p className="player-copy direct-url">
            {qrBlocked ? "Set LAN/tunnel URL on host screen" : directUrl}
          </p>
          {qrBlocked ? (
            <p className="form-hint">
              Set Phone base URL on the host screen. Localhost QR is not valid
              for judge phones.
            </p>
          ) : null}
        </section>
        <RealtimeMCStatus roomId={roomId} roomEpoch={current.roomEpoch} />
        <OpenAIProofPanel proofEvents={proofEvents} />
        <section className="host-controls">
          <p className="eyebrow">Demo ops</p>
          {isHost ? (
            <div className="control-stack">
              <button
                type="button"
                disabled={!current.hostControls.canSeedBots}
                onClick={() =>
                  hostAction("seed bots", "/api/admin/seed-bots", { count: 3 })
                }
              >
                Seed bots
              </button>
              <button
                type="button"
                disabled={!current.hostControls.canSeedAttack}
                onClick={() => hostAction("seed attack", "/api/admin/seed-attack")}
              >
                Seed attack
              </button>
              <button type="button" onClick={runDemoStep}>
                Demo step
              </button>
              <button
                type="button"
                disabled={!current.hostControls.canStartRound}
                onClick={() => hostAction("start round", "/api/rounds/start")}
              >
                Start round
              </button>
              <button
                type="button"
                disabled={!current.hostControls.canScorePending}
                onClick={scorePendingWithProof}
              >
                Score pending
              </button>
              <button
                type="button"
                onClick={() =>
                  hostAction("AI proof", "/api/submissions/score", {
                    action: "proof_smoke",
                  })
                }
              >
                AI proof
              </button>
              <button
                type="button"
                disabled={!current.hostControls.canGenerateVisual}
                onClick={() =>
                  hostAction("visual preflight", "/api/visuals/generate", {
                    action: "preflight",
                  })
                }
              >
                Visual preflight
              </button>
              <button
                type="button"
                disabled={!current.hostControls.canGenerateBossArt}
                onClick={() =>
                  hostAction("generate boss art", "/api/visuals/generate", {
                    action: "generate",
                  })
                }
              >
                Generate boss art
              </button>
              <button
                type="button"
                disabled={!current.hostControls.canApproveVisual}
                onClick={() =>
                  hostAction("approve visual", "/api/visuals/generate", {
                    action: "approve",
                  })
                }
              >
                Approve visual
              </button>
              <button
                type="button"
                disabled={!current.hostControls.canRejectVisual}
                onClick={() =>
                  hostAction("reject visual", "/api/visuals/generate", {
                    action: "reject",
                  })
                }
              >
                Reject visual
              </button>
              <button
                type="button"
                onClick={() => hostAction("finish boss", "/api/admin/finish-boss")}
              >
                Finish boss
              </button>
              <button
                type="button"
                onClick={() => hostAction("reset", "/api/admin/reset")}
              >
                Reset
              </button>
              <p className="form-hint">{actionStatus || "host controls ready"}</p>
            </div>
          ) : (
            <p className="player-copy">Host controls unlock in the host tab.</p>
          )}
        </section>
      </aside>
    </main>
  );
}

function isResetResponse(value: unknown): value is ResetResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    "roomId" in value &&
    "hostSecret" in value &&
    typeof value.roomId === "string" &&
    typeof value.hostSecret === "string"
  );
}

function getProjectionFromActionResponse(value: HostActionResponse) {
  if (isProjection(value)) {
    return value;
  }
  if (
    typeof value === "object" &&
    value !== null &&
    "projection" in value &&
    isProjection(value.projection)
  ) {
    return value.projection;
  }
  return null;
}

function isProjection(value: unknown): value is Projection {
  return (
    typeof value === "object" &&
    value !== null &&
    "view" in value &&
    (value.view === "stage" || value.view === "host")
  );
}

function resolveBaseUrl() {
  const selected = sessionStorage.getItem("vibestage:appBaseUrl");
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  return normalizeBaseUrl(selected || configured || window.location.origin);
}

function normalizeBaseUrl(value: string) {
  return value.trim().replace(/\/+$/u, "");
}

function isLocalBaseUrl(value: string) {
  try {
    const host = new URL(value).hostname.replace(/^\[|\]$/gu, "");
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "0.0.0.0"
    );
  } catch {
    return true;
  }
}
