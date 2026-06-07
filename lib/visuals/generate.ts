import "server-only";

import fs from "node:fs/promises";
import path from "node:path";
import {
  getImageModel,
  hasOpenAIKey,
  hashForProof,
} from "@/lib/ai/client";
import { buildBossArtPrompt } from "@/lib/visuals/prompts";
import {
  appendOpenAIProofEvent,
  createIdleVisualAsset,
  getRoomVisualAsset,
  toPublicVisualAsset,
  updateRoomVisualAsset,
} from "@/lib/store/memory";
import { EVENT_WINDOW_START } from "@/lib/game/seed";
import type { PublicVisualAsset, VisualAsset } from "@/lib/game/types";

const DRAFT_DIR = path.join(process.cwd(), ".vibestage-cache", "generated-drafts");
const PUBLIC_GENERATED_DIR = path.join(process.cwd(), "public", "generated");

export function scaffoldVisualStatus(roomId: string) {
  const asset = createIdleVisualAsset(roomId);
  return toPublicVisualAsset(asset);
}

export type BossVisualMode = "preflight" | "generate" | "approve" | "reject";

type BossVisualResult = {
  status: "preflight" | "success" | "needs_approval" | "rejected" | "incomplete" | "failed";
  proofId: string;
  asset: PublicVisualAsset;
  error?: string;
};

type ImageGenerationResponse = {
  id?: string;
  data?: Array<{
    b64_json?: string;
    revised_prompt?: string;
  }>;
  error?: {
    type?: string;
    code?: string;
  };
};

