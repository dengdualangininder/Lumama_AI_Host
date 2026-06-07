import { NextResponse } from "next/server";
import {
  recordRealtimeBrowserProof,
  type RealtimeProofBody,
} from "@/lib/ai/realtime";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as RealtimeProofBody;
  const result = recordRealtimeBrowserProof(request, body);
  return NextResponse.json(result.payload, {
    status: result.status,
    headers: result.headers,
  });
}
