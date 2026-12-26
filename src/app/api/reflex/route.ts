import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import {
  extractGeminiOverrides,
  generateJsonWithSchema,
} from "@/lib/gemini";
import {
  buildReflexEvaluatePrompt,
  buildReflexGeneratePrompt,
} from "@/lib/prompts";
import { tryInlineEdgeTts } from "@/lib/tts-server";

const StyleSchema = z.enum([
  "us-casual",
  "us-slang",
  "uk-natural",
  "professional",
]);

const DifficultySchema = z.enum(["B1", "B2", "C1"]);

const InlineTtsSchema = z
  .object({
    enabled: z.boolean(),
    provider: z.enum(["edge", "gemini", "browser"]),
    voiceId: z.string(),
    rate: z.number(),
  })
  .optional();

const GenerateActionSchema = z.object({
  action: z.literal("generate"),
  topicPrompt: z.string().trim().min(1).max(300),
  difficulty: DifficultySchema.default("B1"),
  style: StyleSchema.default("us-casual"),
  targetVaultItem: z
    .object({
      phrase: z.string().trim().min(1).max(120),
      meaningVi: z.string().trim().max(240),
    })
    .nullable()
    .optional(),
  recentSentences: z.array(z.string()).max(12).default([]),
});

const EvaluateActionSchema = z.object({
  action: z.literal("evaluate"),
  vietnameseSentence: z.string().trim().min(1).max(500),
  difficulty: DifficultySchema.default("B1"),
  style: StyleSchema.default("us-casual"),
  targetVaultPhrase: z.string().trim().max(120).nullable().optional(),
  audioBase64: z.string().min(1).optional(),
  mimeType: z.string().optional(),
  textInput: z.string().trim().max(800).optional(),
  inlineTts: InlineTtsSchema,
});

const ReflexRequestSchema = z.discriminatedUnion("action", [
  GenerateActionSchema,
  EvaluateActionSchema,
]);

const GenerateResponseSchema = z.object({
  vietnameseSentence: z.string(),
  contextTagVi: z.string(),
  hintKeywordsEn: z.array(z.string()).default([]),
});

const EvaluateResponseSchema = z.object({
  userTranscript: z.string(),
  naturalnessScore: z.number().min(1).max(10),
  verdictVi: z.string(),
  wordChoiceFeedbackVi: z.string().nullable().optional(),
  naturalVersion: z.string(),
  nativeSlangVersion: z.string(),
  keyPhraseToSave: z
    .object({
      phrase: z.string(),
      meaningVi: z.string(),
    })
    .nullable()
    .optional(),
  usedTargetVaultPhrase: z.boolean().default(false),
  rescues: z
    .array(
      z.object({
        vietnameseTerm: z.string(),
        englishOptions: z.array(z.string()).min(1),
        naturalSentence: z.string(),
      })
    )
    .default([]),
});

export async function POST(req: NextRequest) {
  const unauthorized = requireAuth(req);
  if (unauthorized) return unauthorized;

  let body: z.infer<typeof ReflexRequestSchema>;
  try {
    const raw = await req.json();
    body = ReflexRequestSchema.parse(raw);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Dữ liệu luyện phản xạ không hợp lệ." },
      { status: 400 }
    );
  }

  const overrides = extractGeminiOverrides(req);

  try {
    if (body.action === "generate") {
      const { systemInstruction, userPrompt } = buildReflexGeneratePrompt({
        topicPrompt: body.topicPrompt,
        difficulty: body.difficulty,
        style: body.style,
        targetVaultItem: body.targetVaultItem,
        recentSentences: body.recentSentences,
      });

      const result = await generateJsonWithSchema({
        tier: "fast",
        overrides,
        systemInstruction,
        userPrompt,
        schema: GenerateResponseSchema,
        temperature: 0.85,
        maxOutputTokens: 320,
      });

      return NextResponse.json({
        ok: true,
        card: {
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
          vietnameseSentence: result.data.vietnameseSentence,
          contextTagVi: result.data.contextTagVi,
          targetVaultPhrase: body.targetVaultItem?.phrase ?? null,
          hintKeywordsEn: result.data.hintKeywordsEn,
        },
        model: result.model,
        latencyMs: result.latencyMs,
      });
    }

    if (!body.audioBase64 && !body.textInput) {
      return NextResponse.json(
        { ok: false, error: "Cần gửi file ghi âm hoặc câu trả lời văn bản." },
        { status: 400 }
      );
    }

    const { systemInstruction, userPrompt } = buildReflexEvaluatePrompt({
      vietnameseSentence: body.vietnameseSentence,
      difficulty: body.difficulty,
      style: body.style,
      targetVaultPhrase: body.targetVaultPhrase,
      textInput: body.audioBase64 ? undefined : body.textInput,
    });

    const result = await generateJsonWithSchema({
      tier: "fast",
      overrides,
      systemInstruction,
      userPrompt,
      audioPart: body.audioBase64
        ? {
            base64: body.audioBase64,
            mimeType: body.mimeType || "audio/mp4",
          }
        : undefined,
      schema: EvaluateResponseSchema,
      temperature: 0.4,
      maxOutputTokens: 650,
    });

    const inlineAudio = await tryInlineEdgeTts(
      result.data.naturalVersion,
      body.inlineTts
    );

    return NextResponse.json({
      ok: true,
      evaluation: {
        ...result.data,
        naturalnessScore: Math.round(result.data.naturalnessScore),
        wordChoiceFeedbackVi: result.data.wordChoiceFeedbackVi ?? null,
        keyPhraseToSave: result.data.keyPhraseToSave ?? null,
      },
      audioBase64: inlineAudio?.audioBase64 ?? null,
      audioMimeType: inlineAudio?.audioMimeType ?? null,
      model: result.model,
      latencyMs: result.latencyMs,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Lỗi xử lý bài phản xạ với Gemini.";
    const status = message.includes("Chưa cấu hình") ? 400 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
