"use client";

import { useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { buildCopyableGeminiProPrompt } from "@/lib/prompts";
import { buildGeminiHeaders } from "@/lib/storage";
import { voicePlayer } from "@/lib/audio-player";
import { AppSettings, ChatSession, DeepCoachingReport } from "@/lib/types";

interface DeepCoachingModalProps {
  session: ChatSession;
  settings: AppSettings;
  onClose: () => void;
  onReportSaved: (report: DeepCoachingReport) => void;
}

export function DeepCoachingModal({
  session,
  settings,
  onClose,
  onReportSaved,
}: DeepCoachingModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [report, setReport] = useState<DeepCoachingReport | null>(
    session.deepCoaching ?? null
  );

  async function runProApi() {
    voicePlayer.unlock();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/pro", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildGeminiHeaders(settings),
        },
        body: JSON.stringify({
          mode: "deep-coaching",
          scenario: session.scenario,
          style: session.style,
          turns: session.turns.map((t) => ({ role: t.role, text: t.text })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(
          data.error ||
            "Không gọi được Gemini Pro API. Bạn có thể bấm Copy Prompt bên dưới để dán qua app Gemini Pro (0đ)!"
        );
        return;
      }
      setReport(data.report);
      onReportSaved(data.report);
    } catch {
      setError(
        "Lỗi kết nối Gemini Pro API. Bạn có thể dùng nút Copy Prompt bên dưới (0đ) nhé!"
      );
    } finally {
      setLoading(false);
    }
  }

  async function copyPromptForWeb() {
    try {
      const promptText = buildCopyableGeminiProPrompt(session);
      await navigator.clipboard.writeText(promptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Không tự copy được. Hãy thử lại trên HTTPS/Safari.");
    }
  }

  function speakText(text: string) {
    voicePlayer.unlock();
    voicePlayer.speak(text, {
      provider: settings.ttsProvider,
      voiceId: settings.voiceId,
      rate: settings.speechRate,
      apiHeaders: buildGeminiHeaders(settings),
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        className="max-h-[86dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#121216] p-5 pb-safe shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <h2 className="text-base font-bold text-white">
                Deep Coaching (Gemini Pro)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              Tổng kết thói quen dùng từ, lỗi Vietlish & nâng cấp câu đắt giá
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/5 text-zinc-400 hover:text-white"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Action buttons */}
        <div className="space-y-2.5">
          {settings.preferCopyPromptForPro ? (
            <>
              <button
                type="button"
                onClick={copyPromptForWeb}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
              >
                {copied ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copied
                  ? "Đã copy! Dán vào Gemini Pro thôi"
                  : "Copy Prompt → Mở App Gemini Pro (0đ)"}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href="https://gemini.google.com"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Mở Gemini Web
                </a>
                <button
                  type="button"
                  onClick={runProApi}
                  disabled={loading}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-2.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                >
                  {loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Dùng Pro API
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={runProApi}
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {loading
                  ? "Gemini Pro đang phân tích sâu..."
                  : report
                    ? "Phân tích lại bằng Gemini Pro API"
                    : "Phân tích sâu bằng Gemini Pro API"}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={copyPromptForWeb}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? "Đã copy!" : "Copy Prompt (0đ)"}
                </button>
                <a
                  href="https://gemini.google.com"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Mở Gemini Web
                </a>
              </div>
            </>
          )}
        </div>

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {report && (
          <div className="mt-4 space-y-3 border-t border-white/10 pt-4 text-xs">
            <div className="flex items-center justify-between text-[10px] text-zinc-400">
              <span>Model: {report.model}</span>
              <span>
                {new Date(report.generatedAt).toLocaleTimeString("vi-VN", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>

            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                Nhận xét tổng quan
              </p>
              <p className="leading-relaxed text-zinc-200">
                {report.overallFeedbackVi}
              </p>
            </div>

            {report.recurringPatternsVi.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-zinc-950/60 p-3">
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  Thói quen dùng từ cần để ý
                </p>
                <ul className="space-y-1.5 text-zinc-300">
                  {report.recurringPatternsVi.map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {report.topUpgrades.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                  Top câu nên nâng cấp
                </p>
                {report.topUpgrades.map((up, idx) => (
                  <div
                    key={idx}
                    className="space-y-1.5 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3"
                  >
                    <p className="text-[11px] text-zinc-400 line-through">
                      &ldquo;{up.youSaid}&rdquo;
                    </p>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-white">
                        &ldquo;{up.nativeVersion}&rdquo;
                      </p>
                      <button
                        type="button"
                        onClick={() => speakText(up.nativeVersion)}
                        className="shrink-0 rounded-lg bg-white/10 p-1.5 text-indigo-300 hover:bg-white/20"
                        aria-label="Nghe câu nâng cấp"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-300">{up.whyVi}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-white/10 bg-zinc-950/60 p-3">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Gợi ý chủ đề buổi sau
              </p>
              <p className="font-medium text-white">
                {report.nextSessionTopicEn}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                {report.nextSessionTopicVi}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
