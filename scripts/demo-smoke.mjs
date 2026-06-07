#!/usr/bin/env node
// Demo smoke script: no secrets printed, no OpenAI API key required.
// Usage: VIBESTAGE_BASE_URL=http://127.0.0.1:3018 node scripts/demo-smoke.mjs

const BASE = (process.env.VIBESTAGE_BASE_URL ?? "http://127.0.0.1:3018")
  .replace(/\/+$/, "");

let hostSecret = null;
let roomId = null;

function redact(value) {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => redact(entry));
  }

  const output = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === "hostSecret" || key === "playerSecret") {
      output[key] = "[REDACTED]";
    } else {
      output[key] = redact(entry);
    }
  }
  return output;
}

async function api(method, path, body) {
  const headers = { "Content-Type": "application/json" };
  if (hostSecret) {
    headers["x-vibestage-host-secret"] = hostSecret;
  }
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

const steps = [];

function log(label, result) {
  const entry = {
    step: label,
    ok: result.ok,
    status: result.status,
    data: redact(result.data),
  };
  steps.push(entry);
  console.log(`${result.ok ? "PASS" : "FAIL"} [${result.status}] ${label}`);
  if (!result.ok) {
    console.log("  error:", result.data?.error ?? "(no error field)");
  }
}

async function run() {
  console.log(`\nVibeStage demo smoke - base: ${BASE}\n`);

  let result = await api("POST", "/api/rooms/create", {});
  log("create room", result);
  if (!result.ok) {
    summary(false);
    return;
  }
  const originalRoomId = result.data.roomId;
  roomId = result.data.roomId;
  hostSecret = result.data.hostSecret;

  result = await api("POST", "/api/admin/seed-bots", { roomId });
  log("seed bots", result);

  result = await api("POST", "/api/rounds/start", { roomId });
  log("start text round", result);
  if (!result.ok) {
    summary(false);
    return;
  }

  result = await api("POST", "/api/admin/seed-attack", { roomId });
  log("seed text attack", result);

  result = await api("POST", "/api/admin/score-pending", { roomId });
  log("score pending text", result);

  result = await api("GET", `/api/rooms/${roomId}/state?view=stage`);
  log("get stage state after text", result);
  if (result.ok) {
    const { boss, leaderboard } = result.data;
    console.log(
      `  boss HP: ${boss?.hp}/${boss?.maxHp}, leaderboard entries: ${
        leaderboard?.length ?? 0
      }`,
    );
  }

  result = await api("POST", "/api/rounds/start", { roomId });
  if (result.ok) {
    log("start sketch round", result);

    const attackResult = await api("POST", "/api/admin/seed-attack", { roomId });
    log("seed sketch attack", attackResult);
    if (attackResult.data?.canvasDependency) {
      console.log("  dependency:", attackResult.data.canvasDependency);
    }

    result = await api("POST", "/api/admin/score-pending", { roomId });
    log("score pending sketch vision/fallback", result);

    result = await api("GET", `/api/rooms/${roomId}/state?view=stage`);
    const visionProof = result.data?.proofEvents?.find(
      (entry) => entry?.tech === "vision",
    );
    log("vision proof present", {
      ok: result.ok && Boolean(visionProof),
      status: result.status,
      data: {
        proofTech: visionProof?.tech,
        proofStatus: visionProof?.status,
        roomStatus: result.data?.status,
        bossHp: result.data?.boss?.hp,
      },
    });
  } else {
    log("start sketch round skipped", {
      ok: true,
      status: 0,
      data: { skipped: true, error: result.data?.error },
    });
  }

  result = await api("POST", "/api/admin/demo-step", {
    roomId,
    action: "finish_boss_if_needed",
  });
  log("finish boss if needed", result);

  result = await api("GET", `/api/rooms/${roomId}/state?view=stage`);
  log("get stage state victory", result);
  if (result.ok) {
    console.log(`  room status: ${result.data.status}, boss HP: ${result.data.boss?.hp}`);
  }

  result = await api("POST", "/api/admin/reset", { roomId });
  log("reset", result);
  if (result.ok) {
    const sameRoom = result.data.roomId === roomId;
    console.log(`  new roomId different: ${!sameRoom}`);
    roomId = result.data.roomId;
    hostSecret = result.data.hostSecret;
  }

  result = await api("GET", `/api/rooms/${originalRoomId}/state`);
  const oldGone = result.status === 404 || result.status === 410;
  log(`old room gone (${result.status})`, {
    ok: oldGone,
    status: result.status,
    data: result.data,
  });

  summary(steps.every((step) => step.ok));
}

function summary(passed) {
  console.log("\n--- SMOKE SUMMARY ---");
  for (const step of steps) {
    console.log(`  ${step.ok ? "PASS" : "FAIL"} ${step.step}`);
  }
  console.log(`\nResult: ${passed ? "PASS" : "FAIL"}`);
  console.log("No secrets included in this output.");
  process.exitCode = passed ? 0 : 1;
}

run().catch((error) => {
  console.error("Smoke script error:", error.message);
  process.exitCode = 1;
});
