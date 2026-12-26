import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { NextRequest } from "next/server";
import { z } from "zod";

export type GeminiTier = "fast" | "pro";
export type KeySource =
  | "settings-fast"
  | "settings-pro"
  | "env-fast"
  | "env-pro"
  | "env-default";

export interface GeminiOverrides {
  fastKey?: string;
  proKey?: string;
  fastModel?: string;
  proModel?: string;
}

function cleanHeader(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function extractGeminiOverrides(req: NextRequest): GeminiOverrides {
  return {
    fastKey: cleanHeader(req.headers.get("x-gemini-fast-key")),
    proKey: cleanHeader(req.headers.get("x-gemini-pro-key")),
    fastModel: cleanHeader(req.headers.get("x-gemini-fast-model")),
    proModel: cleanHeader(req.headers.get("x-gemini-pro-model")),
  };
}

const DEPRECATED_FAST_MODELS = new Set([
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-1.5-flash",
]);

const DEPRECATED_PRO_MODELS = new Set([
  "gemini-2.5-pro",
  "gemini-1.5-pro",
]);

function normalizeDeprecatedModel(model: string, tier: GeminiTier): string {
  const clean = model.trim().replace(/^models\//, "");
  if (tier === "fast" && DEPRECATED_FAST_MODELS.has(clean)) {
    return "gemini-3.5-flash-lite";
  }
  if (tier === "pro" && DEPRECATED_PRO_MODELS.has(clean)) {
    return "gemini-3.8-flash";
  }
  return clean;
}

const FAST_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-flash-latest",
];

const PRO_FALLBACK_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.5-flash-lite",
];

function isRetryableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /503|UNAVAILABLE|high demand|overloaded|429|RESOURCE_EXHAUSTED|quota|404|NOT_FOUND|fetch failed|ETIMEDOUT|timeout/i.test(
    msg
  );
}

function isThinkingConfigError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /400|INVALID_ARGUMENT/i.test(msg) && /thinking/i.test(msg);
}

function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: number; message?: string; status?: string };
    };
    if (parsed?.error?.message) {
      const code = parsed.error.code;
      if (code === 503 || /high demand|overloaded|UNAVAILABLE/i.test(parsed.error.message)) {
        return "Máy chủ AI đang quá tải tạm thời (high demand). Mình đã thử chuyển model dự phòng nhưng đều bận — bạn chờ vài giây bấm lại nhé.";
      }
      if (code === 429) {
        return "Hết lượt miễn phí tạm thời (429). Chờ vài giây thử lại hoặc đổi model trong Settings.";
      }
      if (code === 404) {
        return `Model không còn khả dụng (404): ${parsed.error.message}`;
      }
      return parsed.error.message;
    }
  } catch {
    // raw text is not JSON
  }
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(raw)) {
    return "Máy chủ AI đang quá tải tạm thời (high demand). Bạn chờ vài giây bấm lại nhé.";
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    return "Hết lượt miễn phí tạm thời (429). Chờ vài giây thử lại hoặc đổi model trong Settings.";
  }
  return raw;
}

export function resolveGeminiConfig(
  tier: GeminiTier,
  overrides?: GeminiOverrides
): { apiKey: string; model: string; keySource: KeySource } {
  const envFastKey = process.env.GEMINI_FAST_API_KEY?.trim() || undefined;
  const envProKey = process.env.GEMINI_PRO_API_KEY?.trim() || undefined;
  const envDefaultKey = process.env.GEMINI_API_KEY?.trim() || undefined;

  if (tier === "fast") {
    const model = normalizeDeprecatedModel(
      overrides?.fastModel ||
        process.env.GEMINI_FAST_MODEL?.trim() ||
        "gemini-3.5-flash-lite",
      "fast"
    );

    if (overrides?.fastKey) {
      return { apiKey: overrides.fastKey, model, keySource: "settings-fast" };
    }
    if (envFastKey) {
      return { apiKey: envFastKey, model, keySource: "env-fast" };
    }
    if (envDefaultKey) {
      return { apiKey: envDefaultKey, model, keySource: "env-default" };
    }

    throw new Error(
      "Chưa cấu hình Gemini Fast API Key. Vào tab Settings để dán key hoặc đặt biến GEMINI_API_KEY trong .env.local."
    );
  }

  const model = normalizeDeprecatedModel(
    overrides?.proModel ||
      process.env.GEMINI_PRO_MODEL?.trim() ||
      "gemini-3.8-flash",
    "pro"
  );

  if (overrides?.proKey) {
    return { apiKey: overrides.proKey, model, keySource: "settings-pro" };
  }
  if (envProKey) {
    return { apiKey: envProKey, model, keySource: "env-pro" };
  }
  if (overrides?.fastKey) {
    return { apiKey: overrides.fastKey, model, keySource: "settings-fast" };
  }
  if (envFastKey) {
    return { apiKey: envFastKey, model, keySource: "env-fast" };
  }
  if (envDefaultKey) {
    return { apiKey: envDefaultKey, model, keySource: "env-default" };
  }

  throw new Error(
    "Chưa cấu hình Gemini Pro API Key (hoặc Fast Key dự phòng). Vào tab Settings để thêm key."
  );
}