export async function runBossVisualProof(
  roomId: string,
  mode: BossVisualMode,
): Promise<BossVisualResult> {
  if (mode === "approve") {
    return handleApprove(roomId);
  }
  if (mode === "reject") {
    return handleReject(roomId);
  }

  const started = Date.now();
  const prompt = buildBossArtPrompt();
  const existingAsset = getRoomVisualAsset(roomId);
  const baseAsset = existingAsset ?? createIdleVisualAsset(roomId);
  const model = getImageModel();

  if (model !== "gpt-image-2") {
    const asset = withStatus(baseAsset, "failed");
    const publicAsset = updateRoomVisualAsset(roomId, asset);
    const proof = appendOpenAIProofEvent({
      roomId,
      tech: "gpt-image-2",
      source: "direct-route-fallback",
      status: "failed",
      model,
      wrapper: "lib/visuals/generate.ts",
      inputHash: prompt.promptHash,
      visualAssetId: asset.id,
      visualStatus: asset.status,
      redactedFailureCode: "OPENAI_IMAGE_MODEL_must_be_gpt-image-2",
      generatedDuringEventWindow: false,
      latencyMs: Date.now() - started,
    });
    return {
      status: "failed",
      proofId: proof.proofId,
      asset: publicAsset,
      error: proof.redactedFailureCode,
    };
  }

  if (mode === "preflight") {
    const asset = withStatus(baseAsset, "pending");
    const publicAsset = updateRoomVisualAsset(roomId, asset);
    const proof = appendOpenAIProofEvent({
      roomId,
      tech: "gpt-image-2",
      source: "direct-route-fallback",
      status: "incomplete",
      model,
      wrapper: "lib/visuals/generate.ts",
      inputHash: prompt.promptHash,
      visualAssetId: asset.id,
      visualStatus: asset.status,
      fallbackReason: "preflight_only_no_image_bytes_generated",
      generatedDuringEventWindow: false,
      latencyMs: Date.now() - started,
    });
    return {
      status: "preflight",
      proofId: proof.proofId,
      asset: publicAsset,
    };
  }

  // mode === "generate"
  if (!hasOpenAIKey()) {
    const asset = withStatus(baseAsset, "failed");
    const publicAsset = updateRoomVisualAsset(roomId, asset);
    const proof = appendOpenAIProofEvent({
      roomId,
      tech: "gpt-image-2",
      source: "direct-route-fallback",
      status: "incomplete",
      model,
      wrapper: "lib/visuals/generate.ts",
      inputHash: prompt.promptHash,
      visualAssetId: asset.id,
      visualStatus: asset.status,
      fallbackReason: "OPENAI_API_KEY_missing",
      generatedDuringEventWindow: false,
      latencyMs: Date.now() - started,
    });
    return {
      status: "incomplete",
      proofId: proof.proofId,
      asset: publicAsset,
      error: "OPENAI_API_KEY_missing",
    };
  }

  try {
    const response = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-image-2",
        prompt: prompt.prompt,
        size: "1536x1024",
        quality: "low",
        output_format: "png",
        n: 1,
        user: hashForProof({ roomId, use: "boss_art" }),
      }),
      signal: AbortSignal.timeout(90_000),
    });

    const requestId = response.headers.get("x-request-id");
    const data = (await response.json().catch(() => ({}))) as ImageGenerationResponse;
    const b64 = data.data?.[0]?.b64_json;

    if (!response.ok || !b64) {
      const asset = withStatus(baseAsset, "failed");
      const publicAsset = updateRoomVisualAsset(roomId, asset);
      const proof = appendOpenAIProofEvent({
        roomId,
        tech: "gpt-image-2",
        source: "gpt-image-2",
        status: "failed",
        model,
        wrapper: "lib/visuals/generate.ts",
        requestIdHash: requestId ? hashForProof(requestId) : undefined,
        responseIdHash: data.id ? hashForProof(data.id) : undefined,
        inputHash: prompt.promptHash,
        visualAssetId: asset.id,
        visualStatus: asset.status,
        redactedFailureCode:
          data.error?.code ?? data.error?.type ?? `http_${response.status}`,
        generatedDuringEventWindow: false,
        latencyMs: Date.now() - started,
      });
      return {
        status: "failed",
        proofId: proof.proofId,
        asset: publicAsset,
        error: proof.redactedFailureCode,
      };
    }

    const generatedAt = new Date().toISOString();
    const imageBytes = Buffer.from(b64, "base64");
    const assetHash = hashForProof({
      roomId,
      bytes: imageBytes.length,
      head: b64.slice(0, 64),
    });
    const draftFilename = `${baseAsset.id}-${assetHash}.png`;
    const draftPath = path.join(DRAFT_DIR, draftFilename);

    await fs.mkdir(DRAFT_DIR, { recursive: true });
    await fs.writeFile(draftPath, imageBytes);

    const asset: VisualAsset = {
      ...withStatus(baseAsset, "needs_approval", generatedAt),
      draftImageUrl: draftPath,
      assetPathHash: hashForProof(draftPath),
    };
    const publicAsset = updateRoomVisualAsset(roomId, asset);
    const proof = appendOpenAIProofEvent({
      roomId,
      tech: "gpt-image-2",
      source: "gpt-image-2",
      status: "incomplete",
      model,
      wrapper: "lib/visuals/generate.ts",
      requestIdHash: requestId ? hashForProof(requestId) : undefined,
      responseIdHash: data.id ? hashForProof(data.id) : undefined,
      inputHash: prompt.promptHash,
      outputHash: hashForProof(`b64:${b64.length}:${b64.slice(0, 32)}`),
      visualAssetId: asset.id,
      visualStatus: asset.status,
      assetPathHash: asset.assetPathHash,
      generatedDuringEventWindow: asset.generatedDuringEventWindow,
      latencyMs: Date.now() - started,
    });

    return {
      status: "needs_approval",
      proofId: proof.proofId,
      asset: publicAsset,
    };
  } catch (error) {
    const asset = withStatus(baseAsset, "failed");
    const publicAsset = updateRoomVisualAsset(roomId, asset);
    const proof = appendOpenAIProofEvent({
      roomId,
      tech: "gpt-image-2",
      source: "gpt-image-2",
      status: "failed",
      model,
      wrapper: "lib/visuals/generate.ts",
      inputHash: prompt.promptHash,
      visualAssetId: asset.id,
      visualStatus: asset.status,
      redactedFailureCode:
        error instanceof Error ? error.name : "gpt_image_2_generation_error",
      generatedDuringEventWindow: false,
      latencyMs: Date.now() - started,
    });
    return {
      status: "failed",
      proofId: proof.proofId,
      asset: publicAsset,
      error: proof.redactedFailureCode,
    };
  }
}

