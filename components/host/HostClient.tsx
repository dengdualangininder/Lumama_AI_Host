"use client";

import { useState } from "react";

type CreateRoomResponse = {
  roomId: string;
  roomCode: string;
  roomEpoch: string;
  hostSecret: string;
  stagePath: string;
};

export function HostClient() {
  const [theme, setTheme] = useState("OpenAI vibe coding hackathon");
  const [appBaseUrl, setAppBaseUrl] = useState(
    process.env.NEXT_PUBLIC_APP_URL ?? "",
  );
  const [status, setStatus] = useState<"idle" | "creating" | "error">("idle");
  const [error, setError] = useState("");

  async function createRoom() {
    setStatus("creating");
    setError("");
    try {
      const response = await fetch("/api/rooms/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme }),
      });
      const data = (await response.json()) as
        | CreateRoomResponse
        | { error?: string };
      if (!response.ok || !("roomId" in data)) {
        throw new Error("error" in data && data.error ? data.error : "create_failed");
      }
      sessionStorage.setItem(
        `vibestage:${data.roomId}:host`,
        data.hostSecret,
      );
      sessionStorage.setItem(
        "vibestage:appBaseUrl",
        normalizeBaseUrl(appBaseUrl || window.location.origin),
      );
      sessionStorage.setItem("vibestage:lastRoomId", data.roomId);
      window.location.assign(data.stagePath);
    } catch (caught) {
      setStatus("error");
      setError(caught instanceof Error ? caught.message : "create_failed");
    }
  }

  return (
    <main className="host-shell">
      <section className="host-panel" aria-labelledby="host-title">
        <p className="eyebrow">VibeStage Boss Rush</p>
        <h1 id="host-title">Host Console</h1>
        <p className="host-copy">
          Create a live Boss Rush room, then project the stage screen and let
          judges scan in from their phones.
        </p>
        <div className="host-form" aria-label="Room creation">
          <label htmlFor="theme">Room theme</label>
          <input
            id="theme"
            name="theme"
            value={theme}
            maxLength={120}
            onChange={(event) => setTheme(event.target.value)}
          />
          <label htmlFor="app-base-url">Phone base URL</label>
          <input
            id="app-base-url"
            name="appBaseUrl"
            value={appBaseUrl}
            maxLength={160}
            placeholder="http://LAN_IP:3000"
            onChange={(event) => setAppBaseUrl(event.target.value)}
          />
          {isLocalBaseUrl(appBaseUrl) ? (
            <p className="form-hint">
              Set a LAN or tunnel URL before real-phone demo. Localhost QR is
              disabled on stage.
            </p>
          ) : null}
          <button
            type="button"
            disabled={status === "creating"}
            onClick={createRoom}
          >
            {status === "creating" ? "Creating..." : "Create room"}
          </button>
          {status === "error" ? <p className="form-hint">{error}</p> : null}
        </div>
      </section>
    </main>
  );
}

function normalizeBaseUrl(value: string) {
  return value.trim().replace(/\/+$/u, "");
}

function isLocalBaseUrl(value: string) {
  try {
    const host = new URL(value || "http://localhost").hostname.replace(
      /^\[|\]$/gu,
      "",
    );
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
