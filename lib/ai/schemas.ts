import "server-only";

import { z } from "zod";
import { fallbackScoreResult } from "@/lib/ai/fallbacks";
import {
  getOpenAIClient,
  getTextModel,
  hashForProof,
} from "@/lib/ai/client";
import type { OpenAIProofEvent } from "@/lib/game/types";

export const ScaffoldProofSchema = z.object({
  status: z.literal("scaffold"),
});

export const RoleCardSchema = z.object({
  name: z.string().min(1).max(64),
  power: z.string().min(1).max(120),
  attackStyle: z.string().min(1).max(120),
});

export const ScoreResultSchema = z.object({
  score: z.number().int().min(0).max(100),
  bossHpDelta: z.number().int().min(0).max(20),
  reason: z.string().min(1).max(220),
  mcLine: z.string().min(1).max(280),
});

export type ScoreResult = z.infer<typeof ScoreResultSchema>;

export type ScoreContext = {
  roomId: string;
  submissionId: string;
  bossName: string;
  bossHp: number;
  bossMaxHp: number;
  roundTitle: string;
  roundPrompt: string;
  playerDisplayName: string;
  attackText: string;
};

export const VictoryCardSchema = z.object({
  title: z.string().min(1).max(80),
  winnerName: z.string().min(1).max(80),
  recap: z.string().min(1).max(280),
});

export const strictJsonSchemas = {
  ScoreResult: {
    name: "score_result",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        score: { type: "integer", minimum: 0, maximum: 100 },
        bossHpDelta: { type: "integer", minimum: 0, maximum: 20 },
        reason: { type: "string", minLength: 1, maxLength: 220 },
        mcLine: { type: "string", minLength: 1, maxLength: 280 },
      },
      required: ["score", "bossHpDelta", "reason", "mcLine"],
    },
  },
  RoleCard: {
    name: "role_card",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        name: { type: "string", minLength: 1, maxLength: 64 },
        power: { type: "string", minLength: 1, maxLength: 120 },
        attackStyle: { type: "string", minLength: 1, maxLength: 120 },
      },
      required: ["name", "power", "attackStyle"],
    },
  },
} as const;

export function getSchemaHash(schemaName: keyof typeof strictJsonSchemas) {
  return hashForProof(strictJsonSchemas[schemaName]);
}

export function validateScoreResultForProof(roomId: string, input: unknown) {
  return buildScoreResultProof(roomId, input).parsed;
}

export function buildScoreResultProof(roomId: string, input: unknown) {
  const parsed = ScoreResultSchema.safeParse(input);
  const event = {
    roomId,
    tech: "structured-output",
    source: "direct-route-fallback",
    status: parsed.success ? "fallback" : "failed",
    wrapper: "lib/ai/schemas.ts",
    schemaName: strictJsonSchemas.ScoreResult.name,
    schemaHash: getSchemaHash("ScoreResult"),
    zodResult: parsed.success ? "pass" : "fail",
    inputHash: hashForProof(input),
    outputHash: parsed.success ? hashForProof(parsed.data) : undefined,
    fallbackReason: "schema_scaffold_validation",
  } satisfies Omit<
    OpenAIProofEvent,
    "proofId" | "roomEpoch" | "stateVersion" | "createdAt"
  >;
  return { parsed, event };
}

