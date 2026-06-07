import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

type GeneratedAssetContext = {
  params: Promise<{ file: string }>;
};

const GENERATED_DIR = path.join(process.cwd(), "public", "generated");

export async function GET(_request: Request, { params }: GeneratedAssetContext) {
  const { file } = await params;
  if (!/^visual-[a-zA-Z0-9-]+\.png$/u.test(file)) {
    return NextResponse.json({ error: "asset_not_found" }, { status: 404 });
  }

  try {
    const bytes = await readFile(path.join(GENERATED_DIR, file));
    return new Response(bytes, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=3600, immutable",
      },
    });
  } catch {
    return NextResponse.json({ error: "asset_not_found" }, { status: 404 });
  }
}
