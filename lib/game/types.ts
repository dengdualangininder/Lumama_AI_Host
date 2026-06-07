export type RoomStatus = "setup" | "active" | "completed";
export type RoundStatus = "locked" | "active" | "completed";
export type RoundInputType = "text" | "canvas";
export type PlayerKind = "human" | "bot";
export type SubmissionStatus = "pending" | "scoring" | "scored" | "rejected";
export type VisualAssetStatus =
  | "idle"
  | "pending"
  | "needs_approval"
  | "published"
  | "rejected"
  | "failed";

export type OpenAIProofTech =
  | "agents-sdk"
  | "function-tool"
  | "structured-output"
  | "vision"
  | "gpt-image-2"
  | "realtime-webrtc";

export type OpenAIProofStatus =
  | "success"
  | "fallback"
  | "failed"
  | "incomplete";

export type VisualAssetType =
  | "boss_art"
  | "victory_poster"
  | "role_crest"
  | "share_card"
  | "og_card"
  | "demo_hero";

export type BossConfig = {
  name: string;
  description: string;
  maxHp: number;
  hp: number;
  weaknesses: string[];
};

export type RoundConfig = {
  id: string;
  key: "text_attack" | "sketch_attack";
  title: string;
  prompt: string;
  inputType: RoundInputType;
  status: RoundStatus;
};

export type PublicRound = Pick<
  RoundConfig,
  "id" | "key" | "title" | "inputType" | "status"
> & {
  prompt?: string;
};

export type RoleCard = {
  name: string;
  power: string;
  attackStyle: string;
  generatedBy: "fallback" | "openai";
};

export type Player = {
  id: string;
  displayName: string;
  vibe: string;
  kind: PlayerKind;
  score: number;
  role: RoleCard;
  joinedAt: string;
};

export type Submission = {
  id: string;
  roomId: string;
  roundId: string;
  playerId: string;
  type: RoundInputType;
  text?: string;
  imageDataUrl?: string;
  status: SubmissionStatus;
  score?: number;
  bossHpDelta?: number;
  reason?: string;
  mcLine?: string;
  createdAt: string;
  scoredAt?: string;
};

export type ScoreRecord = {
  id: string;
  submissionId: string;
  playerId: string;
  roomId: string;
  score: number;
  bossHpDelta: number;
  reason: string;
  mcLine: string;
  source: "fallback" | "agents-sdk" | "vision";
  createdAt: string;
};

export type LeaderboardEntry = {
  playerId: string;
  displayName: string;
  score: number;
  rank: number;
  latestDelta?: number;
};

export type FeedEvent = {
  id: string;
  sequence: number;
  type:
    | "room_created"
    | "player_joined"
    | "round_started"
    | "submission_created"
    | "score_attack"
    | "boss_defeated"
    | "proof_event"
    | "system";
  message: string;
  createdAt: string;
};

export type VisualAsset = {
  id: string;
  roomId: string;
  type: VisualAssetType;
  status: VisualAssetStatus;
  model: "gpt-image-2";
  promptHash: string;
  safePromptSummary?: string;
  draftImageUrl?: string;
  publicImageUrl?: string;
  assetVersion: number;
  errorCode?: string;
  createdAt: string;
  generatedAt?: string;
  eventWindowStart: string;
  eventWindowEnd?: string;
  generatedDuringEventWindow: boolean;
  assetPathHash?: string;
};

export type PublicVisualAsset = Pick<
  VisualAsset,
  | "id"
  | "type"
  | "status"
  | "model"
  | "promptHash"
  | "safePromptSummary"
  | "publicImageUrl"
  | "assetVersion"
  | "errorCode"
  | "generatedAt"
  | "generatedDuringEventWindow"
  | "assetPathHash"
>;

export type RealtimeState =
  | "token_minted"
  | "offer_created"
  | "webrtc_auth_attempted"
  | "live"
  | "failed_with_code";

