import "server-only";

import { Agent, run, tool } from "@openai/agents";
import { z } from "zod";
import { fallbackScoreResult } from "@/lib/ai/fallbacks";
import {
  getTextModel,
  getVisionModel,
  hasOpenAIKey,
  hashForProof,
} from "@/lib/ai/client";
import {
  buildScoreResultProof,
  generateStructuredScoreResult,
} from "@/lib/ai/schemas";
import { generateVisionScoreResult } from "@/lib/ai/vision";
import type { RoundInputType } from "@/lib/game/types";
import {
  appendOpenAIProofEvent,
  applyFallbackScore,
  applyScoreResult,
  getCanvasSubmissionScoringContext,
  getSubmissionScoringContext,
} from "@/lib/store/memory";

const proofToolParameters = z.object({
  roomId: z.string().min(1).max(80),
  idempotencyKey: z.string().min(1).max(120),
});

const scoreToolParameters = proofToolParameters.extend({
  submissionId: z.string().min(1).max(80),
});

const scoreAttackProofTool = tool({
  name: "score_attack",
  description:
    "Request a controlled scaffold score proof event. This does not mutate boss HP.",
  parameters: proofToolParameters,
  strict: true,
  execute({ roomId, idempotencyKey }, _context, details) {
    const args = { roomId, idempotencyKey };
    const result = fallbackScoreResult();
    const toolCallIdHash = hashForProof(details?.toolCall?.id ?? idempotencyKey);
    appendOpenAIProofEvent({
      roomId,
      tech: "function-tool",
      source: "agents-sdk",
      status: "success",
      model: getTextModel(),
      wrapper: "lib/ai/agents.ts",
      toolName: "score_attack",
      toolCallIdHash,
      idempotencyKey,
      inputHash: hashForProof(args),
      outputHash: hashForProof(result),
    });
    recordScoreResultProof(roomId, result);
    return JSON.stringify({
      handler: "scaffold_score_attack",
      idempotencyKey,
      result,
    });
  },
});

const scoreAttackApplyTool = tool({
  name: "score_attack",
  description:
    "Score one pending VibeStage text submission and apply the result to boss HP exactly once.",
  parameters: scoreToolParameters,
  strict: true,
  async execute({ roomId, submissionId, idempotencyKey }, _context, details) {
    const args = { roomId, submissionId, idempotencyKey };
    const toolCallIdHash = hashForProof(details?.toolCall?.id ?? idempotencyKey);
    const context = getSubmissionScoringContext({ roomId, submissionId });
    if (!context.ok) {
      appendOpenAIProofEvent({
        roomId,
        tech: "function-tool",
        source: "agents-sdk",
        status: "failed",
        model: getTextModel(),
        wrapper: "lib/ai/agents.ts",
        toolName: "score_attack",
        toolCallIdHash,
        idempotencyKey,
        inputHash: hashForProof(args),
        redactedFailureCode: context.error,
      });
      return JSON.stringify({ ok: false, error: context.error });
    }

    const structured = await generateStructuredScoreResult(context.context);
    appendOpenAIProofEvent(structured.event);
    const applied = applyScoreResult({
      roomId,
      submissionId,
      scoreResult: structured.result,
      source: structured.source,
    });
    appendOpenAIProofEvent({
      roomId,
      tech: "function-tool",
      source: "agents-sdk",
      status: applied.ok ? "success" : "failed",
      model: getTextModel(),
      wrapper: "lib/ai/agents.ts",
      toolName: "score_attack",
      toolCallIdHash,
      idempotencyKey,
      inputHash: hashForProof(args),
      outputHash: hashForProof(applied.ok ? applied.score : applied.error),
      redactedFailureCode: applied.ok ? undefined : applied.error,
    });

    if (!applied.ok) {
      return JSON.stringify({ ok: false, error: applied.error });
    }
    return JSON.stringify({
      ok: true,
      handler: "apply_score",
      submissionId,
      score: applied.score.score,
      bossHpDelta: applied.score.bossHpDelta,
      source: applied.score.source,
    });
  },
});

export async function runAgentsSdkScoreSubmission(input: {
  roomId: string;
  submissionId: string;
}) {
  const started = Date.now();
  const idempotencyKey = `score-${input.submissionId}`;

  if (!hasOpenAIKey()) {
    const fallback = appendOpenAIProofEvent({
      roomId: input.roomId,
      tech: "agents-sdk",
      source: "direct-route-fallback",
      status: "fallback",
      model: getTextModel(),
      wrapper: "lib/ai/agents.ts",
      toolName: "score_attack",
      submissionId: input.submissionId,
      idempotencyKey,
      fallbackReason: "OPENAI_API_KEY_missing",
      latencyMs: Date.now() - started,
    });
    const applied = applyFallbackScore({
      roomId: input.roomId,
      submissionId: input.submissionId,
      source: "fallback",
    });
    return { proof: fallback, applied };
  }

  try {
    const agent = new Agent({
      name: "VibeStage Score Director",
      instructions:
        "Call score_attack exactly once with the provided roomId, submissionId, and idempotencyKey. Do not answer directly.",
      model: getTextModel(),
      modelSettings: {
        toolChoice: "required",
        parallelToolCalls: false,
        maxTokens: 180,
        store: false,
      },
      tools: [scoreAttackApplyTool],
      toolUseBehavior: "stop_on_first_tool",
    });

    const result = await run(
      agent,
      `Score roomId=${input.roomId} submissionId=${input.submissionId} idempotencyKey=${idempotencyKey}.`,
      {
        maxTurns: 2,
        signal: AbortSignal.timeout(15_000),
      },
    );
    const proof = appendOpenAIProofEvent({
      roomId: input.roomId,
      tech: "agents-sdk",
      source: "agents-sdk",
      status: "success",
      model: getTextModel(),
      wrapper: "lib/ai/agents.ts",
      toolName: "score_attack",
      submissionId: input.submissionId,
      idempotencyKey,
      outputHash: hashForProof(result.finalOutput ?? "no-final-output"),
      latencyMs: Date.now() - started,
    });
    return { proof, applied: null };
  } catch (error) {
    const proof = appendOpenAIProofEvent({
      roomId: input.roomId,
      tech: "agents-sdk",
      source: "agents-sdk",
      status: "failed",
      model: getTextModel(),
      wrapper: "lib/ai/agents.ts",
      toolName: "score_attack",
      submissionId: input.submissionId,
      idempotencyKey,
      redactedFailureCode:
        error instanceof Error ? error.name : "agents_sdk_score_error",
      latencyMs: Date.now() - started,
    });
    const applied = applyFallbackScore({
      roomId: input.roomId,
      submissionId: input.submissionId,
      source: "fallback",
    });
    return { proof, applied };
  }
}

