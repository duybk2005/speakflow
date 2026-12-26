"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Flame,
  Keyboard,
  Lightbulb,
  Loader2,
  Mic,
  RefreshCw,
  Send,
  Square,
  Star,
  Timer,
  Volume2,
  Zap,
} from "lucide-react";
import { voicePlayer } from "@/lib/audio-player";
import { VoiceRecorder } from "@/lib/audio-recorder";
import { LiveSpeechPreview } from "@/lib/live-speech";
import { ProgressiveText } from "@/components/ProgressiveText";
import {
  buildGeminiHeaders,
  loadSettings,
  loadVocab,
  upsertVocabItem,
} from "@/lib/storage";
import {
  AppSettings,
  DEFAULT_SETTINGS,
  REFLEX_TOPICS,
  ReflexDifficulty,
  ReflexEvaluation,
  ReflexPromptCard,
  ReflexTopicId,
  VocabItem,
} from "@/lib/types";

const DIFFICULTIES: ReflexDifficulty[] = ["B1", "B2", "C1"];
const TIMER_DURATION_MS = 5000;

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ReflexDrill() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [vocab, setVocab] = useState<VocabItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [topicId, setTopicId] = useState<ReflexTopicId>("daily");
  const [difficulty, setDifficulty] = useState<ReflexDifficulty>("B1");
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [streak, setStreak] = useState(0);

  const [card, setCard] = useState<ReflexPromptCard | null>(null);
  const [evaluation, setEvaluation] = useState<ReflexEvaluation | null>(null);
  const [showHints, setShowHints] = useState(false);

  const [loadingCard, setLoadingCard] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [inputMode, setInputMode] = useState<"voice" | "text">("voice");
  const [textDraft, setTextDraft] = useState("");

  const [remainingMs, setRemainingMs] = useState(TIMER_DURATION_MS);
  const timerRef = useRef<number | null>(null);

  const recorderRef = useRef<VoiceRecorder | null>(null);
  const liveSpeechRef = useRef<LiveSpeechPreview | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [evalAnimKey, setEvalAnimKey] = useState("");
  const [speakingTarget, setSpeakingTarget] = useState<"natural" | "native" | null>(null);
  const [speakingProgress, setSpeakingProgress] = useState(1);

  const cardCountRef = useRef(0);
  const vaultCursorRef = useRef(0);
  const recentRef = useRef<string[]>([]);

  const unmastered = vocab.filter((v) => v.mastery !== "mastered");
  const savedKeys = new Set(vocab.map((v) => v.phrase.trim().toLowerCase()));

  useEffect(() => {
    let active = true;
    Promise.all([loadSettings(), loadVocab()]).then(([s, v]) => {
      if (!active) return;
      setSettings(s);
      setVocab(v);
      const params = new URLSearchParams(window.location.search);
      if (params.get("mode") === "vault") {
        setTopicId("vault-focus");
      }
      setLoaded(true);
    });
    recorderRef.current = new VoiceRecorder();
    liveSpeechRef.current = new LiveSpeechPreview();
    return () => {
      active = false;
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      liveSpeechRef.current?.stop();
      recorderRef.current?.cancel();
      voicePlayer.stop();
    };
  }, []);

  // Countdown bar when 5s timer is enabled and waiting for user to speak
  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (!timerEnabled || !card || evaluation || isRecording || evaluating || loadingCard) {
      return;
    }
    const startAt = Date.now();
    timerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startAt;
      const left = Math.max(0, TIMER_DURATION_MS - elapsed);
      setRemainingMs(left);
      if (left <= 0 && timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }, 80);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [timerEnabled, card, evaluation, isRecording, evaluating, loadingCard]);

  function pickTargetVaultItem(
    selectedTopic: ReflexTopicId,
    currentVocab: VocabItem[]
  ): { phrase: string; meaningVi: string } | null {
    const pool = currentVocab.filter((v) => v.mastery !== "mastered");
    if (pool.length === 0) return null;

    const nextCount = cardCountRef.current + 1;
    const shouldInject =
      selectedTopic === "vault-focus" ||
      nextCount % 5 === 2 ||
      nextCount % 5 === 4;

    if (!shouldInject) return null;
    const chosen = pool[vaultCursorRef.current % pool.length];
    vaultCursorRef.current += 1;
    return { phrase: chosen.phrase, meaningVi: chosen.meaningVi };
  }

  async function generateNextCard(overrideTopic?: ReflexTopicId, overrideDiff?: ReflexDifficulty) {
    voicePlayer.unlock();
    voicePlayer.stop();
    const activeTopic = overrideTopic ?? topicId;
    const activeDiff = overrideDiff ?? difficulty;

    setLoadingCard(true);
    setErrorMsg("");
    setEvaluation(null);
    setShowHints(false);
    setTextDraft("");
    setRemainingMs(TIMER_DURATION_MS);

    try {
      const [currentSettings, currentVocab] = await Promise.all([
        loadSettings(),
        loadVocab(),
      ]);
      setSettings(currentSettings);
      setVocab(currentVocab);

      const topicMeta =
        REFLEX_TOPICS.find((t) => t.id === activeTopic) ?? REFLEX_TOPICS[0];
      const targetVaultItem = pickTargetVaultItem(activeTopic, currentVocab);

      const res = await fetch("/api/reflex", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildGeminiHeaders(currentSettings),
        },
        body: JSON.stringify({
          action: "generate",
          topicPrompt: topicMeta.prompt,
          difficulty: activeDiff,
          style: currentSettings.partnerStyle,
          targetVaultItem,
          recentSentences: recentRef.current,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(
          data.error ||
            "Chưa kết nối được Gemini. Bạn kiểm tra API key ở tab Settings nhé!"
        );
        return;
      }

      cardCountRef.current += 1;
      recentRef.current = [...recentRef.current.slice(-7), data.card.vietnameseSentence];
      setCard(data.card);
    } catch {
      setErrorMsg("Không thể tạo câu phản xạ. Thử lại sau vài giây nhé.");
    } finally {
      setLoadingCard(false);
    }
  }

  async function submitEvaluation(payload: {
    audioBase64?: string;
    mimeType?: string;
    textInput?: string;
  }) {
    if (!card) return;
    setEvaluating(true);
    setErrorMsg("");

    try {
      const currentSettings = await loadSettings();
      setSettings(currentSettings);

      const res = await fetch("/api/reflex", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildGeminiHeaders(currentSettings),
        },
        body: JSON.stringify({
          action: "evaluate",
          vietnameseSentence: card.vietnameseSentence,
          difficulty,
          style: currentSettings.partnerStyle,
          targetVaultPhrase: card.targetVaultPhrase,
          audioBase64: payload.audioBase64,
          mimeType: payload.mimeType,
          textInput: payload.textInput,
          inlineTts: {
            enabled: currentSettings.autoPlayPartner,
            provider: currentSettings.ttsProvider,
            voiceId: currentSettings.voiceId,
            rate: currentSettings.speechRate,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Không chấm được câu phản xạ.");
        return;
      }

      const evalData: ReflexEvaluation = data.evaluation;
      setLiveTranscript("");
      setEvalAnimKey(`${Date.now()}`);
      setEvaluation(evalData);
      setStreak((s) => s + 1);

      // Update Vault loop: auto-save rescues + level up mastered target phrase
      const now = new Date().toISOString();
      let nextVocab = vocab;
      for (const rescue of evalData.rescues ?? []) {
        const primary = rescue.englishOptions[0] || rescue.vietnameseTerm;
        nextVocab = await upsertVocabItem({
          id: makeId(),
          phrase: primary,
          meaningVi: rescue.vietnameseTerm,
          exampleEn: rescue.naturalSentence,
          source: "code-switch",
          mastery: "new",
          practiceCount: 0,
          createdAt: now,
        });
      }

      if (evalData.usedTargetVaultPhrase && card.targetVaultPhrase) {
        const key = card.targetVaultPhrase.trim().toLowerCase();
        const existing = nextVocab.find(
          (v) => v.phrase.trim().toLowerCase() === key
        );
        if (existing) {
          const nextCount = existing.practiceCount + 1;
          nextVocab = await upsertVocabItem({
            ...existing,
            practiceCount: nextCount,
            mastery: nextCount >= 3 ? "mastered" : "practicing",
            lastPracticedAt: now,
          });
        }
      }
      setVocab(nextVocab);

      if (currentSettings.autoPlayPartner) {
        setSpeakingTarget("natural");
        setSpeakingProgress(1);
        const callbacks = {
          onStart: () => {
            if (currentSettings.progressiveCaptions) setSpeakingProgress(0);
          },
          onProgress: (ratio: number) => {
            if (currentSettings.progressiveCaptions) setSpeakingProgress(ratio);
          },
          onEnd: () => {
            setSpeakingProgress(1);
            setSpeakingTarget(null);
          },
        };
        if (data.audioBase64) {
          voicePlayer.playBase64(
            data.audioBase64,
            data.audioMimeType || "audio/mpeg",
            evalData.naturalVersion,
            currentSettings.speechRate,
            callbacks
          );
        } else {
          voicePlayer.speak(evalData.naturalVersion, {
            provider: currentSettings.ttsProvider,
            voiceId: currentSettings.voiceId,
            rate: currentSettings.speechRate,
            apiHeaders: buildGeminiHeaders(currentSettings),
            ...callbacks,
          });
        }
      }
    } catch {
      setErrorMsg("Lỗi kết nối khi chấm câu. Thử gửi lại nhé.");
    } finally {
      setEvaluating(false);
    }
  }

  async function handleToggleMic() {
    voicePlayer.unlock();
    setErrorMsg("");
    const recorder = recorderRef.current;
    if (!recorder || evaluating || !card) return;

    if (!isRecording) {
      voicePlayer.stop();
      setSpeakingTarget(null);
      setSpeakingProgress(1);
      setLiveTranscript("");
      try {
        await recorder.start((level) => setAudioLevel(level));
        setIsRecording(true);
        if (settings.progressiveCaptions) {
          liveSpeechRef.current?.start((txt) => setLiveTranscript(txt));
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Không mở được micro. Hãy cấp quyền Micro nhé."
        );
      }
    } else {
      liveSpeechRef.current?.stop();
      try {
        const result = await recorder.stop();
        setIsRecording(false);
        setAudioLevel(0);
        if (result.durationMs < 400) {
          setLiveTranscript("");
          setErrorMsg("Ghi âm hơi ngắn, bạn nói lại rõ hơn chút nhé!");
          return;
        }
        await submitEvaluation({
          audioBase64: result.base64,
          mimeType: result.mimeType,
        });
      } catch (err) {
        setIsRecording(false);
        setAudioLevel(0);
        setLiveTranscript("");
        setErrorMsg(err instanceof Error ? err.message : "Lỗi dừng ghi âm.");
      }
    }
  }

  async function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    const msg = textDraft.trim();
    if (!msg || evaluating || !card) return;
    voicePlayer.unlock();
    await submitEvaluation({ textInput: msg });
  }

  function speakText(text: string, target: "natural" | "native") {
    voicePlayer.unlock();
    setSpeakingTarget(target);
    setSpeakingProgress(1);
    voicePlayer.speak(text, {
      provider: settings.ttsProvider,
      voiceId: settings.voiceId,
      rate: settings.speechRate,
      apiHeaders: buildGeminiHeaders(settings),
      onStart: () => {
        if (settings.progressiveCaptions) setSpeakingProgress(0);
      },
      onProgress: (ratio) => {
        if (settings.progressiveCaptions) setSpeakingProgress(ratio);
      },
      onEnd: () => {
        setSpeakingProgress(1);
        setSpeakingTarget((cur) => (cur === target ? null : cur));
      },
    });
  }

  async function handleSaveKeyPhrase() {
    if (!evaluation?.keyPhraseToSave) return;
    const { phrase, meaningVi } = evaluation.keyPhraseToSave;
    const nextVocab = await upsertVocabItem({
      id: makeId(),
      phrase,
      meaningVi,
      exampleEn: evaluation.nativeSlangVersion || evaluation.naturalVersion,
      source: "reflex",
      mastery: "new",
      practiceCount: 0,
      createdAt: new Date().toISOString(),
    });
    setVocab(nextVocab);
  }

  if (!loaded) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center text-zinc-400">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
      </div>
    );
  }

  const keyPhraseSaved = Boolean(
    evaluation?.keyPhraseToSave &&
      savedKeys.has(evaluation.keyPhraseToSave.phrase.trim().toLowerCase())
  );

  const scoreTone =
    evaluation && evaluation.naturalnessScore >= 8
      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
      : evaluation && evaluation.naturalnessScore >= 5
        ? "border-amber-500/30 bg-amber-500/15 text-amber-300"
        : "border-rose-500/30 bg-rose-500/15 text-rose-300";

  return (
    <div className="space-y-4">
      {/* Header */}
      <header className="flex items-center justify-between pt-1">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Reflex Drill
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Phản xạ Việt → Anh (60% mới • 40% ôn Vault)
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {streak > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
              <Flame className="h-3.5 w-3.5" />
              {streak}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setTimerEnabled((v) => !v);
              setRemainingMs(TIMER_DURATION_MS);
            }}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
              timerEnabled
                ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                : "border-white/10 bg-[#121216] text-zinc-400"
            }`}
          >
            <Timer className="h-3.5 w-3.5" />
            {timerEnabled ? "5s ON" : "5s"}
          </button>
        </div>
      </header>

      {/* Topic pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {REFLEX_TOPICS.map((t) => {
          const active = topicId === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTopicId(t.id);
                if (card) generateNextCard(t.id, difficulty);
              }}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${
                active
                  ? "border-indigo-500/60 bg-indigo-500/20 text-indigo-200"
                  : "border-white/10 bg-[#121216] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {t.emoji} {t.labelVi}
              {t.id === "vault-focus" ? ` (${unmastered.length})` : ""}
            </button>
          );
        })}
      </div>

      {/* Difficulty selector */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#121216] p-1 border border-white/10">
        {DIFFICULTIES.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDifficulty(d)}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              difficulty === d
                ? "bg-indigo-500 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {d === "B1" ? "B1 Giao tiếp" : d === "B2" ? "B2 Tự nhiên" : "C1 / Slang"}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Initial empty launcher */}
      {!card && !loadingCard && (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-white/10 bg-[#121216] px-6 py-10 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/25">
            <Zap className="h-7 w-7" />
          </div>
          <h2 className="text-base font-semibold text-white">
            Sẵn sàng luyện phản xạ?
          </h2>
          <p className="mt-1.5 max-w-[260px] text-xs leading-relaxed text-zinc-400">
            Mình đưa câu tiếng Việt đời thường, bạn nói bật sang tiếng Anh ngay
            (bí từ cứ chêm tiếng Việt!).
          </p>
          <button
            type="button"
            onClick={() => generateNextCard()}
            className="mt-5 flex items-center gap-2 rounded-2xl bg-indigo-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 active:scale-95"
          >
            <Zap className="h-4 w-4" />
            Lấy câu đầu tiên
          </button>
        </div>
      )}

      {loadingCard && (
        <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-3xl border border-white/10 bg-[#121216] text-xs text-zinc-400">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
          Đang chọn câu phản xạ...
        </div>
      )}

      {/* Active Prompt Card */}
      {card && !loadingCard && (
        <div className="space-y-3">
          <section className="space-y-3 rounded-3xl border border-white/10 bg-[#121216] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-[10px] font-medium text-zinc-300">
                  {card.contextTagVi}
                </span>
                {card.targetVaultPhrase && (
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                    🔁 Ôn từ trong Vault
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => generateNextCard()}
                className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[10px] text-zinc-400 hover:text-white"
              >
                <RefreshCw className="h-3 w-3" />
                Đổi câu
              </button>
            </div>

            <p className="text-lg font-semibold leading-snug text-white">
              &ldquo;{card.vietnameseSentence}&rdquo;
            </p>

            {/* 5s Countdown Bar */}
            {timerEnabled && !evaluation && (
              <div className="space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all duration-75 ${
                      remainingMs > 2000
                        ? "bg-emerald-400"
                        : remainingMs > 0
                          ? "bg-amber-400"
                          : "bg-rose-500"
                    }`}
                    style={{
                      width: `${Math.round((remainingMs / TIMER_DURATION_MS) * 100)}%`,
                    }}
                  />
                </div>
                <p className="text-right font-mono text-[10px] text-zinc-400">
                  {remainingMs > 0
                    ? `${(remainingMs / 1000).toFixed(1)}s`
                    : "Bật câu ngay đi!"}
                </p>
              </div>
            )}

            {/* Revealable keyword hints */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowHints((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  showHints
                    ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                <Lightbulb className="h-3.5 w-3.5" />
                {showHints ? "Ẩn gợi ý" : "Gỡ bí từ khóa"}
              </button>
            </div>

            {showHints && card.hintKeywordsEn.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {card.hintKeywordsEn.map((kw, i) => (
                  <span
                    key={i}
                    className="rounded-full border border-amber-400/25 bg-amber-500/10 px-2.5 py-0.5 text-[11px] text-amber-200"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Answer controls (shown before evaluation) */}
          {!evaluation && (
            <section className="rounded-2xl border border-white/10 bg-[#121216] p-4">
              {inputMode === "text" ? (
                <form onSubmit={handleSendText} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={textDraft}
                    onChange={(e) => setTextDraft(e.target.value)}
                    placeholder="Gõ câu tiếng Anh của bạn..."
                    className="min-w-0 flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-xs text-white outline-none focus:border-indigo-500/60"
                  />
                  <button
                    type="submit"
                    disabled={evaluating || !textDraft.trim()}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500 text-white disabled:opacity-40"
                    aria-label="Chấm câu"
                  >
                    {evaluating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode("voice")}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-zinc-950 text-zinc-300"
                    aria-label="Chuyển sang micro"
                  >
                    <Mic className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <div className="flex flex-col items-center gap-2.5">
                  <div className="relative flex items-center justify-center">
                    {isRecording && (
                      <span className="absolute h-20 w-20 rounded-full bg-rose-500/30 animate-pulse-ring" />
                    )}
                    <button
                      type="button"
                      disabled={evaluating}
                      onClick={handleToggleMic}
                      className={`relative flex h-16 w-16 items-center justify-center rounded-full shadow-lg transition active:scale-95 disabled:opacity-50 ${
                        isRecording
                          ? "bg-rose-500 text-white shadow-rose-500/30"
                          : "bg-indigo-500 text-white hover:bg-indigo-400 shadow-indigo-500/30"
                      }`}
                      aria-label={isRecording ? "Dừng & chấm câu" : "Nói câu dịch"}
                    >
                      {evaluating ? (
                        <Loader2 className="h-7 w-7 animate-spin" />
                      ) : isRecording ? (
                        <Square className="h-6 w-6 fill-current" />
                      ) : (
                        <Mic className="h-7 w-7" />
                      )}
                    </button>
                  </div>

                  {isRecording ? (
                    <div className="flex w-full flex-col items-center gap-2">
                      <div className="h-1.5 w-32 overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-emerald-400 transition-all duration-75"
                          style={{
                            width: `${Math.max(10, Math.round(audioLevel * 100))}%`,
                          }}
                        />
                      </div>
                      {settings.progressiveCaptions && liveTranscript && (
                        <p className="max-w-full rounded-xl border border-indigo-400/25 bg-indigo-500/10 px-3 py-1.5 text-center text-xs text-indigo-100">
                          {liveTranscript}
                          <span
                            aria-hidden="true"
                            className="ml-1 inline-block h-3 w-1 animate-pulse rounded-full bg-indigo-300 align-middle"
                          />
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                      <span>
                        {evaluating
                          ? "Đang chấm phản xạ..."
                          : "Chạm để nói câu tiếng Anh"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInputMode("text")}
                        className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300"
                      >
                        <Keyboard className="h-3.5 w-3.5" />
                        Gõ chữ
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Evaluation Result */}
          {evaluation && (
            <section className="space-y-3 rounded-3xl border border-white/10 bg-[#121216] p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${scoreTone}`}>
                  {evaluation.naturalnessScore}/10 điểm tự nhiên
                </span>
                {evaluation.usedTargetVaultPhrase && (
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    🎉 Bật chuẩn từ Vault!
                  </span>
                )}
              </div>

              <div className="rounded-xl bg-zinc-950/70 p-3">
                <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                  Bạn vừa nói
                </p>
                <p className="mt-0.5 text-sm font-medium text-white">
                  &ldquo;
                  <ProgressiveText
                    key={evalAnimKey}
                    text={evaluation.userTranscript}
                    enabled={settings.progressiveCaptions}
                    animateReveal={true}
                    wordDelayMs={50}
                  />
                  &rdquo;
                </p>
              </div>

              <div className="space-y-1">
                <p className="leading-relaxed text-zinc-200">
                  {evaluation.verdictVi}
                </p>
                {evaluation.wordChoiceFeedbackVi && (
                  <p className="text-amber-200/90">
                    💡 {evaluation.wordChoiceFeedbackVi}
                  </p>
                )}
              </div>

              {evaluation.rescues.length > 0 && (
                <div className="space-y-1 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                    🆘 Đã gỡ bí & lưu vào Vault
                  </p>
                  {evaluation.rescues.map((r, i) => (
                    <p key={i} className="text-zinc-200">
                      <span className="font-semibold text-white">
                        &ldquo;{r.vietnameseTerm}&rdquo;
                      </span>{" "}
                      → {r.englishOptions.join(" / ")}
                    </p>
                  ))}
                </div>
              )}

              {/* 2 Native versions */}
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2 rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                      Natural (Đời thường)
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-white">
                      &ldquo;
                      <ProgressiveText
                        text={evaluation.naturalVersion}
                        enabled={
                          settings.progressiveCaptions &&
                          speakingTarget === "natural" &&
                          speakingProgress < 1
                        }
                        progress={speakingProgress}
                      />
                      &rdquo;
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => speakText(evaluation.naturalVersion, "natural")}
                    className="shrink-0 rounded-lg bg-white/10 p-1.5 text-indigo-200 hover:bg-white/20"
                    aria-label="Nghe câu Natural"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-start justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                      Native / Slang (Chất bản xứ)
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-white">
                      &ldquo;
                      <ProgressiveText
                        text={evaluation.nativeSlangVersion}
                        enabled={
                          settings.progressiveCaptions &&
                          speakingTarget === "native" &&
                          speakingProgress < 1
                        }
                        progress={speakingProgress}
                      />
                      &rdquo;
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => speakText(evaluation.nativeSlangVersion, "native")}
                    className="shrink-0 rounded-lg bg-white/10 p-1.5 text-amber-200 hover:bg-white/20"
                    aria-label="Nghe câu Native"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                {evaluation.keyPhraseToSave && (
                  <button
                    type="button"
                    onClick={handleSaveKeyPhrase}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-medium transition ${
                      keyPhraseSaved
                        ? "border-amber-400/40 bg-amber-400/20 text-amber-200"
                        : "border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10"
                    }`}
                  >
                    <Star
                      className={`h-3.5 w-3.5 ${keyPhraseSaved ? "fill-current" : ""}`}
                    />
                    {keyPhraseSaved ? "Đã lưu" : "Lưu cụm hay"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => generateNextCard()}
                  className="flex flex-[1.4] items-center justify-center gap-1.5 rounded-xl bg-indigo-500 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400 active:scale-95"
                >
                  Câu tiếp theo
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