export async function generateStructuredScoreResult(context: ScoreContext) {
  const started = Date.now();
  const model = getTextModel();
  const client = getOpenAIClient();

  if (!client) {
    const fallback = fallbackScoreResult();
    return {
      result: fallback,
      source: "fallback" as const,
      event: {
        roomId: context.roomId,
        tech: "structured-output",
        source: "direct-route-fallback",
        status: "fallback",
        model,
        wrapper: "lib/ai/schemas.ts",
        schemaName: strictJsonSchemas.ScoreResult.name,
        schemaHash: getSchemaHash("ScoreResult"),
        zodResult: "pass",
        inputHash: hashForProof(context),
        outputHash: hashForProof(fallback),
        fallbackReason: "OPENAI_API_KEY_missing",
        latencyMs: Date.now() - started,
      } satisfies Omit<
        OpenAIProofEvent,
        "proofId" | "roomEpoch" | "stateVersion" | "createdAt"
      >,
    };
  }

  try {
    const response = await client.responses.create({
      model,
      input: [
        {
          role: "system",
          content:
            "You are the VibeStage Boss Rush judge. Return only schema-valid scoring JSON. Favor concise, specific attacks that make the product clearer.",
        },
        {
          role: "user",
          content: JSON.stringify({
            bossName: context.bossName,
            bossHp: context.bossHp,
            bossMaxHp: context.bossMaxHp,
            roundTitle: context.roundTitle,
            roundPrompt: context.roundPrompt,
            playerDisplayName: context.playerDisplayName,
            attackText: context.attackText,
            scoringRules:
              "score 40-95 for useful attacks, bossHpDelta 6-18, never exceed schema limits.",
          }),
        },
      ],
      max_output_tokens: 220,
      store: false,
      text: {
        format: {
          type: "json_schema",
          name: strictJsonSchemas.ScoreResult.name,
          strict: true,
          schema: strictJsonSchemas.ScoreResult.schema,
        },
      },
    } as never);
    const outputText = extractOutputText(response);
    const parsedJson = JSON.parse(outputText);
    const parsed = ScoreResultSchema.safeParse(parsedJson);
    const responseId = (response as { id?: string }).id;
    const requestId = (response as { _request_id?: string })._request_id;

    if (!parsed.success) {
      const fallback = fallbackScoreResult();
      return {
        result: fallback,
        source: "fallback" as const,
        event: {
          roomId: context.roomId,
          tech: "structured-output",
          source: "structured-output",
          status: "failed",
          model,
          wrapper: "lib/ai/schemas.ts",
          schemaName: strictJsonSchemas.ScoreResult.name,
          schemaHash: getSchemaHash("ScoreResult"),
          zodResult: "fail",
          requestIdHash: requestId ? hashForProof(requestId) : undefined,
          responseIdHash: responseId ? hashForProof(responseId) : undefined,
          inputHash: hashForProof(context),
          outputHash: hashForProof(parsedJson),
          fallbackReason: "zod_schema_mismatch",
          latencyMs: Date.now() - started,
        } satisfies Omit<
          OpenAIProofEvent,
          "proofId" | "roomEpoch" | "stateVersion" | "createdAt"
        >,
      };
    }

    return {
      result: parsed.data,
      source: "agents-sdk" as const,
      event: {
        roomId: context.roomId,
        tech: "structured-output",
        source: "structured-output",
        status: "success",
        model,
        wrapper: "lib/ai/schemas.ts",
        schemaName: strictJsonSchemas.ScoreResult.name,
        schemaHash: getSchemaHash("ScoreResult"),
        zodResult: "pass",
        requestIdHash: requestId ? hashForProof(requestId) : undefined,
        responseIdHash: responseId ? hashForProof(responseId) : undefined,
        inputHash: hashForProof(context),
        outputHash: hashForProof(parsed.data),
        latencyMs: Date.now() - started,
      } satisfies Omit<
        OpenAIProofEvent,
        "proofId" | "roomEpoch" | "stateVersion" | "createdAt"
      >,
    };
  } catch (error) {
    const fallback = fallbackScoreResult();
    return {
      result: fallback,
      source: "fallback" as const,
      event: {
        roomId: context.roomId,
        tech: "structured-output",
        source: "structured-output",
        status: "failed",
        model,
        wrapper: "lib/ai/schemas.ts",
        schemaName: strictJsonSchemas.ScoreResult.name,
        schemaHash: getSchemaHash("ScoreResult"),
        zodResult: "fail",
        inputHash: hashForProof(context),
        outputHash: hashForProof(fallback),
        redactedFailureCode:
          error instanceof Error ? error.name : "structured_output_error",
        fallbackReason: "structured_output_failed",
        latencyMs: Date.now() - started,
      } satisfies Omit<
        OpenAIProofEvent,
        "proofId" | "roomEpoch" | "stateVersion" | "createdAt"
      >,
    };
  }
}

export function extractOutputText(response: unknown) {
  const outputText = (response as { output_text?: string }).output_text;
  if (outputText) {
    return outputText;
  }

  const output = (response as { output?: Array<{ content?: Array<unknown> }> }).output;
  for (const item of output ?? []) {
    for (const content of item.content ?? []) {
      const text = (content as { text?: string }).text;
      if (text) {
        return text;
      }
    }
  }

  throw new Error("structured_output_text_missing");
}
