import "server-only";

import crypto from "node:crypto";
import { deflateSync } from "node:zlib";
import { fallbackRoleCard, fallbackScoreResult } from "@/lib/ai/fallbacks";
import { hashForProof } from "@/lib/ai/client";
import { buildScoreResultProof, type ScoreContext, type ScoreResult } from "@/lib/ai/schemas";
import {
  validateCanvasImageInput,
  type VisionScoreContext,
} from "@/lib/ai/vision";
import {
  DEFAULT_BOSS_NAME,
  DEFAULT_ROOM_EPOCH,
  DEFAULT_THEME,
  EVENT_WINDOW_START,
} from "@/lib/game/seed";
import type {
  BossConfig,
  FeedEvent,
  HostProjection,
  LeaderboardEntry,
  OpenAIProofEvent,
  Player,
  PlayerProjection,
  PublicProofEvent,
  PublicRound,
  PublicVisualAsset,
  RoleCard,
  RoundConfig,
  RoundInputType,
  ScoreRecord,
  StageProjection,
  StageProofSummary,
  Submission,
  VisualAsset,
} from "@/lib/game/types";
import { validateIssuedSecret } from "@/lib/store/auth";
import { buildBossArtPrompt } from "@/lib/visuals/prompts";

type StoredPlayer = Player & {
  playerSecret: string;
};

type StoredRoom = {
  roomId: string;
  roomCode: string;
  roomEpoch: string;
  theme: string;
  hostSecret: string;
  status: StageProjection["status"];
  boss: BossConfig;
  rounds: RoundConfig[];
  currentRoundId: string | null;
  players: Map<string, StoredPlayer>;
  submissions: Map<string, Submission>;
  scores: Map<string, ScoreRecord>;
  feed: FeedEvent[];
  visualAsset: VisualAsset;
  stateVersion: number;
  nextSequence: number;
  createdAt: string;
};

type AuthenticatedRoom = {
  room: StoredRoom;
};

type AuthenticatedPlayer = AuthenticatedRoom & {
  player: StoredPlayer;
};

type StoreResult<T> =
  | ({ ok: true } & T)
  | { ok: false; status: number; error: string };

const rooms = new Map<string, StoredRoom>();
const tombstonedRoomIds = new Set<string>();
const proofEvents: OpenAIProofEvent[] = [];
const scoringLocks = new Set<string>();
const roomApplyLocks = new Set<string>();

export function getRoomEpoch(roomId = "demo") {
  const room = getRoomForRead(roomId);
  return room?.roomEpoch ?? DEFAULT_ROOM_EPOCH;
}

export function getScaffoldBoss(): BossConfig {
  return {
    name: DEFAULT_BOSS_NAME,
    description:
      "A playful boss that survives on vague pitches, quiet audiences, and unreadable product demos.",
    maxHp: 120,
    hp: 120,
    weaknesses: [
      "clear positioning",
      "visual proof",
      "audience participation",
      "fast product comprehension",
    ],
  };
}

export function getScaffoldRounds(): RoundConfig[] {
  return [
    {
      id: "round-text",
      key: "text_attack",
      title: "Text Attack",
      prompt:
        "Write one line that makes your product impossible to misunderstand.",
      inputType: "text",
      status: "locked",
    },
    {
      id: "round-sketch",
      key: "sketch_attack",
      title: "Sketch Attack",
      prompt: "Draw a weapon that defeats boring demos.",
      inputType: "canvas",
      status: "locked",
    },
  ];
}

export function createIdleVisualAsset(roomId: string): VisualAsset {
  const prompt = buildBossArtPrompt();
  return {
    id: `visual-${roomId}-boss-art`,
    roomId,
    type: "boss_art",
    status: "idle",
    model: "gpt-image-2",
    promptHash: prompt.promptHash,
    safePromptSummary: prompt.safePromptSummary,
    assetVersion: 0,
    createdAt: EVENT_WINDOW_START,
    eventWindowStart: EVENT_WINDOW_START,
    generatedDuringEventWindow: false,
  };
}

export function toPublicVisualAsset(asset: VisualAsset): PublicVisualAsset {
  return {
    id: asset.id,
    type: asset.type,
    status: asset.status,
    model: asset.model,
    promptHash: asset.promptHash,
    safePromptSummary: asset.safePromptSummary,
    publicImageUrl: asset.publicImageUrl,
    assetVersion: asset.assetVersion,
    errorCode: asset.errorCode,
    generatedAt: asset.generatedAt,
    generatedDuringEventWindow: asset.generatedDuringEventWindow,
    assetPathHash: asset.assetPathHash,
  };
}

export function createRoom(input?: { theme?: string }) {
  const roomId = createUniqueRoomId();
  const room = buildRoom(roomId, normalizeText(input?.theme, DEFAULT_THEME, 120));
  rooms.set(roomId, room);
  return {
    roomId: room.roomId,
    roomCode: room.roomCode,
    roomEpoch: room.roomEpoch,
    hostSecret: room.hostSecret,
    stagePath: `/stage/${room.roomId}`,
    playPath: `/play/${room.roomId}`,
  };
}

export function validateRoomHost(
  roomId: string,
  hostSecret: string | null,
): StoreResult<AuthenticatedRoom> {
  const room = rooms.get(roomId);
  if (!room) {
    return { ok: false, status: 404, error: "room_not_found" };
  }

  const auth = validateIssuedSecret(
    hostSecret,
    room.hostSecret,
    "host_auth_required",
    "invalid_host_secret",
  );
  if (!auth.ok) {
    return auth;
  }

  return { ok: true, room };
}