export function getGeminiClient(
  tier: GeminiTier,
  overrides?: GeminiOverrides
): { ai: GoogleGenAI; model: string; keySource: KeySource } {
  const { apiKey, model, keySource } = resolveGeminiConfig(tier, overrides);
  return {
    ai: new GoogleGenAI({ apiKey }),
    model,
    keySource,
  };
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

export interface AudioPart {
  base64: string;
  mimeType: string;
}

export async function generateJsonWithSchema<T>({
  tier,
  overrides,
  systemInstruction,
  userPrompt,
  audioPart,
  schema,
  temperature = 0.7,
  maxOutputTokens,
}: {
  tier: GeminiTier;
  overrides?: GeminiOverrides;
  systemInstruction?: string;
  userPrompt: string;
  audioPart?: AudioPart;
  schema: z.ZodType<T>;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<{ data: T; model: string; keySource: KeySource; latencyMs: number }> {
  const startedAt = Date.now();
  const { ai, model, keySource } = getGeminiClient(tier, overrides);

  const parts: Array<
    | { text: string }
    | { inlineData: { data: string; mimeType: string } }
  > = [];

  if (audioPart) {
    const cleanMime = audioPart.mimeType.split(";")[0].trim() || "audio/mp4";
    parts.push({
      inlineData: {
        data: audioPart.base64,
        mimeType: cleanMime,
      },
    });
  }

  parts.push({ text: userPrompt });

  const fallbacks = tier === "fast" ? FAST_FALLBACK_MODELS : PRO_FALLBACK_MODELS;
  const candidateModels = [
    model,
    ...fallbacks.filter((m) => m !== model),
  ].slice(0, 3);

  const defaultThinkingLevel =
    tier === "fast" ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;

  let response: Awaited<ReturnType<typeof ai.models.generateContent>> | undefined;
  let usedModel = model;
  let lastError: unknown;

  for (let i = 0; i < candidateModels.length; i++) {
    const candidate = candidateModels[i];
    const baseConfig = {
      systemInstruction,
      responseMimeType: "application/json" as const,
      temperature,
      ...(maxOutputTokens ? { maxOutputTokens } : {}),
    };

    try {
      response = await ai.models.generateContent({
        model: candidate,
        contents: [{ role: "user", parts }],
        config: {
          ...baseConfig,
          thinkingConfig: { thinkingLevel: defaultThinkingLevel },
        },
      });
      usedModel = candidate;
      break;
    } catch (err) {
      if (isThinkingConfigError(err)) {
        try {
          response = await ai.models.generateContent({
            model: candidate,
            contents: [{ role: "user", parts }],
            config: baseConfig,
          });
          usedModel = candidate;
          break;
        } catch (retryErr) {
          lastError = retryErr;
          if (i < candidateModels.length - 1 && isRetryableGeminiError(retryErr)) {
            continue;
          }
          break;
        }
      }
      lastError = err;
      if (i < candidateModels.length - 1 && isRetryableGeminiError(err)) {
        continue;
      }
      break;
    }
  }

  if (!response) {
    throw new Error(formatGeminiError(lastError));
  }

  const rawText = response.text ?? "";
  if (!rawText.trim()) {
    throw new Error("Gemini trả về phản hồi rỗng.");
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripJsonFences(rawText));
  } catch {
    throw new Error("Không parse được JSON từ Gemini. Thử gửi lại nhé.");
  }

  const data = schema.parse(parsedJson);
  return {
    data,
    model: usedModel,
    keySource,
    latencyMs: Date.now() - startedAt,
  };
}

export function pcm16ToWavBuffer(
  pcmBuffer: Buffer,
  sampleRate = 24000,
  channels = 1
): Buffer {
  // Align to complete 16-bit PCM samples
  const evenLen = pcmBuffer.length - (pcmBuffer.length % 2);
  const cleaned = Buffer.from(pcmBuffer.subarray(0, evenLen));
  const totalSamples = cleaned.length / 2;

  // Trim up to 120ms of trailing hiss/low-amplitude noise
  const maxTrimSamples = Math.min(
    Math.floor(sampleRate * 0.12) * channels,
    Math.max(0, totalSamples - Math.floor(sampleRate * 0.2))
  );
  let endSample = totalSamples;
  const threshold = 220; // ~0.6% full scale
  while (
    endSample > totalSamples - maxTrimSamples &&
    endSample > 0 &&
    Math.abs(cleaned.readInt16LE((endSample - 1) * 2)) < threshold
  ) {
    endSample--;
  }

  // Apply a 30ms linear fade-out to eliminate end clicks/static
  const fadeSamples = Math.min(
    Math.floor(sampleRate * 0.03) * channels,
    endSample
  );
  const fadeStart = endSample - fadeSamples;
  for (let i = 0; i < fadeSamples; i++) {
    const idx = (fadeStart + i) * 2;
    const sample = cleaned.readInt16LE(idx);
    const gain = 1 - i / Math.max(1, fadeSamples);
    cleaned.writeInt16LE(Math.round(sample * gain), idx);
  }

  const finalPcm = cleaned.subarray(0, endSample * 2);
  const bitsPerSample = 16;
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const dataSize = finalPcm.length;

  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // Linear PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, finalPcm]);
}
