"use client";

import type { OpenAIProofTech, StageProofSummary } from "@/lib/game/types";

type OpenAIProofPanelProps = {
  proofEvents: StageProofSummary[];
};

const REQUIRED_TECHS: OpenAIProofTech[] = [
  "agents-sdk",
  "function-tool",
  "structured-output",
  "vision",
  "gpt-image-2",
  "realtime-webrtc",
];

export function OpenAIProofPanel({ proofEvents }: OpenAIProofPanelProps) {
  const latestByTech = REQUIRED_TECHS.map((tech) => {
    for (let index = proofEvents.length - 1; index >= 0; index -= 1) {
      const event = proofEvents[index];
      if (event.tech === tech) {
        return event;
      }
    }
    return undefined;
  });

  return (
    <section className="proof-panel" aria-label="OpenAI proof panel">
      <p className="eyebrow">OpenAI proof</p>
      <ul className="proof-list">
        {latestByTech.map((event, index) => (
          <li key={event?.proofId ?? REQUIRED_TECHS[index]}>
            {event
              ? `${event.tech}: ${formatProofStatus(event)}`
              : `${REQUIRED_TECHS[index]}: pending`}
          </li>
        ))}
      </ul>
    </section>
  );
}

function formatProofStatus(event: StageProofSummary) {
  if (event.tech === "realtime-webrtc" && event.realtimeState) {
    return event.realtimeState;
  }
  if (event.tech === "structured-output" && event.zodResult === "pass") {
    return `pass${event.source === "structured-output" ? "" : " fallback"}`;
  }
  if (event.toolName) {
    return `${event.status} ${event.toolName}`;
  }
  return event.status;
}
