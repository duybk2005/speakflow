import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import {
  extractGeminiOverrides,
  generateJsonWithSchema,
} from "@/lib/gemini";

const HealthSchema = z.object({
  tier: z.enum(["fast", "pro"]).default("fast"),
  audioBase64: z.string().min(1).optional(),
  mimeType: z.string().optional(),
});

const PingResponseSchema = z.object({
  status: z.string(),
  greeting: z.string().optional(),
});

const AudioTestResponseSchema = z.object({
  transcript: z.string(),
  detectedLanguages: z.array(z.string()),
  sampleReply: z.string(),
});

export async function POST(req: NextRequest) {
  const unauthorized = requireAuth(req);
  if (unauthorized) return unauthorized;

  try {
    const rawBody = await req.json().catch(() => ({}));
    const body = HealthSchema.parse(rawBody);
    const overrides = extractGeminiOverrides(req);

    if (body.audioBase64) {
      const result = await generateJsonWithSchema({
        tier: "fast",
        overrides,
        systemInstruction:
          "You are a bilingual English-Vietnamese listener testing speech understanding with code-switching. Preserve Vietnamese words spoken inside English sentences exactly as heard.",
        userPrompt:
          'Transcribe the audio accurately (keeping mixed Vietnamese/English code-switching intact). Return JSON with keys: "transcript" (string), "detectedLanguages" (array of strings like ["en","vi"]), and "sampleReply" (one short, friendly casual English reply reacting to what was said).',
        audioPart: {
          base64: body.audioBase64,
          mimeType: body.mimeType || "audio/mp4",
        },
        schema: AudioTestResponseSchema,
        temperature: 0.3,
      });

      return NextResponse.json({
        ok: true,
        tier: "fast",
        model: result.model,
        keySource: result.keySource,
        latencyMs: result.latencyMs,
        audioResult: result.data,
      });
    }

    const ping = await generateJsonWithSchema({
      tier: body.tier,
      overrides,
      userPrompt:
        'Return JSON: {"status":"ok","greeting":"Ready to practice speaking!"}',
      schema: PingResponseSchema,
      temperature: 0.1,
    });

    return NextResponse.json({
      ok: true,
      tier: body.tier,
      model: ping.model,
      keySource: ping.keySource,
      latencyMs: ping.latencyMs,
      greeting: ping.data.greeting,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Lỗi kết nối Gemini API.";
    const status = message.includes("Chưa cấu hình") ? 400 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