export function joinPlayer(input: {
  roomId: string;
  displayName: string;
  vibe?: string;
}) {
  const room = rooms.get(input.roomId);
  if (!room) {
    return { ok: false as const, status: 404, error: "room_not_found" };
  }
  if (room.status === "completed") {
    return { ok: false as const, status: 409, error: "room_completed" };
  }
  if (room.players.size >= 20) {
    return { ok: false as const, status: 429, error: "room_join_limit" };
  }

  const displayName = normalizeText(input.displayName, "Live Player", 48);
  const vibe = normalizeText(input.vibe, "fast and clear", 80);
  const playerId = newId("player");
  const playerSecret = newSecret("player");
  const role = createFallbackRole(displayName, vibe);
  const player: StoredPlayer = {
    id: playerId,
    displayName,
    vibe,
    kind: "human",
    score: 0,
    role,
    joinedAt: nowIso(),
    playerSecret,
  };
  room.players.set(playerId, player);
  addFeed(room, "player_joined", `${displayName} joined as ${role.name}.`);
  bump(room);

  return {
    ok: true as const,
    roomId: room.roomId,
    roomCode: room.roomCode,
    roomEpoch: room.roomEpoch,
    playerId,
    playerSecret,
    player: toPublicPlayer(player),
    role,
  };
}

export function validateRoomPlayer(input: {
  roomId: string;
  playerId: string | null;
  playerSecret: string | null;
  roomEpoch?: string | null;
}): StoreResult<AuthenticatedPlayer> {
  const room = rooms.get(input.roomId);
  if (!room) {
    return { ok: false, status: 404, error: "room_not_found" };
  }
  if (!input.playerId) {
    return { ok: false, status: 401, error: "player_auth_required" };
  }
  const player = room.players.get(input.playerId);
  const auth = validateIssuedSecret(
    input.playerSecret,
    player?.playerSecret,
    "player_auth_required",
    "invalid_player_secret",
  );
  if (!auth.ok) {
    return auth;
  }
  if (input.roomEpoch && input.roomEpoch !== room.roomEpoch) {
    return { ok: false, status: 409, error: "stale_room_epoch" };
  }
  return { ok: true, room, player: player as StoredPlayer };
}

export function validateRealtimeActor(input: {
  roomId: string;
  hostSecret: string | null;
  playerId?: string | null;
  playerSecret?: string | null;
  roomEpoch?: string | null;
}): StoreResult<AuthenticatedRoom & { actor: "host" | "player"; actorId: string }> {
  if (input.playerId || input.playerSecret) {
    const auth = validateRoomPlayer({
      roomId: input.roomId,
      playerId: input.playerId ?? null,
      playerSecret: input.playerSecret ?? null,
      roomEpoch: input.roomEpoch,
    });
    if (!auth.ok) {
      return auth;
    }
    if (auth.room.status !== "active") {
      return { ok: false, status: 409, error: "realtime_room_not_active" };
    }
    return {
      ok: true,
      room: auth.room,
      actor: "player",
      actorId: auth.player.id,
    };
  }
  const auth = validateRoomHost(input.roomId, input.hostSecret);
  if (!auth.ok) {
    return auth;
  }
  if (auth.room.status !== "active") {
    return { ok: false, status: 409, error: "realtime_room_not_active" };
  }
  return {
    ok: true,
    room: auth.room,
    actor: "host",
    actorId: "host",
  };
}

export function startRound(input: {
  roomId: string;
  hostSecret: string | null;
  roundId?: string;
}): StoreResult<{ projection: HostProjection }> {
  const auth = validateRoomHost(input.roomId, input.hostSecret);
  if (!auth.ok) {
    return auth;
  }
  const { room } = auth;
  if (room.status === "completed") {
    return { ok: false, status: 409, error: "room_completed" };
  }
  if (getCurrentRound(room)) {
    return { ok: false, status: 409, error: "round_already_active" };
  }
  if (hasPendingSubmissions(room)) {
    return { ok: false, status: 409, error: "pending_submissions" };
  }

  const round = room.rounds.find((candidate) => candidate.status === "locked") ?? null;
  if (!round) {
    return { ok: false, status: 409, error: "no_locked_round" };
  }
  if (input.roundId && input.roundId !== round.id) {
    return { ok: false, status: 409, error: "invalid_round_order" };
  }

  round.status = "active";
  room.currentRoundId = round.id;
  room.status = "active";
  addFeed(room, "round_started", `${round.title}: ${round.prompt}`);
  bump(room);

  return { ok: true, projection: getHostProjection(room.roomId) };
}

