import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import {
  extractGeminiOverrides,
  generateJsonWithSchema,
} from "@/lib/gemini";
import {
  buildAskProPrompt,
  buildDeepCoachingPrompt,
} from "@/lib/prompts";

const StyleSchema = z.enum([
  "us-casual",
  "us-slang",
  "uk-natural",
  "professional",
]);

const AskProRequestSchema = z.object({
  mode: z.literal("ask-pro"),
  targetSentence: z.string().trim().min(1).max(600),
  contextSummary: z.string().max(600).optional(),
  style: StyleSchema.default("us-casual"),
});

const DeepCoachingRequestSchema = z.object({
  mode: z.literal("deep-coaching"),
  scenario: z.string().trim().min(1).max(400),
  style: StyleSchema.default("us-casual"),
  turns: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string(),
      })
    )
    .min(2)
    .max(80),
});

const ProRequestSchema = z.discriminatedUnion("mode", [
  AskProRequestSchema,
  DeepCoachingRequestSchema,
]);

const AskProResponseSchema = z.object({
  nuanceVi: z.string(),
  alternatives: z
    .array(
      z.object({
        label: z.string(),
        sentence: z.string(),
        vibe: z.string(),
      })
    )
    .min(1)
    .max(4),
});

const DeepCoachingResponseSchema = z.object({
  overallFeedbackVi: z.string(),
  recurringPatternsVi: z.array(z.string()).default([]),
  topUpgrades: z
    .array(
      z.object({
        youSaid: z.string(),
        nativeVersion: z.string(),
        whyVi: z.string(),
      })
    )
    .default([]),
  nextSessionTopicEn: z.string(),
  nextSessionTopicVi: z.string(),
});

export async function POST(req: NextRequest) {
  const unauthorized = requireAuth(req);
  if (unauthorized) return unauthorized;

  let body: z.infer<typeof ProRequestSchema>;
  try {
    const raw = await req.json();
    body = ProRequestSchema.parse(raw);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Dữ liệu gửi lên Gemini Pro không hợp lệ." },
      { status: 400 }
    );
  }

  const overrides = extractGeminiOverrides(req);

  try {
    if (body.mode === "ask-pro") {
      const { systemInstruction, userPrompt } = buildAskProPrompt({
        targetSentence: body.targetSentence,
        contextSummary: body.contextSummary,
        style: body.style,
      });

      const result = await generateJsonWithSchema({
        tier: "pro",
        overrides,
        systemInstruction,
        userPrompt,
        schema: AskProResponseSchema,
        temperature: 0.5,
      });

      return NextResponse.json({
        ok: true,
        analysis: {
          ...result.data,
          model: result.model,
        },
        model: result.model,
        keySource: result.keySource,
        latencyMs: result.latencyMs,
      });
    }

    const { systemInstruction, userPrompt } = buildDeepCoachingPrompt({
      scenario: body.scenario,
      style: body.style,
      turns: body.turns,
    });

    const result = await generateJsonWithSchema({
      tier: "pro",
      overrides,
      systemInstruction,
      userPrompt,
      schema: DeepCoachingResponseSchema,
      temperature: 0.45,
    });

    return NextResponse.json({
      ok: true,
      report: {
        ...result.data,
        generatedAt: new Date().toISOString(),
        model: result.model,
      },
      model: result.model,
      keySource: result.keySource,
      latencyMs: result.latencyMs,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Lỗi gọi Gemini Pro API.";
    const status = message.includes("Chưa cấu hình") ? 400 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
