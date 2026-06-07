import "server-only";

import crypto from "node:crypto";

export type HostAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 403; error: string };

export function getHostSecretFromRequest(
  request: Request,
  bodySecret?: unknown,
) {
  if (typeof bodySecret === "string" && bodySecret.length > 0) {
    return bodySecret;
  }

  const headerSecret = request.headers.get("x-vibestage-host-secret");
  if (headerSecret) {
    return headerSecret;
  }

  const authorization = request.headers.get("authorization");
  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice("Bearer ".length);
  }

  return null;
}

export function validateScaffoldHostSecret(
  _roomId: string,
  secret: string | null,
): HostAuthResult {
  if (!secret) {
    return { ok: false, status: 401, error: "host_auth_required" };
  }

  const expected = process.env.SCAFFOLD_HOST_SECRET;
  if (!expected) {
    return {
      ok: false,
      status: 403,
      error: "host-secret-not-configured",
    };
  }

  if (!constantTimeEqual(secret, expected)) {
    return { ok: false, status: 403, error: "invalid_host_secret" };
  }

  return { ok: true };
}

export function validateIssuedSecret(
  secret: string | null,
  expected: string | null | undefined,
  missingError: string,
  invalidError: string,
): HostAuthResult {
  if (!secret) {
    return { ok: false, status: 401, error: missingError };
  }

  if (!expected || !constantTimeEqual(secret, expected)) {
    return { ok: false, status: 403, error: invalidError };
  }

  return { ok: true };
}

function constantTimeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}