export function createSubmission(input: {
  roomId: string;
  playerId: string | null;
  playerSecret: string | null;
  roomEpoch?: string | null;
  type: RoundInputType;
  text?: string;
  imageDataUrl?: string;
}): StoreResult<{
  submission: Pick<
    Submission,
    "id" | "roundId" | "type" | "status" | "score" | "bossHpDelta" | "reason" | "mcLine"
  >;
  projection: PlayerProjection;
}> {
  const auth = validateRoomPlayer(input);
  if (!auth.ok) {
    return auth;
  }
  const { room, player } = auth;
  const round = getCurrentRound(room);
  if (!round || round.status !== "active") {
    return { ok: false, status: 409, error: "no_active_round" };
  }
  if (round.inputType !== input.type) {
    return { ok: false, status: 400, error: "wrong_submission_type" };
  }
  const playerRoundSubmissions = Array.from(room.submissions.values()).filter(
    (submission) =>
      submission.roundId === round.id &&
      submission.playerId === player.id &&
      submission.status !== "rejected",
  );
  const roomRoundSubmissions = Array.from(room.submissions.values()).filter(
    (submission) => submission.roundId === round.id && submission.status !== "rejected",
  );
  if (playerRoundSubmissions.length >= 2) {
    return { ok: false, status: 429, error: "player-round-submission-limit" };
  }
  if (roomRoundSubmissions.length >= 20) {
    return { ok: false, status: 429, error: "room-round-submission-limit" };
  }

  const existing = latestPlayerSubmission(room, player.id, round.id);
  if (existing && existing.status !== "rejected") {
    return {
      ok: true,
      submission: toPublicSubmission(existing),
      projection: getPlayerProjection(room.roomId, player.id, player.playerSecret),
    };
  }

  const submissionId = newId("sub");
  const text =
    input.type === "text"
      ? normalizeText(input.text, "", 180)
      : undefined;
  if (input.type === "text" && !text) {
    return { ok: false, status: 400, error: "empty_text_attack" };
  }
  const canvas =
    input.type === "canvas" ? validateCanvasImageInput(input.imageDataUrl) : null;
  if (canvas && !canvas.ok) {
    appendOpenAIProofEvent({
      roomId: room.roomId,
      tech: "vision",
      source: "direct-route-fallback",
      status: "failed",
      wrapper: "lib/ai/vision.ts",
      redactedFailureCode: canvas.error,
      fallbackReason: "canvas_validation_failed",
    });
    return { ok: false, status: 400, error: canvas.error };
  }
  if (canvas?.ok) {
    appendOpenAIProofEvent({
      roomId: room.roomId,
      tech: "vision",
      source: "direct-route-fallback",
      status: "incomplete",
      wrapper: "lib/ai/vision.ts",
      inputHash: hashForProof({
        roomId: room.roomId,
        playerId: player.id,
        bytes: canvas.bytes,
        mime: canvas.mime,
      }),
      mime: canvas.mime,
      width: canvas.width,
      height: canvas.height,
      blankCheck: canvas.blankCheck,
      imageDetail: "low",
      fallbackReason: "vision_scoring_deferred",
    });
  }

  const submission: Submission = {
    id: submissionId,
    roomId: room.roomId,
    roundId: round.id,
    playerId: player.id,
    type: input.type,
    text,
    imageDataUrl: input.imageDataUrl,
    status: "pending",
    createdAt: nowIso(),
  };
  room.submissions.set(submission.id, submission);
  addFeed(room, "submission_created", `${player.displayName} sent an attack.`);
  bump(room);

  return {
    ok: true,
    submission: toPublicSubmission(submission),
    projection: getPlayerProjection(room.roomId, player.id, player.playerSecret),
  };
}

export function applyFallbackScore(input: {
  roomId: string;
  submissionId: string;
  source?: ScoreRecord["source"];
}): StoreResult<{ submission: Submission; score: ScoreRecord }> {
  const fallback = fallbackScoreResult();
  const proof = buildScoreResultProof(input.roomId, fallback);
  appendOpenAIProofEvent(proof.event);
  if (!proof.parsed.success) {
    return { ok: false, status: 500, error: "score_schema_failed" };
  }
  return applyScoreResult({
    roomId: input.roomId,
    submissionId: input.submissionId,
    scoreResult: proof.parsed.data,
    source: input.source ?? "fallback",
  });
}

// Resolve which submission a host score call should target and its input type,
// so the score route can dispatch text -> Agents SDK and canvas -> vision.
// With no submissionId, picks the next pending submission in the active round.
export function resolveScoreTarget(input: {
  roomId: string;
  hostSecret: string | null;
  submissionId?: string | null;
}): StoreResult<{ submissionId: string; type: RoundInputType }> {
  const auth = validateRoomHost(input.roomId, input.hostSecret);
  if (!auth.ok) {
    return auth;
  }
  const { room } = auth;
  if (input.submissionId) {
    const submission = room.submissions.get(input.submissionId);
    if (!submission || submission.roomId !== room.roomId) {
      return { ok: false, status: 404, error: "submission_not_found" };
    }
    return { ok: true, submissionId: submission.id, type: submission.type };
  }
  const pending = Array.from(room.submissions.values()).find(
    (candidate) =>
      candidate.status === "pending" &&
      candidate.roundId === room.currentRoundId,
  );
  if (!pending) {
    return { ok: false, status: 409, error: "no_pending_submission" };
  }
  return { ok: true, submissionId: pending.id, type: pending.type };
}

export function getSubmissionScoringContext(input: {
  roomId: string;
  submissionId: string;
}): StoreResult<{ context: ScoreContext }> {
  const room = rooms.get(input.roomId);
  if (!room) {
    return { ok: false, status: 404, error: "room_not_found" };
  }
  const submission = room.submissions.get(input.submissionId);
  if (!submission || submission.roomId !== room.roomId) {
    return { ok: false, status: 404, error: "submission_not_found" };
  }

  const existingScore = room.scores.get(submission.id);
  if (existingScore) {
    return { ok: false, status: 409, error: "already_scored" };
  }
  if (scoringLocks.has(submission.id)) {
    return { ok: false, status: 409, error: "scoring_in_progress" };
  }
  if (room.status === "completed") {
    return { ok: false, status: 409, error: "already_completed" };
  }

  const player = room.players.get(submission.playerId);
  const round = room.rounds.find((candidate) => candidate.id === submission.roundId);
  if (!player || !round) {
    return { ok: false, status: 409, error: "invalid_submission_state" };
  }
  if (round.status !== "active" || room.currentRoundId !== submission.roundId) {
    return { ok: false, status: 409, error: "inactive_submission_round" };
  }
  if (submission.type !== "text" || !submission.text) {
    return { ok: false, status: 400, error: "text_submission_required" };
  }
  return {
    ok: true,
    context: {
      roomId: room.roomId,
      submissionId: submission.id,
      bossName: room.boss.name,
      bossHp: room.boss.hp,
      bossMaxHp: room.boss.maxHp,
      roundTitle: round.title,
      roundPrompt: round.prompt,
      playerDisplayName: player.displayName,
      attackText: submission.text,
    },
  };
}