async function handleApprove(roomId: string): Promise<BossVisualResult> {
  const started = Date.now();
  const current = getRoomVisualAsset(roomId);

  if (!current || current.status !== "needs_approval" || !current.draftImageUrl) {
    const fallback = current ?? createIdleVisualAsset(roomId);
    const proof = appendOpenAIProofEvent({
      roomId,
      tech: "gpt-image-2",
      source: "direct-route-fallback",
      status: "failed",
      wrapper: "lib/visuals/generate.ts",
      visualAssetId: fallback.id,
      visualStatus: fallback.status,
      redactedFailureCode: "approve_invalid_state",
      generatedDuringEventWindow: false,
      latencyMs: Date.now() - started,
    });
    return {
      status: "failed",
      proofId: proof.proofId,
      asset: toPublicVisualAsset(fallback),
      error: "approve_invalid_state",
    };
  }

  try {
    const draftFilename = path.basename(current.draftImageUrl);
    const publicFilePath = path.join(PUBLIC_GENERATED_DIR, draftFilename);
    const publicImageUrl = `/generated/${draftFilename}`;

    await fs.mkdir(PUBLIC_GENERATED_DIR, { recursive: true });
    await fs.copyFile(current.draftImageUrl, publicFilePath);

    const asset: VisualAsset = {
      ...current,
      status: "published",
      assetVersion: current.assetVersion + 1,
      publicImageUrl,
      draftImageUrl: undefined,
      assetPathHash: hashForProof(publicImageUrl),
    };
    const publicAsset = updateRoomVisualAsset(roomId, asset);

    // best-effort draft cleanup
    fs.unlink(current.draftImageUrl).catch(() => undefined);

    const proof = appendOpenAIProofEvent({
      roomId,
      tech: "gpt-image-2",
      source: "gpt-image-2",
      status: "success",
      model: current.model,
      wrapper: "lib/visuals/generate.ts",
      inputHash: current.promptHash,
      visualAssetId: asset.id,
      visualStatus: asset.status,
      assetPathHash: asset.assetPathHash,
      generatedDuringEventWindow: asset.generatedDuringEventWindow,
      latencyMs: Date.now() - started,
    });

    return {
      status: "success",
      proofId: proof.proofId,
      asset: publicAsset,
    };
  } catch (error) {
    const proof = appendOpenAIProofEvent({
      roomId,
      tech: "gpt-image-2",
      source: "direct-route-fallback",
      status: "failed",
      wrapper: "lib/visuals/generate.ts",
      visualAssetId: current.id,
      visualStatus: current.status,
      redactedFailureCode: error instanceof Error ? error.name : "approve_copy_error",
      generatedDuringEventWindow: false,
      latencyMs: Date.now() - started,
    });
    return {
      status: "failed",
      proofId: proof.proofId,
      asset: toPublicVisualAsset(current),
      error: proof.redactedFailureCode,
    };
  }
}

async function handleReject(roomId: string): Promise<BossVisualResult> {
  const started = Date.now();
  const current = getRoomVisualAsset(roomId);

  if (!current || current.status !== "needs_approval") {
    const fallback = current ?? createIdleVisualAsset(roomId);
    const proof = appendOpenAIProofEvent({
      roomId,
      tech: "gpt-image-2",
      source: "direct-route-fallback",
      status: "failed",
      wrapper: "lib/visuals/generate.ts",
      visualAssetId: fallback.id,
      visualStatus: fallback.status,
      redactedFailureCode: "reject_invalid_state",
      generatedDuringEventWindow: false,
      latencyMs: Date.now() - started,
    });
    return {
      status: "failed",
      proofId: proof.proofId,
      asset: toPublicVisualAsset(fallback),
      error: "reject_invalid_state",
    };
  }

  // best-effort draft cleanup
  if (current.draftImageUrl) {
    fs.unlink(current.draftImageUrl).catch(() => undefined);
  }

  const asset: VisualAsset = {
    ...current,
    status: "rejected",
    assetVersion: current.assetVersion + 1,
    draftImageUrl: undefined,
    publicImageUrl: undefined,
    assetPathHash: undefined,
  };
  const publicAsset = updateRoomVisualAsset(roomId, asset);

  const proof = appendOpenAIProofEvent({
    roomId,
    tech: "gpt-image-2",
    source: "direct-route-fallback",
    status: "incomplete",
    model: current.model,
    wrapper: "lib/visuals/generate.ts",
    inputHash: current.promptHash,
    visualAssetId: asset.id,
    visualStatus: asset.status,
    fallbackReason: "host_rejected_draft",
    generatedDuringEventWindow: false,
    latencyMs: Date.now() - started,
  });

  return {
    status: "rejected",
    proofId: proof.proofId,
    asset: publicAsset,
  };
}

function withStatus(
  asset: VisualAsset,
  status: VisualAsset["status"],
  generatedAt?: string,
): VisualAsset {
  const generatedDuringEventWindow = generatedAt
    ? generatedAt >= EVENT_WINDOW_START
    : false;
  return {
    ...asset,
    status,
    assetVersion: status === "idle" ? asset.assetVersion : asset.assetVersion + 1,
    generatedAt,
    generatedDuringEventWindow,
  };
}