export async function runAgentsSdkProofSmoke(roomId: string) {
  const started = Date.now();
  const idempotencyKey = `scaffold-proof-${roomId}`;

  if (!hasOpenAIKey()) {
    const fallback = appendOpenAIProofEvent({
      roomId,
      tech: "agents-sdk",
      source: "direct-route-fallback",
      status: "fallback",
      model: getTextModel(),
      wrapper: "lib/ai/agents.ts",
      toolName: "score_attack",
      idempotencyKey,
      fallbackReason: "OPENAI_API_KEY_missing",
      latencyMs: Date.now() - started,
    });
    recordScoreResultProof(roomId, fallbackScoreResult());
    return {
      status: "fallback" as const,
      proofId: fallback.proofId,
      reason: "OPENAI_API_KEY_missing",
    };
  }

  try {
    const agent = new Agent({
      name: "VibeStage Scaffold Proof Director",
      instructions:
        "Call score_attack exactly once with the provided roomId and idempotencyKey. Do not invent game state.",
      model: getTextModel(),
      modelSettings: {
        toolChoice: "required",
        parallelToolCalls: false,
        maxTokens: 180,
        store: false,
      },
      tools: [scoreAttackProofTool],
      toolUseBehavior: "stop_on_first_tool",
    });

    const result = await run(
      agent,
      `Run scaffold proof for roomId=${roomId} idempotencyKey=${idempotencyKey}.`,
      {
        maxTurns: 2,
        signal: AbortSignal.timeout(10_000),
      },
    );
    const proof = appendOpenAIProofEvent({
      roomId,
      tech: "agents-sdk",
      source: "agents-sdk",
      status: "success",
      model: getTextModel(),
      wrapper: "lib/ai/agents.ts",
      toolName: "score_attack",
      idempotencyKey,
      outputHash: hashForProof(result.finalOutput ?? "no-final-output"),
      latencyMs: Date.now() - started,
    });
    return {
      status: "success" as const,
      proofId: proof.proofId,
      finalOutputHash: proof.outputHash,
    };
  } catch (error) {
    const proof = appendOpenAIProofEvent({
      roomId,
      tech: "agents-sdk",
      source: "agents-sdk",
      status: "failed",
      model: getTextModel(),
      wrapper: "lib/ai/agents.ts",
      toolName: "score_attack",
      idempotencyKey,
      redactedFailureCode:
        error instanceof Error ? error.name : "agents_sdk_error",
      latencyMs: Date.now() - started,
    });
    recordScoreResultProof(roomId, fallbackScoreResult());
    return {
      status: "failed" as const,
      proofId: proof.proofId,
      reason: proof.redactedFailureCode,
    };
  }
}

function recordScoreResultProof(roomId: string, input: unknown) {
  const proof = buildScoreResultProof(roomId, input);
  appendOpenAIProofEvent(proof.event);
  return proof.parsed;
}

// Vision scoring path for canvas submissions, parallel to
// runAgentsSdkScoreSubmission for text. Vision scoring is a single direct
// Responses API image-input call (no Agents SDK orchestration needed), but the
// state mutation still flows through applyScoreResult so the per-submission and
// per-room locks guarantee damage is applied at most once.
export async function runVisionScoreSubmission(input: {
  roomId: string;
  submissionId: string;
}) {
  const started = Date.now();
  const context = getCanvasSubmissionScoringContext({
    roomId: input.roomId,
    submissionId: input.submissionId,
  });
  if (!context.ok) {
    const proof = appendOpenAIProofEvent({
      roomId: input.roomId,
      tech: "vision",
      source: "direct-route-fallback",
      status: "failed",
      model: getVisionModel(),
      wrapper: "lib/ai/vision.ts",
      submissionId: input.submissionId,
      redactedFailureCode: context.error,
      fallbackReason: "vision_context_unavailable",
      latencyMs: Date.now() - started,
    });
    return { proof, applied: null };
  }

  const vision = await generateVisionScoreResult(context.context);
  const proof = appendOpenAIProofEvent(vision.event);
  const applied = applyScoreResult({
    roomId: input.roomId,
    submissionId: input.submissionId,
    scoreResult: vision.result,
    source: vision.source,
  });
  return { proof, applied };
}

export function runScoreSubmissionByType(input: {
  roomId: string;
  submissionId: string;
  type: RoundInputType;
}) {
  return input.type === "canvas"
    ? runVisionScoreSubmission(input)
    : runAgentsSdkScoreSubmission(input);
}