export function getCanvasSubmissionScoringContext(input: {
  roomId: string;
  submissionId: string;
}): StoreResult<{ context: VisionScoreContext }> {
  const room = rooms.get(input.roomId);
  if (!room) {
    return { ok: false, status: 404, error: "room_not_found" };
  }
  const submission = room.submissions.get(input.submissionId);
  if (!submission || submission.roomId !== room.roomId) {
    return { ok: false, status: 404, error: "submission_not_found" };
  }

  const existingScore = room.scores.get(submission.id);
  if (existingScore) {
    return { ok: false, status: 409, error: "already_scored" };
  }
  if (scoringLocks.has(submission.id)) {
    return { ok: false, status: 409, error: "scoring_in_progress" };
  }
  if (room.status === "completed") {
    return { ok: false, status: 409, error: "already_completed" };
  }

  const player = room.players.get(submission.playerId);
  const round = room.rounds.find((candidate) => candidate.id === submission.roundId);
  if (!player || !round) {
    return { ok: false, status: 409, error: "invalid_submission_state" };
  }
  if (round.status !== "active" || room.currentRoundId !== submission.roundId) {
    return { ok: false, status: 409, error: "inactive_submission_round" };
  }
  if (submission.type !== "canvas" || !submission.imageDataUrl) {
    return { ok: false, status: 400, error: "canvas_submission_required" };
  }

  // Re-validate the stored payload so the vision context carries trusted
  // MIME/dimensions/blank-check without persisting them on the submission.
  const canvas = validateCanvasImageInput(submission.imageDataUrl);
  if (!canvas.ok) {
    return { ok: false, status: 400, error: canvas.error };
  }

  return {
    ok: true,
    context: {
      roomId: room.roomId,
      submissionId: submission.id,
      imageDataUrl: submission.imageDataUrl,
      mime: canvas.mime,
      width: canvas.width,
      height: canvas.height,
      blankCheck: "pass",
      bossName: room.boss.name,
      bossHp: room.boss.hp,
      bossMaxHp: room.boss.maxHp,
      roundTitle: round.title,
      roundPrompt: round.prompt,
      playerDisplayName: player.displayName,
    },
  };
}

export function applyScoreResult(input: {
  roomId: string;
  submissionId: string;
  scoreResult: ScoreResult;
  source: ScoreRecord["source"];
}): StoreResult<{ submission: Submission; score: ScoreRecord }> {
  const room = rooms.get(input.roomId);
  if (!room) {
    return { ok: false, status: 404, error: "room_not_found" };
  }
  const submission = room.submissions.get(input.submissionId);
  if (!submission || submission.roomId !== room.roomId) {
    return { ok: false, status: 404, error: "submission_not_found" };
  }

  const existingScore = room.scores.get(submission.id);
  if (existingScore) {
    return { ok: true, submission, score: existingScore };
  }
  if (scoringLocks.has(submission.id)) {
    return { ok: false, status: 409, error: "scoring_in_progress" };
  }
  if (room.status === "completed") {
    return { ok: false, status: 409, error: "already_completed" };
  }

  const roomEpoch = room.roomEpoch;
  const player = room.players.get(submission.playerId);
  const round = room.rounds.find((candidate) => candidate.id === submission.roundId);
  if (!player || !round) {
    return { ok: false, status: 409, error: "invalid_submission_state" };
  }
  if (round.status !== "active" || room.currentRoundId !== submission.roundId) {
    return { ok: false, status: 409, error: "inactive_submission_round" };
  }
  if (roomApplyLocks.has(room.roomId)) {
    return { ok: false, status: 409, error: "room_apply_in_progress" };
  }

  scoringLocks.add(submission.id);
  try {
    submission.status = "scoring";
    if (room.roomEpoch !== roomEpoch) {
      submission.status = "rejected";
      return { ok: false, status: 409, error: "stale_room_epoch" };
    }
    roomApplyLocks.add(room.roomId);
    const scoreResult = input.scoreResult;
    const score = clampInt(scoreResult.score, 0, 100);
    const bossHpDelta = Math.min(
      clampInt(scoreResult.bossHpDelta, 0, 20),
      room.boss.hp,
    );
    const scoredAt = nowIso();
    const scoreRecord: ScoreRecord = {
      id: newId("score"),
      submissionId: submission.id,
      playerId: player.id,
      roomId: room.roomId,
      score,
      bossHpDelta,
      reason: scoreResult.reason,
      mcLine: scoreResult.mcLine,
      source: input.source,
      createdAt: scoredAt,
    };
    room.scores.set(submission.id, scoreRecord);
    player.score += score;
    room.boss.hp = Math.max(0, room.boss.hp - bossHpDelta);
    submission.status = "scored";
    submission.score = score;
    submission.bossHpDelta = bossHpDelta;
    submission.reason = scoreResult.reason;
    submission.mcLine = scoreResult.mcLine;
    submission.scoredAt = scoredAt;
    addFeed(
      room,
      "score_attack",
      `${player.displayName} hits for ${bossHpDelta} HP. ${scoreResult.mcLine}`,
    );

    if (room.boss.hp === 0) {
      room.status = "completed";
      room.currentRoundId = null;
      for (const candidate of room.rounds) {
        if (candidate.status === "active") {
          candidate.status = "completed";
        }
      }
      addFeed(room, "boss_defeated", `${room.boss.name} is defeated.`);
    }
    completeRoundIfNoPending(room);
    bump(room);
    return { ok: true, submission, score: scoreRecord };
  } finally {
    roomApplyLocks.delete(room.roomId);
    scoringLocks.delete(submission.id);
  }
}