export type OpenAIProofEvent = {
  proofId: string;
  roomId: string;
  roomEpoch: string;
  stateVersion: number;
  tech: OpenAIProofTech;
  source: OpenAIProofTech | "direct-route-fallback";
  status: OpenAIProofStatus;
  model?: string;
  wrapper: string;
  requestIdHash?: string;
  responseIdHash?: string;
  inputHash?: string;
  outputHash?: string;
  schemaName?: string;
  schemaHash?: string;
  zodResult?: "pass" | "fail";
  toolName?: string;
  toolCallIdHash?: string;
  idempotencyKey?: string;
  submissionId?: string;
  mime?: "image/png" | "image/jpeg" | "image/webp";
  width?: number;
  height?: number;
  blankCheck?: "pass" | "fail";
  imageDetail?: "low" | "high" | "auto";
  visualAssetId?: string;
  visualStatus?: VisualAssetStatus;
  assetPathHash?: string;
  generatedDuringEventWindow?: boolean;
  realtimeState?: RealtimeState;
  realtimeEndpoint?: "client_secrets" | "calls" | "unified_calls";
  realtimeCallIdHash?: string;
  redactedFailureCode?: string;
  fallbackReason?: string;
  latencyMs?: number;
  createdAt: string;
};

export type PublicProofEvent = Pick<
  OpenAIProofEvent,
  | "proofId"
  | "tech"
  | "source"
  | "status"
  | "model"
  | "wrapper"
  | "schemaName"
  | "schemaHash"
  | "zodResult"
  | "toolName"
  | "toolCallIdHash"
  | "idempotencyKey"
  | "submissionId"
  | "mime"
  | "width"
  | "height"
  | "blankCheck"
  | "imageDetail"
  | "visualAssetId"
  | "visualStatus"
  | "assetPathHash"
  | "generatedDuringEventWindow"
  | "realtimeState"
  | "realtimeEndpoint"
  | "realtimeCallIdHash"
  | "redactedFailureCode"
  | "fallbackReason"
  | "latencyMs"
  | "createdAt"
>;

export type StageProofSummary = Pick<
  OpenAIProofEvent,
  | "proofId"
  | "tech"
  | "source"
  | "status"
  | "schemaName"
  | "zodResult"
  | "toolName"
  | "requestIdHash"
  | "responseIdHash"
  | "outputHash"
  | "realtimeState"
  | "realtimeEndpoint"
  | "realtimeCallIdHash"
  | "redactedFailureCode"
  | "fallbackReason"
  | "createdAt"
>;

export type StageProjection = {
  view: "stage";
  roomId: string;
  roomCode: string;
  roomEpoch: string;
  status: RoomStatus;
  stateVersion: number;
  boss: BossConfig;
  currentRound: PublicRound | null;
  leaderboard: LeaderboardEntry[];
  feed: FeedEvent[];
  visualAsset: PublicVisualAsset;
  proofEvents: StageProofSummary[];
};

export type PlayerProjection = {
  view: "player";
  roomId: string;
  roomEpoch: string;
  stateVersion: number;
  status: RoomStatus;
  playerId: string;
  player: Pick<Player, "id" | "displayName" | "vibe" | "score" | "role">;
  role: RoleCard | null;
  currentRound: PublicRound | null;
  ownSubmissionStatus: SubmissionStatus | null;
  ownSubmission: Pick<
    Submission,
    "id" | "roundId" | "type" | "status" | "score" | "bossHpDelta" | "reason" | "mcLine"
  > | null;
};

export type HostProjection = Omit<
  StageProjection,
  "view" | "currentRound" | "proofEvents"
> & {
  view: "host";
  currentRound: RoundConfig | null;
  rounds: RoundConfig[];
  proofEvents: PublicProofEvent[];
  hostControls: {
    canStartRound: boolean;
    canScorePending: boolean;
    canReset: boolean;
    canGenerateVisual: boolean;
    canGenerateBossArt: boolean;
    canApproveVisual: boolean;
    canRejectVisual: boolean;
    canSeedBots: boolean;
    canSeedAttack: boolean;
  };
};
