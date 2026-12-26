import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { extractGeminiOverrides, resolveGeminiConfig } from "@/lib/gemini";
import { synthesizeEdgeMp3, synthesizeGeminiWav } from "@/lib/tts-server";

const TtsRequestSchema = z.object({
  text: z.string().trim().min(1).max(1500),
  voiceId: z.string().trim().min(1).default("en-US-AndrewNeural"),
  rate: z.number().min(0.75).max(1.3).default(1.0),
  provider: z.enum(["edge", "gemini"]).default("edge"),
});

export async function POST(req: NextRequest) {
  const unauthorized = requireAuth(req);
  if (unauthorized) return unauthorized;

  let body: z.infer<typeof TtsRequestSchema>;
  try {
    const raw = await req.json();
    body = TtsRequestSchema.parse(raw);
  } catch {
    return NextResponse.json(
      { error: "Payload TTS không hợp lệ (cần text, voiceId, rate, provider)." },
      { status: 400 }
    );
  }

  try {
    if (body.provider === "gemini") {
      const { apiKey } = resolveGeminiConfig("fast", extractGeminiOverrides(req));
      const wav = await synthesizeGeminiWav(body.text, body.voiceId, apiKey);
      return new NextResponse(new Uint8Array(wav), {
        status: 200,
        headers: {
          "Content-Type": "audio/wav",
          "Cache-Control": "no-store",
        },
      });
    }

    const mp3 = await synthesizeEdgeMp3(body.text, body.voiceId, body.rate);
    return new NextResponse(new Uint8Array(mp3), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Lỗi tổng hợp giọng nói (TTS).";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