export function scorePending(input: {
  roomId: string;
  hostSecret: string | null;
}): StoreResult<{ scored: Array<{ submissionId: string; score: number }> }> {
  const auth = validateRoomHost(input.roomId, input.hostSecret);
  if (!auth.ok) {
    return auth;
  }
  const pending = Array.from(auth.room.submissions.values()).filter(
    (submission) =>
      submission.status === "pending" &&
      submission.roundId === auth.room.currentRoundId,
  );
  const scored: Array<{ submissionId: string; score: number }> = [];
  for (const submission of pending) {
    const result = applyFallbackScore({
      roomId: auth.room.roomId,
      submissionId: submission.id,
      source: "fallback",
    });
    if (result.ok) {
      scored.push({
        submissionId: result.submission.id,
        score: result.score.score,
      });
    }
  }
  const activeRound = getCurrentRound(auth.room);
  if (
    activeRound &&
    !Array.from(auth.room.submissions.values()).some(
      (submission) =>
        submission.roundId === activeRound.id && submission.status === "pending",
    )
  ) {
    activeRound.status = "completed";
    auth.room.currentRoundId = null;
    addFeed(auth.room, "system", `${activeRound.title} completed.`);
    bump(auth.room);
  }
  return { ok: true, scored };
}

export function finishBoss(input: {
  roomId: string;
  hostSecret: string | null;
}): StoreResult<{ projection: HostProjection }> {
  const auth = validateRoomHost(input.roomId, input.hostSecret);
  if (!auth.ok) {
    return auth;
  }
  const { room } = auth;
  if (room.status === "completed") {
    return { ok: true, projection: getHostProjection(room.roomId) };
  }
  room.boss.hp = 0;
  room.status = "completed";
  room.currentRoundId = null;
  for (const round of room.rounds) {
    if (round.status === "active") {
      round.status = "completed";
    }
  }
  addFeed(room, "boss_defeated", `${room.boss.name} was finished by host control.`);
  bump(room);
  return { ok: true, projection: getHostProjection(room.roomId) };
}

export function resetRoom(input: {
  roomId: string;
  hostSecret: string | null;
}): StoreResult<ReturnType<typeof createRoom>> {
  const auth = validateRoomHost(input.roomId, input.hostSecret);
  if (!auth.ok) {
    return auth;
  }
  for (const submissionId of auth.room.submissions.keys()) {
    scoringLocks.delete(submissionId);
  }
  roomApplyLocks.delete(auth.room.roomId);
  rooms.delete(input.roomId);
  tombstonedRoomIds.add(input.roomId);
  return { ok: true, ...createRoom({ theme: auth.room.theme }) };
}

export function getRoomVisualAsset(roomId: string): VisualAsset | null {
  return getExistingRoom(roomId)?.visualAsset ?? null;
}

export function updateRoomVisualAsset(roomId: string, asset: VisualAsset) {
  const room = getExistingRoom(roomId);
  if (!room) {
    return toPublicVisualAsset(asset);
  }
  room.visualAsset = asset;
  addFeed(room, "proof_event", `Boss visual status: ${asset.status}.`);
  bump(room);
  return toPublicVisualAsset(room.visualAsset);
}

export function appendOpenAIProofEvent(
  event: Omit<
    OpenAIProofEvent,
    "proofId" | "roomEpoch" | "stateVersion" | "createdAt"
  > & {
    roomEpoch?: string;
    stateVersion?: number;
  },
) {
  const room = getRoomForRead(event.roomId);
  const roomStateVersion = getRoomProofVersion(event.roomId) + 1;
  const next: OpenAIProofEvent = {
    ...event,
    proofId: `proof-${Date.now()}-${proofEvents.length + 1}`,
    roomEpoch: event.roomEpoch ?? room?.roomEpoch ?? DEFAULT_ROOM_EPOCH,
    stateVersion: event.stateVersion ?? roomStateVersion,
    createdAt: nowIso(),
  };
  proofEvents.push(next);
  return next;
}

export function getRoomProofVersion(roomId: string) {
  return proofEvents.filter((event) => event.roomId === roomId).length;
}

export function getRedactedProofEvents(roomId: string): PublicProofEvent[] {
  return proofEvents
    .filter((event) => event.roomId === roomId)
    .slice(-8)
    .map((event) => ({
      proofId: event.proofId,
      tech: event.tech,
      source: event.source,
      status: event.status,
      model: event.model,
      wrapper: event.wrapper,
      schemaName: event.schemaName,
      schemaHash: event.schemaHash,
      zodResult: event.zodResult,
      toolName: event.toolName,
      toolCallIdHash: event.toolCallIdHash,
      idempotencyKey: event.idempotencyKey,
      submissionId: event.submissionId,
      mime: event.mime,
      width: event.width,
      height: event.height,
      blankCheck: event.blankCheck,
      imageDetail: event.imageDetail,
      visualAssetId: event.visualAssetId,
      visualStatus: event.visualStatus,
      assetPathHash: event.assetPathHash,
      generatedDuringEventWindow: event.generatedDuringEventWindow,
      realtimeState: event.realtimeState,
      realtimeEndpoint: event.realtimeEndpoint,
      realtimeCallIdHash: event.realtimeCallIdHash,
      redactedFailureCode: event.redactedFailureCode,
      fallbackReason: event.fallbackReason,
      latencyMs: event.latencyMs,
      createdAt: event.createdAt,
    }));
}

