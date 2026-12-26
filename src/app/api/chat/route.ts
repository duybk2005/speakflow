import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import {
  extractGeminiOverrides,
  generateJsonWithSchema,
} from "@/lib/gemini";
import {
  buildPartnerTurnPrompt,
  buildStartSessionPrompt,
  shouldDropNativePhrase,
} from "@/lib/prompts";
import { tryInlineEdgeTts } from "@/lib/tts-server";

const StyleSchema = z.enum([
  "us-casual",
  "us-slang",
  "uk-natural",
  "professional",
]);

const VocabLevelSchema = z.enum(["easy", "medium", "advanced"]);

const InlineTtsSchema = z
  .object({
    enabled: z.boolean(),
    provider: z.enum(["edge", "gemini", "browser"]),
    voiceId: z.string(),
    rate: z.number(),
  })
  .optional();

const FrequencySchema = z.enum(["low", "medium", "high"]);

const StartActionSchema = z.object({
  action: z.literal("start"),
  scenario: z.string().trim().min(1).max(400),
  style: StyleSchema.default("us-casual"),
  vocabLevel: VocabLevelSchema.default("easy"),
  userProfile: z.string().max(600).optional(),
  vaultFocusWords: z.array(z.string()).max(10).optional(),
  inlineTts: InlineTtsSchema,
});

const TurnActionSchema = z.object({
  action: z.literal("turn"),
  scenario: z.string().trim().min(1).max(400),
  style: StyleSchema.default("us-casual"),
  vocabLevel: VocabLevelSchema.default("easy"),
  userProfile: z.string().max(600).optional(),
  nativeDropFrequency: FrequencySchema.default("medium"),
  userTurnNumber: z.number().int().min(1),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string(),
      })
    )
    .max(30)
    .default([]),
  audioBase64: z.string().min(1).optional(),
  mimeType: z.string().optional(),
  textInput: z.string().trim().max(1000).optional(),
  activeChallengePhrase: z.string().trim().max(120).optional(),
  vaultFocusWords: z.array(z.string()).max(10).optional(),
  inlineTts: InlineTtsSchema,
});

const ChatRequestSchema = z.discriminatedUnion("action", [
  StartActionSchema,
  TurnActionSchema,
]);

const StartResponseSchema = z.object({
  partnerReply: z.string(),
  replyHints: z.array(z.string()).min(1).max(4),
});

const TurnResponseSchema = z.object({
  userTranscript: z.string(),
  partnerReply: z.string(),
  rescues: z
    .array(
      z.object({
        vietnameseTerm: z.string(),
        englishOptions: z.array(z.string()).min(1),
        naturalSentence: z.string(),
      })
    )
    .default([]),
  upgrades: z
    .array(
      z.object({
        originalSnippet: z.string(),
        betterPhrase: z.string(),
        fullNativeSentence: z.string(),
        reasonVi: z.string(),
      })
    )
    .default([]),
  nativeDrop: z
    .object({
      phrase: z.string(),
      meaningVi: z.string(),
      register: z.enum(["casual", "slang", "idiom", "formal"]),
      exampleEn: z.string(),
    })
    .nullable()
    .optional(),
  replyHints: z.array(z.string()).default([]),
  challengeCompleted: z.boolean().default(false),
});

export async function POST(req: NextRequest) {
  const unauthorized = requireAuth(req);
  if (unauthorized) return unauthorized;

  let body: z.infer<typeof ChatRequestSchema>;
  try {
    const raw = await req.json();
    body = ChatRequestSchema.parse(raw);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Dữ liệu gửi lên không hợp lệ." },
      { status: 400 }
    );
  }

  const overrides = extractGeminiOverrides(req);

  try {
    if (body.action === "start") {
      const { systemInstruction, userPrompt } = buildStartSessionPrompt({
        scenario: body.scenario,
        style: body.style,
        vocabLevel: body.vocabLevel,
        userProfile: body.userProfile,
        vaultFocusWords: body.vaultFocusWords,
      });

      const result = await generateJsonWithSchema({
        tier: "fast",
        overrides,
        systemInstruction,
        userPrompt,
        schema: StartResponseSchema,
        temperature: 0.8,
        maxOutputTokens: 400,
      });

      const inlineAudio = await tryInlineEdgeTts(
        result.data.partnerReply,
        body.inlineTts
      );

      return NextResponse.json({
        ok: true,
        partnerReply: result.data.partnerReply,
        replyHints: result.data.replyHints,
        audioBase64: inlineAudio?.audioBase64 ?? null,
        audioMimeType: inlineAudio?.audioMimeType ?? null,
        model: result.model,
        latencyMs: result.latencyMs,
      });
    }

    if (!body.audioBase64 && !body.textInput) {
      return NextResponse.json(
        { ok: false, error: "Cần gửi file ghi âm hoặc tin nhắn văn bản." },
        { status: 400 }
      );
    }

    const triggerDrop = shouldDropNativePhrase(
      body.userTurnNumber,
      body.nativeDropFrequency
    );

    const { systemInstruction, userPrompt } = buildPartnerTurnPrompt({
      scenario: body.scenario,
      style: body.style,
      vocabLevel: body.vocabLevel,
      userProfile: body.userProfile,
      history: body.history,
      shouldTriggerNativeDrop: triggerDrop,
      activeChallengePhrase: body.activeChallengePhrase,
      vaultFocusWords: body.vaultFocusWords,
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
      schema: TurnResponseSchema,
      temperature: 0.7,
      maxOutputTokens: 700,
    });

    const inlineAudio = await tryInlineEdgeTts(
      result.data.partnerReply,
      body.inlineTts
    );

    return NextResponse.json({
      ok: true,
      userTranscript: result.data.userTranscript,
      partnerReply: result.data.partnerReply,
      rescues: result.data.rescues,
      upgrades: result.data.upgrades,
      nativeDrop: result.data.nativeDrop ?? null,
      replyHints: result.data.replyHints,
      challengeCompleted: result.data.challengeCompleted,
      audioBase64: inlineAudio?.audioBase64 ?? null,
      audioMimeType: inlineAudio?.audioMimeType ?? null,
      model: result.model,
      latencyMs: result.latencyMs,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Lỗi xử lý hội thoại với Gemini.";
    const status = message.includes("Chưa cấu hình") ? 400 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
