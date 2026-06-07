import "server-only";

import crypto from "node:crypto";
import OpenAI from "openai";

let client: OpenAI | null = null;

export function hasOpenAIKey() {
  return Boolean(process.env.OPENAI_API_KEY);
}

export function getOpenAIClient() {
  if (!hasOpenAIKey()) {
    return null;
  }
  client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return client;
}

export function hashForProof(value: unknown) {
  return crypto
    .createHash("sha256")
    .update(typeof value === "string" ? value : JSON.stringify(value))
    .digest("hex")
    .slice(0, 16);
}

export function getTextModel() {
  return process.env.OPENAI_TEXT_MODEL || "gpt-5.4-mini";
}

export function getVisionModel() {
  return process.env.OPENAI_VISION_MODEL || getTextModel();
}

export function getImageModel() {
  return process.env.OPENAI_IMAGE_MODEL || "gpt-image-2";
}

export function getRealtimeModel() {
  return process.env.OPENAI_REALTIME_MODEL || "gpt-realtime-2";
}