export function getStageProofSummaries(roomId: string): StageProofSummary[] {
  return proofEvents
    .filter((event) => event.roomId === roomId)
    .slice(-8)
    .map((event) => ({
      proofId: event.proofId,
      tech: event.tech,
      source: event.source,
      status: event.status,
      schemaName: event.schemaName,
      zodResult: event.zodResult,
      toolName: event.toolName,
      requestIdHash: event.requestIdHash,
      responseIdHash: event.responseIdHash,
      outputHash: event.outputHash,
      realtimeState: event.realtimeState,
      realtimeEndpoint: event.realtimeEndpoint,
      realtimeCallIdHash: event.realtimeCallIdHash,
      redactedFailureCode: event.redactedFailureCode,
      fallbackReason: event.fallbackReason,
      createdAt: event.createdAt,
    }));
}

export function getStageProjection(roomId: string): StageProjection {
  const room = requireRoomForRead(roomId);
  return {
    view: "stage",
    roomId: room.roomId,
    roomCode: room.roomCode,
    roomEpoch: room.roomEpoch,
    status: room.status,
    stateVersion: projectionVersion(room),
    boss: room.boss,
    currentRound: toPublicRound(getCurrentRound(room)),
    leaderboard: getLeaderboard(room),
    feed: room.feed.slice(-8).reverse(),
    visualAsset: toPublicVisualAsset(room.visualAsset),
    proofEvents: getStageProofSummaries(room.roomId),
  };
}

export function getStageShellProjection(roomId: string): StageProjection {
  return {
    view: "stage",
    roomId,
    roomCode: roomId.replace(/[^a-z0-9]/gi, "").slice(-6).toUpperCase(),
    roomEpoch: DEFAULT_ROOM_EPOCH,
    status: "setup",
    stateVersion: 0,
    boss: getScaffoldBoss(),
    currentRound: null,
    leaderboard: [],
    feed: [
      {
        id: `feed-${roomId}-shell`,
        sequence: 0,
        type: "system",
        message: "Stage shell waiting for live room state.",
        createdAt: nowIso(),
      },
    ],
    visualAsset: toPublicVisualAsset(createIdleVisualAsset(roomId)),
    proofEvents: [],
  };
}

export function getInitialStageProjection(roomId: string): StageProjection {
  try {
    return getStageProjection(roomId);
  } catch {
    return getStageShellProjection(roomId);
  }
}

export function getHostProjection(roomId: string): HostProjection {
  const stage = getStageProjection(roomId);
  const room = requireRoomForRead(roomId);
  return {
    ...stage,
    view: "host",
    currentRound: getCurrentRound(room),
    rounds: room.rounds,
    proofEvents: getRedactedProofEvents(roomId),
    hostControls: {
      canStartRound:
        room.status !== "completed" &&
        !getCurrentRound(room) &&
        !hasPendingSubmissions(room) &&
        room.rounds.some((round) => round.status === "locked"),
      canScorePending: Array.from(room.submissions.values()).some(
        (submission) => submission.status === "pending",
      ),
      canReset: true,
      canGenerateVisual:
        room.visualAsset.status === "idle" ||
        room.visualAsset.status === "failed" ||
        room.visualAsset.status === "rejected",
      canGenerateBossArt:
        room.visualAsset.status === "idle" ||
        room.visualAsset.status === "pending" ||
        room.visualAsset.status === "failed" ||
        room.visualAsset.status === "rejected",
      canApproveVisual: room.visualAsset.status === "needs_approval",
      canRejectVisual: room.visualAsset.status === "needs_approval",
      canSeedBots:
        room.status !== "completed" &&
        room.players.size < 20 &&
        Array.from(room.players.values()).filter((player) => player.kind === "bot")
          .length < 5,
      canSeedAttack:
        room.status === "active" &&
        Boolean(getCurrentRound(room)) &&
        Array.from(room.players.values()).some((player) => player.kind === "bot"),
    },
  };
}

export function getPlayerProjection(
  roomId: string,
  playerId: string | null,
  playerSecret: string | null,
  roomEpoch?: string | null,
): PlayerProjection {
  const auth = validateRoomPlayer({ roomId, playerId, playerSecret, roomEpoch });
  if (!auth.ok) {
    throw Object.assign(new Error(auth.error), {
      status: auth.status,
      code: auth.error,
    });
  }
  const { room, player } = auth;
  const ownSubmission = latestPlayerSubmission(
    room,
    player.id,
    room.currentRoundId ?? "",
  );
  return {
    view: "player",
    roomId: room.roomId,
    roomEpoch: room.roomEpoch,
    stateVersion: projectionVersion(room),
    status: room.status,
    playerId: player.id,
    player: toPublicPlayer(player),
    role: player.role,
    currentRound: toPublicRound(getCurrentRound(room)),
    ownSubmissionStatus: ownSubmission?.status ?? null,
    ownSubmission: ownSubmission ? toPublicSubmission(ownSubmission) : null,
  };
}

export const getScaffoldStageProjection = getStageProjection;
export const getScaffoldHostProjection = getHostProjection;

const BOT_NAMES = [
  "Bot-Alpha",
  "Bot-Beta",
  "Bot-Gamma",
  "Bot-Delta",
  "Bot-Epsilon",
] as const;
const BOT_TEXT_PITCH =
  "One-tap payment that eliminates checkout abandonment - proven in 30 seconds.";

