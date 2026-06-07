import { NextResponse } from "next/server";
import {
  createRealtimeClientSecret,
  type RealtimeAuthBody,
} from "@/lib/ai/realtime";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as RealtimeAuthBody;
  const result = await createRealtimeClientSecret(request, body);
  return NextResponse.json(result.payload, {
    status: result.status,
    headers: result.headers,
  });
}
