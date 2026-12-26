import { GoogleGenAI } from "@google/genai";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { pcm16ToWavBuffer } from "@/lib/gemini";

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

/**
 * Remove emojis, markdown symbols, and trailing punctuation artifacts that can
 * trigger breathy/scratchy noise at the end of Edge neural TTS output.
 */
export function sanitizeTextForTts(text: string): string {
  const cleaned = text
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/[`*_~#]+/g, "")
    .replace(/\s*[—–]+\s*/g, ", ")
    .replace(/\.{2,}/g, ".")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\s,~-]+$/g, "");

  return cleaned || text.trim();
}

export async function synthesizeEdgeMp3(
  text: string,
  voiceId: string,
  rate: number
): Promise<Buffer> {
  const safeText = sanitizeTextForTts(text);
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 6000,
    synthesisTimeoutMs: 12000,
  });

  try {
    // 96kbps mono MP3 gives dramatically cleaner phrase endings with minimal hiss
    await tts.setMetadata(
      voiceId,
      OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3
    );

    const { audioStream } = tts.toStream(escapeXml(safeText), {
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

export interface InlineTtsOptions {
  enabled?: boolean;
  provider?: "edge" | "gemini" | "browser";
  voiceId?: string;
  rate?: number;
}

export interface InlineAudioPayload {
  audioBase64: string;
  audioMimeType: string;
}

/**
 * Optionally synthesize Edge TTS inline right inside /api/chat or /api/reflex
 * to eliminate the 2nd client <-> server round-trip. Never throws.
 */
export async function tryInlineEdgeTts(
  text: string,
  tts?: InlineTtsOptions
): Promise<InlineAudioPayload | null> {
  if (!tts?.enabled || tts.provider !== "edge" || !text.trim()) {
    return null;
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const mp3 = await Promise.race<Buffer>([
      synthesizeEdgeMp3(
        text,
        tts.voiceId || "en-US-AndrewNeural",
        typeof tts.rate === "number" ? tts.rate : 1.0
      ),
      new Promise<Buffer>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error("Inline TTS timeout")),
          4500
        );
      }),
    ]);

    return {
      audioBase64: mp3.toString("base64"),
      audioMimeType: "audio/mpeg",
    };
  } catch {
    return null;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export async function synthesizeGeminiWav(
  text: string,
  voiceId: string,
  apiKey: string
): Promise<Buffer> {
  const safeText = sanitizeTextForTts(text);
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta" },
  });
  const safeVoice = ["Puck", "Kore", "Fenrir", "Aoede"].includes(voiceId)
    ? voiceId
    : "Puck";

  const response = await ai.models.generateContent({
    model: "gemini-3.8-flash-tts",
    contents: [{ role: "user", parts: [{ text: safeText }] }],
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