export function seedBotPlayers(input: {
  roomId: string;
  hostSecret: string | null;
  count?: number;
}): StoreResult<{
  added: number;
  players: Pick<Player, "id" | "displayName" | "kind">[];
}> {
  const auth = validateRoomHost(input.roomId, input.hostSecret);
  if (!auth.ok) {
    return auth;
  }
  const { room } = auth;
  if (room.status === "completed") {
    return { ok: false, status: 409, error: "room_completed" };
  }
  if (room.players.size >= 20) {
    return { ok: false, status: 429, error: "room_join_limit" };
  }

  const existingBots = Array.from(room.players.values()).filter(
    (player) => player.kind === "bot",
  );
  const canAdd = Math.min(5 - existingBots.length, 20 - room.players.size);
  if (canAdd <= 0) {
    return { ok: false, status: 409, error: "bot_limit_reached" };
  }

  const requestedCount = Math.min(input.count ?? 3, canAdd);
  const added: Pick<Player, "id" | "displayName" | "kind">[] = [];
  for (let index = 0; index < requestedCount; index += 1) {
    const name = BOT_NAMES[existingBots.length + index];
    if (!name) {
      break;
    }
    const playerId = newId("bot");
    const role = createFallbackRole(name, "demo automation");
    const player: StoredPlayer = {
      id: playerId,
      displayName: name,
      vibe: "demo automation",
      kind: "bot",
      score: 0,
      role,
      joinedAt: nowIso(),
      playerSecret: newSecret("player"),
    };
    room.players.set(playerId, player);
    added.push({ id: playerId, displayName: name, kind: "bot" });
  }

  if (added.length > 0) {
    addFeed(
      room,
      "player_joined",
      `${added.length} demo bot${added.length > 1 ? "s" : ""} joined.`,
    );
    bump(room);
  }
  return { ok: true, added: added.length, players: added };
}

export function seedBotTextAttack(input: {
  roomId: string;
  hostSecret: string | null;
}): StoreResult<{ submissionId: string }> {
  const auth = validateRoomHost(input.roomId, input.hostSecret);
  if (!auth.ok) {
    return auth;
  }
  const { room } = auth;
  const round = getCurrentRound(room);
  if (!round || round.status !== "active") {
    return { ok: false, status: 409, error: "no_active_round" };
  }
  if (round.inputType !== "text") {
    return { ok: false, status: 409, error: "wrong_submission_type" };
  }

  const bot = Array.from(room.players.values()).find(
    (player) => player.kind === "bot",
  );
  if (!bot) {
    return { ok: false, status: 409, error: "no_bot_player" };
  }

  const result = createSubmission({
    roomId: room.roomId,
    playerId: bot.id,
    playerSecret: bot.playerSecret,
    type: "text",
    text: BOT_TEXT_PITCH,
  });
  if (!result.ok) {
    return result;
  }
  return { ok: true, submissionId: result.submission.id };
}

export function seedBotCanvasAttack(input: {
  roomId: string;
  hostSecret: string | null;
}): StoreResult<{ submissionId: string; canvasDependency?: string }> {
  const auth = validateRoomHost(input.roomId, input.hostSecret);
  if (!auth.ok) {
    return auth;
  }
  const { room } = auth;
  const round = getCurrentRound(room);
  if (!round || round.status !== "active") {
    return { ok: false, status: 409, error: "no_active_round" };
  }
  if (round.inputType !== "canvas") {
    return { ok: false, status: 409, error: "wrong_submission_type" };
  }

  const bot = Array.from(room.players.values()).find(
    (player) => player.kind === "bot",
  );
  if (!bot) {
    return { ok: false, status: 409, error: "no_bot_player" };
  }

  const imageDataUrl = buildDemoCanvasDataUrl();
  const result = createSubmission({
    roomId: room.roomId,
    playerId: bot.id,
    playerSecret: bot.playerSecret,
    type: "canvas",
    imageDataUrl,
  });
  if (!result.ok) {
    const submissionId = newId("sub");
    const submission: Submission = {
      id: submissionId,
      roomId: room.roomId,
      roundId: round.id,
      playerId: bot.id,
      type: "canvas",
      imageDataUrl,
      status: "pending",
      createdAt: nowIso(),
    };
    room.submissions.set(submissionId, submission);
    addFeed(room, "submission_created", `${bot.displayName} sent a demo sketch.`);
    bump(room);
    return {
      ok: true,
      submissionId,
      canvasDependency: "canvas_validation_bypassed_pending_handoff_01",
    };
  }
  return { ok: true, submissionId: result.submission.id };
}

function buildRoom(roomId: string, theme: string): StoredRoom {
  const createdAt = nowIso();
  const room: StoredRoom = {
    roomId,
    roomCode: roomId.replace(/[^a-z0-9]/gi, "").slice(-6).toUpperCase(),
    roomEpoch: newId("epoch"),
    theme,
    hostSecret: newSecret("host"),
    status: "setup",
    boss: getScaffoldBoss(),
    rounds: getScaffoldRounds(),
    currentRoundId: null,
    players: new Map(),
    submissions: new Map(),
    scores: new Map(),
    feed: [],
    visualAsset: createIdleVisualAsset(roomId),
    stateVersion: 1,
    nextSequence: 1,
    createdAt,
  };
  addFeed(room, "room_created", `Room created for ${theme}.`);
  return room;
}

function getExistingRoom(roomId: string) {
  const existing = rooms.get(roomId);
  if (existing) {
    return existing;
  }
  return null;
}

function getRoomForRead(roomId: string) {
  const existing = getExistingRoom(roomId);
  if (existing) {
    return existing;
  }
  if (roomId !== "demo" || tombstonedRoomIds.has(roomId)) {
    return null;
  }
  const room = buildRoom(roomId, DEFAULT_THEME);
  room.roomEpoch = DEFAULT_ROOM_EPOCH;
  rooms.set(roomId, room);
  return room;
}

function requireRoomForRead(roomId: string) {
  const room = getRoomForRead(roomId);
  if (room) {
    return room;
  }
  const error = tombstonedRoomIds.has(roomId) ? "room_expired" : "room_not_found";
  const status = tombstonedRoomIds.has(roomId) ? 410 : 404;
  throw Object.assign(new Error(error), { status, code: error });
}

function createUniqueRoomId() {
  let roomId = "";
  do {
    roomId = `vbr-${crypto.randomBytes(4).toString("hex")}`;
  } while (rooms.has(roomId));
  return roomId;
}

