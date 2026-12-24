"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Mic,
  Play,
  Send,
  Sparkles,
  Square,
  Volume2,
  AlertCircle,
  Zap,
} from "lucide-react";
import {
  detectSupportedMimeType,
  RecordingResult,
  VoiceRecorder,
} from "@/lib/audio-recorder";
import { voicePlayer } from "@/lib/audio-player";
import { buildGeminiHeaders, loadSettings } from "@/lib/storage";
import { AppSettings, DEFAULT_SETTINGS } from "@/lib/types";

interface TierResult {
  ok: boolean;
  model?: string;
  keySource?: string;
  latencyMs?: number;
  error?: string;
}

interface AudioTestResult {
  transcript: string;
  detectedLanguages: string[];
  sampleReply: string;
  model: string;
  latencyMs: number;
}

const SAMPLE_TTS_TEXT =
  "Hey! Don't sweat it — let's just play it by ear and get your English flowing today.";

export function VoiceTestBench() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [supportedCodec, setSupportedCodec] = useState<string>("checking...");

  const [fastStatus, setFastStatus] = useState<TierResult | null>(null);
  const [proStatus, setProStatus] = useState<TierResult | null>(null);
  const [testingTier, setTestingTier] = useState<"fast" | "pro" | null>(null);

  const recorderRef = useRef<VoiceRecorder | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [recording, setRecording] = useState<RecordingResult | null>(null);
  const [localAudioUrl, setLocalAudioUrl] = useState<string | null>(null);
  const [recordError, setRecordError] = useState("");

  const [sendingAudio, setSendingAudio] = useState(false);
  const [audioResult, setAudioResult] = useState<AudioTestResult | null>(null);

  const [speaking, setSpeaking] = useState(false);
  const [ttsNote, setTtsNote] = useState("");

  useEffect(() => {
    let active = true;
    loadSettings().then((loaded) => {
      if (!active) return;
      setSettings(loaded);
      const detected = detectSupportedMimeType();
      setSupportedCodec(detected || "browser-default");
    });
    recorderRef.current = new VoiceRecorder();

    return () => {
      active = false;
      recorderRef.current?.cancel();
      voicePlayer.stop();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (localAudioUrl) {
        URL.revokeObjectURL(localAudioUrl);
      }
    };
  }, [localAudioUrl]);

  async function testGeminiTier(tier: "fast" | "pro") {
    setTestingTier(tier);
    const currentSettings = await loadSettings();
    setSettings(currentSettings);
    try {
      const res = await fetch("/api/health-gemini", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildGeminiHeaders(currentSettings),
        },
        body: JSON.stringify({ tier }),
      });
      const data = await res.json();
      const result: TierResult = data.ok
        ? {
            ok: true,
            model: data.model,
            keySource: data.keySource,
            latencyMs: data.latencyMs,
          }
        : { ok: false, error: data.error || "Kết nối thất bại." };
      if (tier === "fast") setFastStatus(result);
      else setProStatus(result);
    } catch {
      const result: TierResult = { ok: false, error: "Không gọi được API." };
      if (tier === "fast") setFastStatus(result);
      else setProStatus(result);
    } finally {
      setTestingTier(null);
    }
  }

  async function toggleRecording() {
    setRecordError("");
    const recorder = recorderRef.current;
    if (!recorder) return;

    if (!isRecording) {
      // Unlock iOS Safari audio output inside this direct tap handler
      voicePlayer.unlock();
      voicePlayer.stop();
      setAudioResult(null);
      try {
        await recorder.start((level) => setAudioLevel(level));
        setIsRecording(true);
      } catch (err) {
        setRecordError(
          err instanceof Error ? err.message : "Không mở được micro."
        );
      }
    } else {
      voicePlayer.unlock();
      try {
        const res = await recorder.stop();
        setIsRecording(false);
        setAudioLevel(0);
        setRecording(res);
        if (localAudioUrl) URL.revokeObjectURL(localAudioUrl);
        setLocalAudioUrl(URL.createObjectURL(res.blob));
      } catch (err) {
        setIsRecording(false);
        setAudioLevel(0);
        setRecordError(
          err instanceof Error ? err.message : "Lỗi dừng ghi âm."
        );
      }
    }
  }

  function playLocalRecording() {
    if (!localAudioUrl) return;
    const audio = new Audio(localAudioUrl);
    audio.play().catch(() => {});
  }

  async function sendRecordingToGemini() {
    if (!recording) return;
    voicePlayer.unlock();
    setSendingAudio(true);
    setRecordError("");
    setAudioResult(null);

    try {
      const currentSettings = await loadSettings();
      setSettings(currentSettings);
      const res = await fetch("/api/health-gemini", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildGeminiHeaders(currentSettings),
        },
        body: JSON.stringify({
          tier: "fast",
          audioBase64: recording.base64,
          mimeType: recording.mimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setRecordError(data.error || "Gemini không xử lý được audio.");
        return;
      }
      setAudioResult({
        ...data.audioResult,
        model: data.model,
        latencyMs: data.latencyMs,
      });
    } catch {
      setRecordError("Lỗi gửi audio lên server.");
    } finally {
      setSendingAudio(false);
    }
  }

  async function testPartnerVoice() {
    voicePlayer.unlock();
    setTtsNote("");
    const currentSettings = await loadSettings();
    setSettings(currentSettings);
    setSpeaking(true);

    const result = await voicePlayer.speak(SAMPLE_TTS_TEXT, {
      provider: currentSettings.ttsProvider,
      voiceId: currentSettings.voiceId,
      rate: currentSettings.speechRate,
      apiHeaders: buildGeminiHeaders(currentSettings),
      onEnd: () => setSpeaking(false),
    });

    setSpeaking(false);
    if (result.usedFallback) {
      setTtsNote(
        `Đã fallback sang giọng trình duyệt (${result.error || "TTS server lỗi"}).`
      );
    } else if (!result.ok) {
      setTtsNote(result.error || "Không phát được giọng đọc.");
    } else {
      setTtsNote(
        `Đang dùng ${currentSettings.ttsProvider.toUpperCase()} • ${currentSettings.voiceId}`
      );
    }
  }

  return (
    <div className="space-y-4">
      {/* 1. Dual-Model Health Check */}
      <section className="rounded-2xl border border-white/10 bg-[#121216] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-white">
              Kiểm tra Dual-Model Gemini
            </h2>
          </div>
          <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-medium text-zinc-400">
            Fast / Pro
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => testGeminiTier("fast")}
            disabled={testingTier !== null}
            className="flex items-center justify-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2.5 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/20 disabled:opacity-50"
          >
            {testingTier === "fast" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Zap className="h-3.5 w-3.5" />
            )}
            Test Fast
          </button>
          <button
            type="button"
            onClick={() => testGeminiTier("pro")}
            disabled={testingTier !== null}
            className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
          >
            {testingTier === "pro" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Test Pro
          </button>
        </div>

        {(fastStatus || proStatus) && (
          <div className="mt-3 space-y-2">
            {fastStatus && <StatusRow label="Fast" result={fastStatus} />}
            {proStatus && <StatusRow label="Pro" result={proStatus} />}
          </div>
        )}
      </section>

      {/* 2. Mic & Code-Switching Test */}
      <section className="rounded-2xl border border-white/10 bg-[#121216] p-4">
        <div className="mb-1 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mic className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white">
              Test Mic iPhone & Chêm Anh-Việt
            </h2>
          </div>
          <span className="rounded-full bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
            {supportedCodec.split(";")[0]}
          </span>
        </div>
        <p className="mb-4 text-xs text-zinc-400">
          Thử nói 1 câu tiếng Anh có chêm từ tiếng Việt (vd:{" "}
          <span className="text-zinc-200 italic">
            &ldquo;The line was so đông nghẹt người&rdquo;
          </span>
          ).
        </p>

        <div className="flex flex-col items-center gap-3">
          <div className="relative flex items-center justify-center">
            {isRecording && (
              <span className="absolute h-20 w-20 rounded-full bg-rose-500/30 animate-pulse-ring" />
            )}
            <button
              type="button"
              onClick={toggleRecording}
              className={`relative flex h-16 w-16 items-center justify-center rounded-full shadow-lg transition active:scale-95 ${
                isRecording
                  ? "bg-rose-500 text-white shadow-rose-500/30"
                  : "bg-indigo-500 text-white hover:bg-indigo-400 shadow-indigo-500/30"
              }`}
              aria-label={isRecording ? "Dừng ghi âm" : "Bắt đầu ghi âm"}
            >
              {isRecording ? (
                <Square className="h-6 w-6 fill-current" />
              ) : (
                <Mic className="h-7 w-7" />
              )}
            </button>
          </div>

          <div className="w-full max-w-[220px]">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className={`h-full rounded-full transition-all duration-75 ${
                  isRecording ? "bg-emerald-400" : "bg-zinc-600"
                }`}
                style={{
                  width: `${isRecording ? Math.max(8, Math.round(audioLevel * 100)) : 0}%`,
                }}
              />
            </div>
            <p className="mt-1.5 text-center text-[11px] text-zinc-400">
              {isRecording
                ? "Đang nghe... bấm để dừng"
                : recording
                  ? `Đã ghi ${(recording.durationMs / 1000).toFixed(1)}s • ${recording.mimeType}`
                  : "Chạm để thử micro"}
            </p>
          </div>

          {recording && !isRecording && (
            <div className="flex w-full gap-2 pt-1">
              <button
                type="button"
                onClick={playLocalRecording}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
              >
                <Play className="h-3.5 w-3.5" />
                Nghe lại
              </button>
              <button
                type="button"
                onClick={sendRecordingToGemini}
                disabled={sendingAudio}
                className="flex flex-[1.5] items-center justify-center gap-1.5 rounded-xl bg-emerald-500/90 py-2.5 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {sendingAudio ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Gửi Gemini nghe thử
              </button>
            </div>
          )}

          {recordError && (
            <div className="flex w-full items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{recordError}</span>
            </div>
          )}

          {audioResult && (
            <div className="w-full space-y-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs">
              <div className="flex items-center justify-between text-[10px] text-emerald-300">
                <span>
                  Ngôn ngữ: {audioResult.detectedLanguages.join(", ")}
                </span>
                <span>
                  {audioResult.model} • {audioResult.latencyMs}ms
                </span>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                  Gemini nghe được
                </p>
                <p className="mt-0.5 font-medium text-white">
                  &ldquo;{audioResult.transcript}&rdquo;
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                  Partner đáp thử
                </p>
                <p className="mt-0.5 text-indigo-300">
                  {audioResult.sampleReply}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 3. Partner Voice TTS Test */}
      <section className="rounded-2xl border border-white/10 bg-[#121216] p-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-white">
              Test Giọng đọc Partner (TTS)
            </h2>
          </div>
          <span className="text-[10px] text-zinc-400">
            {settings.speechRate.toFixed(2)}x
          </span>
        </div>
        <p className="mb-3 rounded-xl bg-zinc-950/70 p-2.5 text-xs italic text-zinc-300">
          &ldquo;{SAMPLE_TTS_TEXT}&rdquo;
        </p>
        <button
          type="button"
          onClick={testPartnerVoice}
          disabled={speaking}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/15 py-2.5 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-60"
        >
          {speaking ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Volume2 className="h-4 w-4" />
          )}
          {speaking ? "Đang phát giọng Partner..." : "Nghe thử giọng Partner"}
        </button>
        {ttsNote && (
          <p className="mt-2 text-center text-[11px] text-zinc-400">{ttsNote}</p>
        )}
      </section>
    </div>
  );
}

function StatusRow({ label, result }: { label: string; result: TierResult }) {
  if (result.ok) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-[11px]">
        <span className="flex items-center gap-1.5 font-medium text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {label}: {result.model}
        </span>
        <span className="text-zinc-400">
          {result.latencyMs}ms • {result.keySource}
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-[11px] text-rose-300">
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>
        {label}: {result.error}
      </span>
    </div>
  );
}
