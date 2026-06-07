import "server-only";

import { inflateSync } from "node:zlib";
import {
  getOpenAIClient,
  getVisionModel,
  hashForProof,
} from "@/lib/ai/client";
import { fallbackScoreResult } from "@/lib/ai/fallbacks";
import {
  extractOutputText,
  getSchemaHash,
  ScoreResultSchema,
  strictJsonSchemas,
  type ScoreResult,
} from "@/lib/ai/schemas";
import type { OpenAIProofEvent } from "@/lib/game/types";

export type CanvasValidationResult =
  | {
      ok: true;
      mime: NonNullable<OpenAIProofEvent["mime"]>;
      width: number;
      height: number;
      bytes: number;
      blankCheck: "pass";
    }
  | { ok: false; error: string };

const MAX_CANVAS_BYTES = 800_000;
const MAX_CANVAS_DIMENSION = 2048;
const MIN_CANVAS_DIMENSION = 16;

export function validateCanvasImageInput(
  imageDataUrl: unknown,
): CanvasValidationResult {
  if (typeof imageDataUrl !== "string") {
    return { ok: false, error: "canvas_image_required" };
  }

  const match = imageDataUrl.match(
    /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/u,
  );
  if (!match) {
    return { ok: false, error: "invalid_canvas_mime" };
  }

  const mime = match[1] as NonNullable<OpenAIProofEvent["mime"]>;
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length < 256 || buffer.length > MAX_CANVAS_BYTES) {
    return { ok: false, error: "invalid_canvas_size" };
  }

  const dimensions = readImageDimensions(buffer, mime);
  if (!dimensions) {
    return { ok: false, error: "invalid_canvas_dimensions" };
  }
  if (
    dimensions.width < MIN_CANVAS_DIMENSION ||
    dimensions.height < MIN_CANVAS_DIMENSION ||
    dimensions.width > MAX_CANVAS_DIMENSION ||
    dimensions.height > MAX_CANVAS_DIMENSION
  ) {
    return { ok: false, error: "canvas_dimensions_out_of_range" };
  }

  if (!passesPixelNonBlankCheck(buffer, mime)) {
    return { ok: false, error: "blank_canvas" };
  }

  return {
    ok: true,
    mime,
    width: dimensions.width,
    height: dimensions.height,
    bytes: buffer.length,
    blankCheck: "pass",
  };
}

function readImageDimensions(
  buffer: Buffer,
  mime: NonNullable<OpenAIProofEvent["mime"]>,
) {
  if (mime === "image/png") {
    if (
      buffer.length >= 24 &&
      buffer[0] === 0x89 &&
      buffer.toString("ascii", 1, 4) === "PNG"
    ) {
      return {
        width: buffer.readUInt32BE(16),
        height: buffer.readUInt32BE(20),
      };
    }
    return null;
  }

  if (mime === "image/jpeg") {
    return readJpegDimensions(buffer);
  }

  return readWebpDimensions(buffer);
}

function readJpegDimensions(buffer: Buffer) {
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return null;
  }

  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    const length = buffer.readUInt16BE(offset + 2);
    if (length < 2) {
      return null;
    }
    if (marker >= 0xc0 && marker <= 0xc3) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      };
    }
    offset += 2 + length;
  }

  return null;
}

function readWebpDimensions(buffer: Buffer) {
  if (
    buffer.length < 30 ||
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return null;
  }

  const chunk = buffer.toString("ascii", 12, 16);
  if (chunk === "VP8X" && buffer.length >= 30) {
    return {
      width:
        1 +
        buffer[24] +
        (buffer[25] << 8) +
        (buffer[26] << 16),
      height:
        1 +
        buffer[27] +
        (buffer[28] << 8) +
        (buffer[29] << 16),
    };
  }

  if (chunk === "VP8 " && buffer.length >= 30) {
    return {
      width: buffer.readUInt16LE(26) & 0x3fff,
      height: buffer.readUInt16LE(28) & 0x3fff,
    };
  }

  if (chunk === "VP8L" && buffer.length >= 25) {
    const bits = buffer.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }

  return null;
}

function passesPixelNonBlankCheck(
  buffer: Buffer,
  mime: NonNullable<OpenAIProofEvent["mime"]>,
) {
  if (mime !== "image/png") {
    return false;
  }

  const image = decodePngPixels(buffer);
  if (!image) {
    return false;
  }

  const baseline = image.pixels.subarray(0, 4);
  let changedPixels = 0;
  const requiredPixels = Math.max(8, Math.floor((image.width * image.height) / 250));

  for (let offset = 0; offset < image.pixels.length; offset += 4) {
    const alpha = image.pixels[offset + 3] ?? 255;
    const colorDistance =
      Math.abs(image.pixels[offset] - baseline[0]) +
      Math.abs(image.pixels[offset + 1] - baseline[1]) +
      Math.abs(image.pixels[offset + 2] - baseline[2]) +
      Math.abs(alpha - (baseline[3] ?? 255));

    if (alpha > 8 && colorDistance > 24) {
      changedPixels += 1;
      if (changedPixels >= requiredPixels) {
        return true;
      }
    }
  }

  return false;
}