function newId(prefix: string) {
  return `${prefix}-${crypto.randomBytes(8).toString("hex")}`;
}

function newSecret(prefix: string) {
  return `${prefix}_${crypto.randomBytes(24).toString("base64url")}`;
}

function nowIso() {
  return new Date().toISOString();
}

function normalizeText(value: unknown, fallback: string, maxLength: number) {
  const source = typeof value === "string" ? value : fallback;
  const collapsed = source.replace(/\s+/g, " ").trim();
  return (collapsed || fallback).slice(0, maxLength);
}

function createFallbackRole(displayName: string, vibe: string): RoleCard {
  const base = fallbackRoleCard(`${displayName} Strike Lead`);
  return {
    ...base,
    power: `Turns ${vibe} energy into obvious product value.`,
  };
}

function addFeed(room: StoredRoom, type: FeedEvent["type"], message: string) {
  room.feed.push({
    id: `feed-${room.roomId}-${room.nextSequence}`,
    sequence: room.nextSequence,
    type,
    message,
    createdAt: nowIso(),
  });
  room.nextSequence += 1;
  if (room.feed.length > 24) {
    room.feed.splice(0, room.feed.length - 24);
  }
}

function bump(room: StoredRoom) {
  room.stateVersion += 1;
}

function projectionVersion(room: StoredRoom) {
  return room.stateVersion + getRoomProofVersion(room.roomId);
}

function getCurrentRound(room: StoredRoom) {
  if (!room.currentRoundId) {
    return null;
  }
  return room.rounds.find((round) => round.id === room.currentRoundId) ?? null;
}

function hasPendingSubmissions(room: StoredRoom) {
  return Array.from(room.submissions.values()).some(
    (submission) => submission.status === "pending",
  );
}

function completeRoundIfNoPending(room: StoredRoom) {
  const activeRound = getCurrentRound(room);
  if (
    activeRound &&
    !Array.from(room.submissions.values()).some(
      (submission) =>
        submission.roundId === activeRound.id && submission.status === "pending",
    )
  ) {
    activeRound.status = "completed";
    room.currentRoundId = null;
    addFeed(room, "system", `${activeRound.title} completed.`);
  }
}

function toPublicRound(round: RoundConfig | null): PublicRound | null {
  if (!round) {
    return null;
  }
  return {
    id: round.id,
    key: round.key,
    title: round.title,
    inputType: round.inputType,
    status: round.status,
    prompt: round.status === "active" ? round.prompt : undefined,
  };
}

function getLeaderboard(room: StoredRoom): LeaderboardEntry[] {
  return Array.from(room.players.values())
    .sort((left, right) => right.score - left.score || left.joinedAt.localeCompare(right.joinedAt))
    .slice(0, 8)
    .map((player, index) => ({
      playerId: player.id,
      displayName: player.displayName,
      score: player.score,
      rank: index + 1,
      latestDelta: latestPlayerDelta(room, player.id),
    }));
}

function latestPlayerDelta(room: StoredRoom, playerId: string) {
  const latest = Array.from(room.scores.values())
    .filter((score) => score.playerId === playerId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
  return latest?.score;
}

function toPublicPlayer(player: StoredPlayer) {
  return {
    id: player.id,
    displayName: player.displayName,
    vibe: player.vibe,
    score: player.score,
    role: player.role,
  };
}

function latestPlayerSubmission(
  room: StoredRoom,
  playerId: string,
  roundId: string,
) {
  return Array.from(room.submissions.values())
    .filter(
      (submission) =>
        submission.playerId === playerId && submission.roundId === roundId,
    )
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
}

function toPublicSubmission(submission: Submission) {
  return {
    id: submission.id,
    roundId: submission.roundId,
    type: submission.type,
    status: submission.status,
    score: submission.score,
    bossHpDelta: submission.bossHpDelta,
    reason: submission.reason,
    mcLine: submission.mcLine,
  };
}

function clampInt(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

function buildDemoCanvasDataUrl(): string {
  const width = 16;
  const height = 16;
  const channels = 3;
  const rowBytes = width * channels;
  const raw = Buffer.alloc((rowBytes + 1) * height, 0xff);
  for (let y = 0; y < height; y += 1) {
    raw[y * (rowBytes + 1)] = 0;
  }
  for (let x = 1; x <= 8; x += 1) {
    const base = 1 + x * channels;
    raw[base] = 0xff;
    raw[base + 1] = 0x00;
    raw[base + 2] = 0x00;
  }

  const idat = deflateSync(raw, { level: 0 });
  const crcTable = buildCrc32Table();
  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 2;
  const png = Buffer.concat([
    signature,
    buildPngChunk("IHDR", ihdrData, crcTable),
    buildPngChunk("IDAT", idat, crcTable),
    buildPngChunk("IEND", Buffer.alloc(0), crcTable),
  ]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

function buildPngChunk(
  type: string,
  data: Buffer,
  crcTable: Uint32Array,
): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, "ascii");
  const crcValue = crc32(Buffer.concat([typeBuffer, data]), crcTable);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crcValue, 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function buildCrc32Table(): Uint32Array {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let cursor = n;
    for (let k = 0; k < 8; k += 1) {
      cursor = cursor & 1 ? 0xedb88320 ^ (cursor >>> 1) : cursor >>> 1;
    }
    table[n] = cursor;
  }
  return table;
}

function crc32(data: Buffer, table: Uint32Array): number {
  let cursor = 0xffffffff;
  for (let index = 0; index < data.length; index += 1) {
    cursor = (table[(cursor ^ (data[index] ?? 0)) & 0xff] ?? 0) ^ (cursor >>> 8);
  }
  return (cursor ^ 0xffffffff) >>> 0;
}
