import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import {
  extractGeminiOverrides,
  pcm16ToWavBuffer,
  resolveGeminiConfig,
} from "@/lib/gemini";

const TtsRequestSchema = z.object({
  text: z.string().trim().min(1).max(1500),
  voiceId: z.string().trim().min(1).default("en-US-AndrewNeural"),
  rate: z.number().min(0.75).max(1.3).default(1.0),
  provider: z.enum(["edge", "gemini"]).default("edge"),
});

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function rateToEdgePercent(rate: number): string {
  const pct = Math.round((rate - 1.0) * 100);
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

async function synthesizeWithEdge(
  text: string,
  voiceId: string,
  rate: number
): Promise<Buffer> {
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 10000,
    synthesisTimeoutMs: 25000,
  });

  try {
    await tts.setMetadata(
      voiceId,
      OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
    );

    const { audioStream } = tts.toStream(escapeXml(text), {
      rate: rateToEdgePercent(rate),
    });

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (chunk: Buffer | Uint8Array) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on("end", () => resolve());
      audioStream.on("error", (err: Error) => reject(err));
    });

    const merged = Buffer.concat(chunks);
    if (merged.length === 0) {
      throw new Error("Edge TTS trả về audio rỗng.");
    }
    return merged;
  } finally {
    try {
      tts.close();
    } catch {
      // ignore close errors
    }
  }
}

async function synthesizeWithGemini(
  text: string,
  voiceId: string,
  req: NextRequest
): Promise<Buffer> {
  const { apiKey } = resolveGeminiConfig("fast", extractGeminiOverrides(req));
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta" },
  });
  const safeVoice = ["Puck", "Kore", "Fenrir", "Aoede"].includes(voiceId)
    ? voiceId
    : "Puck";

  const response = await ai.models.generateContent({
    model: "gemini-3.8-flash-tts",
    contents: [{ role: "user", parts: [{ text }] }],
    config: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: safeVoice },
        },
      },
    },
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const audioData = parts.find((p) => p.inlineData?.data)?.inlineData?.data;

  if (!audioData) {
    throw new Error("Gemini TTS không trả về dữ liệu âm thanh.");
  }

  const pcmBuffer = Buffer.from(audioData, "base64");
  return pcm16ToWavBuffer(pcmBuffer, 24000, 1);
}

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
      const wav = await synthesizeWithGemini(body.text, body.voiceId, req);
      return new NextResponse(new Uint8Array(wav), {
        status: 200,
        headers: {
          "Content-Type": "audio/wav",
          "Cache-Control": "no-store",
        },
      });
    }

    const mp3 = await synthesizeWithEdge(body.text, body.voiceId, body.rate);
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