function decodePngPixels(buffer: Buffer) {
  try {
    return decodePngPixelsUnsafe(buffer);
  } catch {
    return null;
  }
}

function decodePngPixelsUnsafe(buffer: Buffer) {
  if (
    buffer.length < 33 ||
    buffer[0] !== 0x89 ||
    buffer.toString("ascii", 1, 4) !== "PNG"
  ) {
    return null;
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) {
      return null;
    }

    if (type === "IHDR") {
      width = buffer.readUInt32BE(dataStart);
      height = buffer.readUInt32BE(dataStart + 4);
      const bitDepth = buffer[dataStart + 8];
      const colorType = buffer[dataStart + 9];
      if (bitDepth !== 8) {
        return null;
      }
      channels = pngChannels(colorType);
      if (!channels) {
        return null;
      }
    } else if (type === "IDAT") {
      idatChunks.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }

    offset = dataEnd + 4;
  }

  if (!width || !height || !channels || idatChunks.length === 0) {
    return null;
  }

  const inflated = inflateSync(Buffer.concat(idatChunks));
  const rowBytes = width * channels;
  const expectedBytes = (rowBytes + 1) * height;
  if (inflated.length < expectedBytes) {
    return null;
  }

  const previous = Buffer.alloc(rowBytes);
  const current = Buffer.alloc(rowBytes);
  const pixels = Buffer.alloc(width * height * 4);
  const bytesPerPixel = channels;
  let sourceOffset = 0;
  let pixelOffset = 0;

  for (let y = 0; y < height; y += 1) {
    const filter = inflated[sourceOffset];
    sourceOffset += 1;
    inflated.copy(current, 0, sourceOffset, sourceOffset + rowBytes);
    sourceOffset += rowBytes;
    unfilterPngRow(current, previous, filter, bytesPerPixel);

    for (let x = 0; x < width; x += 1) {
      const sample = x * channels;
      if (channels === 4) {
        pixels[pixelOffset] = current[sample];
        pixels[pixelOffset + 1] = current[sample + 1];
        pixels[pixelOffset + 2] = current[sample + 2];
        pixels[pixelOffset + 3] = current[sample + 3];
      } else if (channels === 3) {
        pixels[pixelOffset] = current[sample];
        pixels[pixelOffset + 1] = current[sample + 1];
        pixels[pixelOffset + 2] = current[sample + 2];
        pixels[pixelOffset + 3] = 255;
      } else if (channels === 2) {
        pixels[pixelOffset] = current[sample];
        pixels[pixelOffset + 1] = current[sample];
        pixels[pixelOffset + 2] = current[sample];
        pixels[pixelOffset + 3] = current[sample + 1];
      } else {
        pixels[pixelOffset] = current[sample];
        pixels[pixelOffset + 1] = current[sample];
        pixels[pixelOffset + 2] = current[sample];
        pixels[pixelOffset + 3] = 255;
      }
      pixelOffset += 4;
    }

    current.copy(previous);
  }

  return { width, height, pixels };
}

function pngChannels(colorType: number) {
  if (colorType === 0) {
    return 1;
  }
  if (colorType === 2) {
    return 3;
  }
  if (colorType === 4) {
    return 2;
  }
  if (colorType === 6) {
    return 4;
  }
  return 0;
}

function unfilterPngRow(
  row: Buffer,
  previous: Buffer,
  filter: number,
  bytesPerPixel: number,
) {
  for (let index = 0; index < row.length; index += 1) {
    const left = index >= bytesPerPixel ? row[index - bytesPerPixel] : 0;
    const up = previous[index] ?? 0;
    const upLeft = index >= bytesPerPixel ? previous[index - bytesPerPixel] : 0;

    if (filter === 1) {
      row[index] = (row[index] + left) & 0xff;
    } else if (filter === 2) {
      row[index] = (row[index] + up) & 0xff;
    } else if (filter === 3) {
      row[index] = (row[index] + Math.floor((left + up) / 2)) & 0xff;
    } else if (filter === 4) {
      row[index] = (row[index] + paeth(left, up, upLeft)) & 0xff;
    } else if (filter !== 0) {
      throw new Error("unsupported_png_filter");
    }
  }
}

function paeth(left: number, up: number, upLeft: number) {
  const estimate = left + up - upLeft;
  const leftDistance = Math.abs(estimate - left);
  const upDistance = Math.abs(estimate - up);
  const upLeftDistance = Math.abs(estimate - upLeft);

  if (leftDistance <= upDistance && leftDistance <= upLeftDistance) {
    return left;
  }
  if (upDistance <= upLeftDistance) {
    return up;
  }
  return upLeft;
}

const VISION_SCORE_TIMEOUT_MS = 15_000;
const VISION_IMAGE_DETAIL = "low" as const;

export type VisionScoreContext = {
  roomId: string;
  submissionId: string;
  imageDataUrl: string;
  mime: NonNullable<OpenAIProofEvent["mime"]>;
  width: number;
  height: number;
  blankCheck: "pass";
  bossName: string;
  bossHp: number;
  bossMaxHp: number;
  roundTitle: string;
  roundPrompt: string;
  playerDisplayName: string;
};

type VisionProofEvent = Omit<
  OpenAIProofEvent,
  "proofId" | "roomEpoch" | "stateVersion" | "createdAt"
>;

export type VisionScoreOutcome = {
  result: ScoreResult;
  source: "vision" | "fallback";
  event: VisionProofEvent;
};

// Real OpenAI image-input scoring for canvas attacks. Mirrors
// generateStructuredScoreResult (text) but adds an input_image content part and
// uses the vision model. Always returns a deterministic fallback on missing key,
// timeout, API error, parse error, or schema mismatch so the game loop never
// stalls. Proof carries only hashes + validated metadata, never raw base64.
export async function generateVisionScoreResult(
  context: VisionScoreContext,
): Promise<VisionScoreOutcome> {
  const started = Date.now();
  const model = getVisionModel();
  const client = getOpenAIClient();
  // Content digest of the canvas payload for proof linkage; never the raw bytes.
  const imageContentHash = hashForProof(context.imageDataUrl);
  const baseEvent = {
    roomId: context.roomId,
    tech: "vision",
    model,
    wrapper: "lib/ai/vision.ts",
    schemaName: strictJsonSchemas.ScoreResult.name,
    schemaHash: getSchemaHash("ScoreResult"),
    submissionId: context.submissionId,
    mime: context.mime,
    width: context.width,
    height: context.height,
    blankCheck: "pass",
    imageDetail: VISION_IMAGE_DETAIL,
    inputHash: imageContentHash,
  } as const;

  if (!client) {
    const fallback = fallbackScoreResult();
    return {
      result: fallback,
      source: "fallback",
      event: {
        ...baseEvent,
        source: "direct-route-fallback",
        status: "fallback",
        zodResult: "pass",
        outputHash: hashForProof(fallback),
        fallbackReason: "OPENAI_API_KEY_missing",
        latencyMs: Date.now() - started,
      },
    };
  }

  try {
    const response = await client.responses.create(
      {
        model,
        input: [
          {
            role: "system",
            content:
              "You are the VibeStage Boss Rush vision judge. Score the player's hand-drawn sketch attack against the boss. Reward clear, legible, on-theme sketches that would land as an obvious stage moment. Return only schema-valid scoring JSON.",
          },
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: JSON.stringify({
                  bossName: context.bossName,
                  bossHp: context.bossHp,
                  bossMaxHp: context.bossMaxHp,
                  roundTitle: context.roundTitle,
                  roundPrompt: context.roundPrompt,
                  playerDisplayName: context.playerDisplayName,
                  scoringRules:
                    "score 40-95 for legible on-theme sketches, bossHpDelta 6-18, never exceed schema limits.",
                }),
              },
              {
                type: "input_image",
                image_url: context.imageDataUrl,
                detail: VISION_IMAGE_DETAIL,
              },
            ],
          },
        ],
        // Headroom above the text path's 220: a vision/reasoning model can spend
        // tokens interpreting the image before emitting the small score JSON.
        max_output_tokens: 512,
        store: false,
        text: {
          format: {
            type: "json_schema",
            name: strictJsonSchemas.ScoreResult.name,
            strict: true,
            schema: strictJsonSchemas.ScoreResult.schema,
          },
        },
      } as never,
      { signal: AbortSignal.timeout(VISION_SCORE_TIMEOUT_MS) },
    );

    const outputText = extractOutputText(response);
    const parsedJson = JSON.parse(outputText);
    const parsed = ScoreResultSchema.safeParse(parsedJson);
    const responseId = (response as { id?: string }).id;
    const requestId = (response as { _request_id?: string })._request_id;

    if (!parsed.success) {
      const fallback = fallbackScoreResult();
      return {
        result: fallback,
        source: "fallback",
        event: {
          ...baseEvent,
          source: "vision",
          status: "failed",
          zodResult: "fail",
          requestIdHash: requestId ? hashForProof(requestId) : undefined,
          responseIdHash: responseId ? hashForProof(responseId) : undefined,
          outputHash: hashForProof(parsedJson),
          fallbackReason: "vision_zod_schema_mismatch",
          latencyMs: Date.now() - started,
        },
      };
    }

    return {
      result: parsed.data,
      source: "vision",
      event: {
        ...baseEvent,
        source: "vision",
        status: "success",
        zodResult: "pass",
        requestIdHash: requestId ? hashForProof(requestId) : undefined,
        responseIdHash: responseId ? hashForProof(responseId) : undefined,
        outputHash: hashForProof(parsed.data),
        latencyMs: Date.now() - started,
      },
    };
  } catch (error) {
    const fallback = fallbackScoreResult();
    return {
      result: fallback,
      source: "fallback",
      event: {
        ...baseEvent,
        source: "vision",
        status: "failed",
        zodResult: "fail",
        outputHash: hashForProof(fallback),
        redactedFailureCode:
          error instanceof Error ? error.name : "vision_score_error",
        fallbackReason: "vision_call_failed",
        latencyMs: Date.now() - started,
      },
    };
  }
}
