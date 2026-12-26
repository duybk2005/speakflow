"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  History,
  Keyboard,
  Lightbulb,
  Loader2,
  Mic,
  Send,
  Settings2,
  Sparkles,
  Square,
  Star,
  Trash2,
  Volume2,
  Wrench,
} from "lucide-react";
import { voicePlayer } from "@/lib/audio-player";
import { VoiceRecorder } from "@/lib/audio-recorder";
import { LiveSpeechPreview } from "@/lib/live-speech";
import {
  buildGeminiHeaders,
  loadSessions,
  loadSettings,
  loadVocab,
  saveSessions,
  saveSettings,
  upsertVocabItem,
} from "@/lib/storage";
import {
  AppSettings,
  ChatSession,
  ChatTurn,
  DeepCoachingReport,
  DEFAULT_SETTINGS,
  NATIVE_DROP_OPTIONS,
  NativeDropItem,
  PARTNER_STYLES,
  SCENARIO_PRESETS,
  VOCAB_LEVEL_OPTIONS,
  VocabItem,
  VocabLevel,
  WordChoiceUpgrade,
} from "@/lib/types";
import { DeepCoachingModal } from "@/components/DeepCoachingModal";
import { ProgressiveText } from "@/components/ProgressiveText";
import { VoiceTestBench } from "@/components/VoiceTestBench";

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function PartnerChat() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [vocab, setVocab] = useState<VocabItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [customScenario, setCustomScenario] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showCoachingModal, setShowCoachingModal] = useState(false);

  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [inputMode, setInputMode] = useState<"voice" | "text">("voice");
  const [textDraft, setTextDraft] = useState("");
  const [showHints, setShowHints] = useState(false);
  const [expandedUpgrades, setExpandedUpgrades] = useState<Record<string, boolean>>({});
  const [proLoadingTurnId, setProLoadingTurnId] = useState<string | null>(null);
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);
  const [speakingProgress, setSpeakingProgress] = useState(1);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [animateUserTurnId, setAnimateUserTurnId] = useState<string | null>(null);

  const recorderRef = useRef<VoiceRecorder | null>(null);
  const liveSpeechRef = useRef<LiveSpeechPreview | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? null;

  const savedPhraseKeys = new Set(
    vocab.map((v) => v.phrase.trim().toLowerCase())
  );

  useEffect(() => {
    let active = true;
    Promise.all([loadSettings(), loadSessions(), loadVocab()]).then(
      ([s, sess, v]) => {
        if (!active) return;
        setSettings(s);
        setSessions(sess);
        setVocab(v);
        setLoaded(true);
      }
    );
    recorderRef.current = new VoiceRecorder();
    liveSpeechRef.current = new LiveSpeechPreview();
    return () => {
      active = false;
      liveSpeechRef.current?.stop();
      recorderRef.current?.cancel();
      voicePlayer.stop();
    };
  }, []);

  useEffect(() => {
    if (activeSession) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeSession?.turns.length, sending, isRecording, activeSession]);

  function getFocusWords(): string[] {
    return vocab
      .filter((v) => v.mastery !== "mastered")
      .slice(0, 6)
      .map((v) => v.phrase);
  }

  async function persistSessions(next: ChatSession[]) {
    setSessions(next);
    await saveSessions(next);
  }

  async function speakReply(
    text: string,
    turnId: string,
    overrideSettings?: AppSettings,
    inlineAudio?: { audioBase64?: string | null; audioMimeType?: string | null }
  ) {
    const s = overrideSettings ?? settings;
    setSpeakingTurnId(turnId);
    // Do NOT freeze text at word 1 while waiting for audio network fetch;
    // start progressive reveal strictly inside onStart when audio actually plays.
    setSpeakingProgress(1);

    const callbacks = {
      onStart: () => {
        if (s.progressiveCaptions) setSpeakingProgress(0);
      },
      onProgress: (ratio: number) => {
        if (s.progressiveCaptions) setSpeakingProgress(ratio);
      },
      onEnd: () => {
        setSpeakingProgress(1);
        setSpeakingTurnId((cur) => (cur === turnId ? null : cur));
      },
    };

    if (inlineAudio?.audioBase64) {
      await voicePlayer.playBase64(
        inlineAudio.audioBase64,
        inlineAudio.audioMimeType || "audio/mpeg",
        text,
        s.speechRate,
        callbacks
      );
    } else {
      await voicePlayer.speak(text, {
        provider: s.ttsProvider,
        voiceId: s.voiceId,
        rate: s.speechRate,
        apiHeaders: buildGeminiHeaders(s),
        ...callbacks,
      });
    }
    setSpeakingProgress(1);
    setSpeakingTurnId((cur) => (cur === turnId ? null : cur));
  }

  async function handleSelectVocabLevel(level: VocabLevel) {
    const next = { ...settings, vocabLevel: level };
    setSettings(next);
    await saveSettings(next);
  }

  async function handleStartScenario(scenarioText: string) {
    const trimmed = scenarioText.trim();
    if (!trimmed) return;
    // CRITICAL iOS Safari audio unlock inside tap handler
    voicePlayer.unlock();
    setStarting(true);
    setErrorMsg("");
    setShowHints(false);

    try {
      const currentSettings = await loadSettings();
      setSettings(currentSettings);

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildGeminiHeaders(currentSettings),
        },
        body: JSON.stringify({
          action: "start",
          scenario: trimmed,
          style: currentSettings.partnerStyle,
          vocabLevel: currentSettings.vocabLevel,
          userProfile: currentSettings.userProfile,
          vaultFocusWords: getFocusWords(),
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
        setErrorMsg(
          data.error ||
            "Chưa kết nối được Gemini. Bạn kiểm tra API key trong tab Settings nhé!"
        );
        return;
      }

      const now = new Date().toISOString();
      const firstTurn: ChatTurn = {
        id: makeId(),
        role: "assistant",
        text: data.partnerReply,
        createdAt: now,
        replyHints: data.replyHints,
      };
      const newSession: ChatSession = {
        id: makeId(),
        scenario: trimmed,
        style: currentSettings.partnerStyle,
        turns: [firstTurn],
        createdAt: now,
        updatedAt: now,
      };

      await persistSessions([newSession, ...sessions]);
      setActiveSessionId(newSession.id);
      setCustomScenario("");
      setShowHistory(false);
      setShowDiagnostics(false);

      if (currentSettings.autoPlayPartner) {
        speakReply(firstTurn.text, firstTurn.id, currentSettings, {
          audioBase64: data.audioBase64,
          audioMimeType: data.audioMimeType,
        });
      }
    } catch {
      setErrorMsg("Không thể kết nối máy chủ. Thử lại sau vài giây nhé.");
    } finally {
      setStarting(false);
    }
  }

  async function sendTurnPayload(payload: {
    audioBase64?: string;
    mimeType?: string;
    textInput?: string;
    audioDurationMs?: number;
  }) {
    if (!activeSession) return;
    setSending(true);
    setErrorMsg("");
    setShowHints(false);

    const userTurnsSoFar = activeSession.turns.filter(
      (t) => t.role === "user"
    ).length;
    const lastAssistantTurn = [...activeSession.turns]
      .reverse()
      .find((t) => t.role === "assistant");
    const activeChallengePhrase = lastAssistantTurn?.nativeDrop?.phrase;

    try {
      const currentSettings = await loadSettings();
      setSettings(currentSettings);

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildGeminiHeaders(currentSettings),
        },
        body: JSON.stringify({
          action: "turn",
          scenario: activeSession.scenario,
          style: activeSession.style,
          vocabLevel: currentSettings.vocabLevel,
          userProfile: currentSettings.userProfile,
          nativeDropFrequency: currentSettings.nativeDropFrequency,
          userTurnNumber: userTurnsSoFar + 1,
          history: activeSession.turns.slice(-6).map((t) => ({
            role: t.role,
            text: t.text,
          })),
          audioBase64: payload.audioBase64,
          mimeType: payload.mimeType,
          textInput: payload.textInput,
          activeChallengePhrase,
          vaultFocusWords: getFocusWords(),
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
        setErrorMsg(data.error || "Không xử lý được lượt nói này.");
        return;
      }

      const now = new Date().toISOString();
      const userTurn: ChatTurn = {
        id: makeId(),
        role: "user",
        text: data.userTranscript || payload.textInput || "(audio)",
        createdAt: now,
        rescues: data.rescues ?? [],
        upgrades: data.upgrades ?? [],
        challengeCompleted: Boolean(data.challengeCompleted),
        audioDurationMs: payload.audioDurationMs,
      };
      const assistantTurn: ChatTurn = {
        id: makeId(),
        role: "assistant",
        text: data.partnerReply,
        createdAt: now,
        nativeDrop: data.nativeDrop ?? undefined,
        replyHints: data.replyHints ?? [],
      };

      const updatedSession: ChatSession = {
        ...activeSession,
        turns: [...activeSession.turns, userTurn, assistantTurn],
        updatedAt: now,
      };

      const nextSessions = sessions.map((s) =>
        s.id === updatedSession.id ? updatedSession : s
      );
      await persistSessions(nextSessions);
      setLiveTranscript("");
      if (currentSettings.progressiveCaptions) {
        setAnimateUserTurnId(userTurn.id);
      }

      // Auto-save Vietnamese code-switching rescues into Vocab Vault
      let nextVocab = vocab;
      for (const rescue of userTurn.rescues ?? []) {
        const primaryPhrase = rescue.englishOptions[0] || rescue.vietnameseTerm;
        nextVocab = await upsertVocabItem({
          id: makeId(),
          phrase: primaryPhrase,
          meaningVi: rescue.vietnameseTerm,
          exampleEn: rescue.naturalSentence,
          nuance:
            rescue.englishOptions.length > 1
              ? `Gợi ý khác: ${rescue.englishOptions.slice(1).join(", ")}`
              : undefined,
          source: "code-switch",
          mastery: "new",
          practiceCount: 0,
          createdAt: now,
        });
      }

      // Bump mastery when user nails the active Native Drop mini-challenge
      if (userTurn.challengeCompleted && activeChallengePhrase) {
        const existing = nextVocab.find(
          (v) =>
            v.phrase.trim().toLowerCase() ===
            activeChallengePhrase.trim().toLowerCase()
        );
        if (existing) {
          nextVocab = await upsertVocabItem({
            ...existing,
            mastery:
              existing.practiceCount + 1 >= 3 ? "mastered" : "practicing",
            practiceCount: existing.practiceCount + 1,
            lastPracticedAt: now,
          });
        } else if (lastAssistantTurn?.nativeDrop) {
          nextVocab = await upsertVocabItem({
            id: makeId(),
            phrase: lastAssistantTurn.nativeDrop.phrase,
            meaningVi: lastAssistantTurn.nativeDrop.meaningVi,
            exampleEn: lastAssistantTurn.nativeDrop.exampleEn,
            source: "native-drop",
            mastery: "practicing",
            practiceCount: 1,
            createdAt: now,
            lastPracticedAt: now,
          });
        }
      }
      setVocab(nextVocab);

      if (currentSettings.autoPlayPartner) {
        speakReply(assistantTurn.text, assistantTurn.id, currentSettings, {
          audioBase64: data.audioBase64,
          audioMimeType: data.audioMimeType,
        });
      }
    } catch {
      setErrorMsg("Có lỗi kết nối. Bạn thử nói hoặc gửi lại nhé.");
    } finally {
      setSending(false);
    }
  }

  async function handleToggleMic() {
    voicePlayer.unlock();
    setErrorMsg("");
    const recorder = recorderRef.current;
    if (!recorder || sending) return;

    if (!isRecording) {
      voicePlayer.stop();
      setSpeakingTurnId(null);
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
            : "Không mở được micro. Hãy cấp quyền Micro cho trình duyệt nhé."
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
          setErrorMsg("Ghi âm ngắn quá, bạn thử bấm nói dài hơn chút nhé!");
          return;
        }
        await sendTurnPayload({
          audioBase64: result.base64,
          mimeType: result.mimeType,
          audioDurationMs: result.durationMs,
        });
      } catch (err) {
        setIsRecording(false);
        setAudioLevel(0);
        setLiveTranscript("");
        setErrorMsg(
          err instanceof Error ? err.message : "Lỗi dừng ghi âm."
        );
      }
    }
  }

  async function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    const msg = textDraft.trim();
    if (!msg || sending) return;
    voicePlayer.unlock();
    setTextDraft("");
    await sendTurnPayload({ textInput: msg });
  }

  async function handleSaveNativeDrop(drop: NativeDropItem) {
    const nextVocab = await upsertVocabItem({
      id: makeId(),
      phrase: drop.phrase,
      meaningVi: drop.meaningVi,
      exampleEn: drop.exampleEn,
      nuance: drop.register,
      source: "native-drop",
      mastery: "new",
      practiceCount: 0,
      createdAt: new Date().toISOString(),
    });
    setVocab(nextVocab);
  }

  async function handleSaveUpgrade(up: WordChoiceUpgrade) {
    const nextVocab = await upsertVocabItem({
      id: makeId(),
      phrase: up.betterPhrase,
      meaningVi: up.reasonVi,
      exampleEn: up.fullNativeSentence,
      nuance: `Thay cho: "${up.originalSnippet}"`,
      source: "upgrade",
      mastery: "new",
      practiceCount: 0,
      createdAt: new Date().toISOString(),
    });
    setVocab(nextVocab);
  }

  async function handleAskPro(turn: ChatTurn, targetSentence: string) {
    if (!activeSession) return;
    voicePlayer.unlock();
    setProLoadingTurnId(turn.id);
    setErrorMsg("");

    try {
      const currentSettings = await loadSettings();
      setSettings(currentSettings);
      const res = await fetch("/api/pro", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildGeminiHeaders(currentSettings),
        },
        body: JSON.stringify({
          mode: "ask-pro",
          targetSentence,
          contextSummary: `Scenario: ${activeSession.scenario}`,
          style: activeSession.style,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(
          data.error ||
            "Gemini Pro API chưa sẵn sàng — bạn có thể dùng nút Tổng kết Pro → Copy Prompt (0đ)!"
        );
        return;
      }

      const updatedSession: ChatSession = {
        ...activeSession,
        turns: activeSession.turns.map((t) =>
          t.id === turn.id ? { ...t, proAnalysis: data.analysis } : t
        ),
        updatedAt: new Date().toISOString(),
      };
      await persistSessions(
        sessions.map((s) => (s.id === updatedSession.id ? updatedSession : s))
      );
    } catch {
      setErrorMsg("Không gọi được Gemini Pro API lúc này.");
    } finally {
      setProLoadingTurnId(null);
    }
  }

  async function handleReportSaved(report: DeepCoachingReport) {
    if (!activeSession) return;
    const updatedSession: ChatSession = {
      ...activeSession,
      deepCoaching: report,
      updatedAt: new Date().toISOString(),
    };
    await persistSessions(
      sessions.map((s) => (s.id === updatedSession.id ? updatedSession : s))
    );
  }

  async function handleDeleteSession(id: string) {
    const next = sessions.filter((s) => s.id !== id);
    await persistSessions(next);
    if (activeSessionId === id) setActiveSessionId(null);
  }

  if (!loaded) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center text-zinc-400">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
      </div>
    );
  }

  const styleMeta =
    PARTNER_STYLES.find((p) => p.value === settings.partnerStyle) ??
    PARTNER_STYLES[0];
  const dropMeta =
    NATIVE_DROP_OPTIONS.find((n) => n.value === settings.nativeDropFrequency) ??
    NATIVE_DROP_OPTIONS[1];

  // =========================================================================
  // VIEW 1: SCENARIO LAUNCHER
  // =========================================================================
  if (!activeSession) {
    return (
      <div className="space-y-4">
        <header className="flex items-center justify-between pt-1">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              SpeakFlow
            </h1>
            <p className="mt-0.5 text-xs text-zinc-400">
              Chọn ngữ cảnh & trò chuyện cùng AI Partner
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {sessions.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowHistory((v) => !v);
                  setShowDiagnostics(false);
                }}
                className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                  showHistory
                    ? "border-indigo-500/50 bg-indigo-500/20 text-indigo-300"
                    : "border-white/10 bg-[#121216] text-zinc-300 hover:text-white"
                }`}
                aria-label="Lịch sử trò chuyện"
              >
                <History className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setShowDiagnostics((v) => !v);
                setShowHistory(false);
              }}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                showDiagnostics
                  ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                  : "border-white/10 bg-[#121216] text-zinc-300 hover:text-white"
              }`}
              aria-label="Kiểm tra Mic & Loa"
            >
              <Wrench className="h-4 w-4" />
            </button>
            <Link
              href="/settings"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#121216] text-zinc-300 hover:text-white"
              aria-label="Cài đặt"
            >
              <Settings2 className="h-4 w-4" />
            </Link>
          </div>
        </header>

        {/* Quick current config pill */}
        <Link
          href="/settings"
          className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#121216] px-3.5 py-2.5 text-xs transition hover:border-indigo-500/40"
        >
          <span className="text-zinc-300">
            Gu: <strong className="text-white">{styleMeta.label}</strong> •
            Native Drop:{" "}
            <strong className="text-amber-300">{dropMeta.label}</strong>
          </span>
          <span className="text-[11px] font-medium text-indigo-400">
            Chỉnh →
          </span>
        </Link>

        {/* 1-tap Vocab Level pills */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-[#121216] p-1">
          {VOCAB_LEVEL_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleSelectVocabLevel(opt.value)}
              className={`rounded-lg py-1.5 text-[11px] font-medium transition ${
                settings.vocabLevel === opt.value
                  ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {opt.shortLabel}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {showDiagnostics ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Kiểm tra Mic, Loa & API Key
              </h2>
              <button
                type="button"
                onClick={() => setShowDiagnostics(false)}
                className="text-xs text-indigo-400"
              >
                Ẩn
              </button>
            </div>
            <VoiceTestBench />
          </div>
        ) : showHistory ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Các buổi nói trước ({sessions.length})
              </h2>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                className="text-xs text-indigo-400"
              >
                Chọn bối cảnh mới
              </button>
            </div>
            {sessions.map((sess) => (
              <div
                key={sess.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#121216] p-3.5"
              >
                <button
                  type="button"
                  onClick={() => setActiveSessionId(sess.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-sm font-medium text-white">
                    {sess.scenario}
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    {sess.turns.length} lượt •{" "}
                    {new Date(sess.updatedAt).toLocaleDateString("vi-VN")}
                    {sess.deepCoaching ? " • Đã tổng kết Pro" : ""}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSession(sess.id)}
                  className="rounded-lg p-2 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-400"
                  aria-label="Xóa buổi nói"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* Scenario cards */}
            <div className="grid grid-cols-2 gap-2.5">
              {SCENARIO_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={starting}
                  onClick={() => handleStartScenario(preset.titleVi + ": " + preset.promptContext)}
                  className="flex flex-col items-start rounded-2xl border border-white/10 bg-[#121216] p-3.5 text-left transition hover:border-indigo-500/50 hover:bg-[#17171f] active:scale-[0.98] disabled:opacity-50"
                >
                  <span className="text-2xl">{preset.emoji}</span>
                  <span className="mt-2 text-xs font-semibold text-white">
                    {preset.titleVi}
                  </span>
                  <span className="mt-0.5 text-[11px] text-zinc-400">
                    {preset.subtitleVi}
                  </span>
                </button>
              ))}
            </div>

            {/* Custom scenario input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleStartScenario(customScenario);
              }}
              className="space-y-2.5 rounded-2xl border border-white/10 bg-[#121216] p-3.5"
            >
              <label className="block text-[11px] font-medium text-zinc-300">
                Hoặc tự nhập bối cảnh bạn muốn luyện
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customScenario}
                  onChange={(e) => setCustomScenario(e.target.value)}
                  placeholder="Vd: Kể về chuyến đi Đà Lạt bị mưa..."
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-xs text-white outline-none focus:border-indigo-500/60"
                />
                <button
                  type="submit"
                  disabled={starting || !customScenario.trim()}
                  className="flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-500 px-4 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-40"
                >
                  {starting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "Bắt đầu"
                  )}
                </button>
              </div>
            </form>

            {starting && (
              <div className="flex items-center justify-center gap-2 py-2 text-xs text-indigo-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                Partner đang mở câu chuyện...
              </div>
            )}

            <p className="px-1 text-center text-[11px] leading-relaxed text-zinc-500">
              💡 Mẹo: Khi đang nói mà bí từ tiếng Anh, bạn cứ{" "}
              <span className="text-zinc-300">chêm thẳng từ tiếng Việt</span>{" "}
              vào giữa câu — Partner vẫn hiểu mượt và gỡ từ ngay bên dưới!
            </p>
          </>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: ACTIVE PARTNER CHAT
  // =========================================================================
  const latestAssistantTurn = [...activeSession.turns]
    .reverse()
    .find((t) => t.role === "assistant");
  const currentHints = latestAssistantTurn?.replyHints ?? [];
  const userTurnCount = activeSession.turns.filter(
    (t) => t.role === "user"
  ).length;
  const scenarioShort = activeSession.scenario.split(":")[0];

  return (
    <div className="flex flex-col pb-32">
      {/* Compact sticky top header */}
      <header className="sticky top-0 z-30 -mx-4 mb-3 flex items-center justify-between gap-2 border-b border-white/10 bg-[#09090b]/90 px-4 py-2.5 backdrop-blur-xl">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              voicePlayer.stop();
              liveSpeechRef.current?.stop();
              recorderRef.current?.cancel();
              setIsRecording(false);
              setLiveTranscript("");
              setActiveSessionId(null);
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/5 text-zinc-300 hover:bg-white/10"
            aria-label="Quay lại chọn bối cảnh"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">
              {scenarioShort}
            </p>
            <p className="text-[10px] text-zinc-400">
              {userTurnCount} lượt nói • {styleMeta.label}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={userTurnCount < 1}
          onClick={() => setShowCoachingModal(true)}
          className="flex shrink-0 items-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-40"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Tổng kết Pro
        </button>
      </header>

      {/* Messages feed */}
      <div className="space-y-4">
        {activeSession.turns.map((turn) => {
          const isUser = turn.role === "user";
          const upgradesOpen = Boolean(expandedUpgrades[turn.id]);

          if (!isUser) {
            const dropSaved =
              turn.nativeDrop &&
              savedPhraseKeys.has(turn.nativeDrop.phrase.trim().toLowerCase());
            const isStreamingAi =
              settings.progressiveCaptions &&
              speakingTurnId === turn.id &&
              speakingProgress < 1;
            return (
              <div key={turn.id} className="space-y-2 pr-6">
                <div className="rounded-2xl rounded-tl-md border border-white/10 bg-[#14141a] p-3.5 text-sm leading-relaxed text-zinc-100">
                  <p>
                    {isStreamingAi ? (
                      <ProgressiveText
                        text={turn.text}
                        enabled={true}
                        progress={speakingProgress}
                      />
                    ) : (
                      turn.text
                    )}
                  </p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        voicePlayer.unlock();
                        speakReply(turn.text, turn.id);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/10"
                    >
                      <Volume2
                        className={`h-3.5 w-3.5 ${
                          speakingTurnId === turn.id
                            ? "text-indigo-400 animate-pulse"
                            : ""
                        }`}
                      />
                      Nghe
                    </button>
                    {isStreamingAi && (
                      <button
                        type="button"
                        onClick={() => setSpeakingProgress(1)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[10px] text-zinc-400 hover:text-white"
                      >
                        Hiện hết
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={proLoadingTurnId === turn.id}
                      onClick={() => handleAskPro(turn, turn.text)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                    >
                      {proLoadingTurnId === turn.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                      Ask Pro
                    </button>
                  </div>
                </div>

                {/* Native Drop Card */}
                {turn.nativeDrop && (
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                            ✨ Native Drop
                          </span>
                          <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-medium text-amber-200">
                            {turn.nativeDrop.register}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-bold text-white">
                          {turn.nativeDrop.phrase}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            voicePlayer.unlock();
                            speakReply(
                              `${turn.nativeDrop!.phrase}. ${turn.nativeDrop!.exampleEn}`,
                              `${turn.id}-drop`
                            );
                          }}
                          className="rounded-lg bg-white/10 p-1.5 text-amber-200 hover:bg-white/20"
                          aria-label="Nghe cụm Native Drop"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveNativeDrop(turn.nativeDrop!)}
                          className={`rounded-lg p-1.5 transition ${
                            dropSaved
                              ? "bg-amber-400 text-zinc-950"
                              : "bg-white/10 text-amber-200 hover:bg-white/20"
                          }`}
                          aria-label="Lưu vào Vault"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${dropSaved ? "fill-current" : ""}`}
                          />
                        </button>
                      </div>
                    </div>
                    <p className="mt-1 text-zinc-200">
                      {turn.nativeDrop.meaningVi}
                    </p>
                    <p className="mt-1 italic text-zinc-300">
                      &ldquo;{turn.nativeDrop.exampleEn}&rdquo;
                    </p>
                  </div>
                )}

                {turn.proAnalysis && <ProNuanceCard analysis={turn.proAnalysis} onSpeak={(txt) => {
                  voicePlayer.unlock();
                  speakReply(txt, `${turn.id}-pro`);
                }} />}
              </div>
            );
          }

          // USER TURN
          const shouldAnimateUser =
            settings.progressiveCaptions && animateUserTurnId === turn.id;
          return (
            <div key={turn.id} className="space-y-2 pl-6">
              <div className="ml-auto rounded-2xl rounded-tr-md bg-indigo-600/90 p-3.5 text-sm leading-relaxed text-white">
                <p>
                  {shouldAnimateUser ? (
                    <ProgressiveText
                      key={turn.id}
                      text={turn.text}
                      enabled={true}
                      animateReveal={true}
                      wordDelayMs={55}
                    />
                  ) : (
                    turn.text
                  )}
                </p>
                {turn.challengeCompleted && (
                  <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-100">
                    🎉 Bạn vừa dùng chuẩn Native Drop!
                  </p>
                )}
              </div>

              {/* Code-Switch Rescue Card (always expanded when triggered) */}
              {turn.rescues && turn.rescues.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                      🆘 Gỡ bí từ tiếng Việt
                    </span>
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[9px] text-emerald-200">
                      Đã lưu vào Vault
                    </span>
                  </div>
                  {turn.rescues.map((rescue, idx) => (
                    <div key={idx} className="space-y-1">
                      <p className="text-zinc-300">
                        <span className="font-medium text-white">
                          &ldquo;{rescue.vietnameseTerm}&rdquo;
                        </span>{" "}
                        →{" "}
                        <span className="font-semibold text-emerald-200">
                          {rescue.englishOptions.join(" / ")}
                        </span>
                      </p>
                      <div className="flex items-start justify-between gap-2">
                        <p className="italic text-zinc-200">
                          &ldquo;{rescue.naturalSentence}&rdquo;
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            voicePlayer.unlock();
                            speakReply(rescue.naturalSentence, `${turn.id}-r-${idx}`);
                          }}
                          className="shrink-0 rounded-lg bg-white/10 p-1 text-emerald-200"
                          aria-label="Nghe câu mẫu"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Collapsible Word Choice Upgrade Card */}
              {turn.upgrades && turn.upgrades.length > 0 && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedUpgrades((prev) => ({
                        ...prev,
                        [turn.id]: !prev[turn.id],
                      }))
                    }
                    className="ml-auto flex items-center gap-1.5 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-3 py-1 text-[11px] font-medium text-indigo-300 transition hover:bg-indigo-500/20"
                  >
                    <Sparkles className="h-3 w-3" />
                    Cách nói tự nhiên hơn ({turn.upgrades.length})
                    {upgradesOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {upgradesOpen && (
                    <div className="space-y-2 rounded-2xl border border-indigo-500/25 bg-[#13131b] p-3 text-xs">
                      {turn.upgrades.map((up, idx) => {
                        const saved = savedPhraseKeys.has(
                          up.betterPhrase.trim().toLowerCase()
                        );
                        return (
                          <div
                            key={idx}
                            className={`space-y-1 ${
                              idx > 0 ? "border-t border-white/10 pt-2" : ""
                            }`}
                          >
                            <p className="text-[11px] text-zinc-400">
                              <span className="line-through">
                                {up.originalSnippet}
                              </span>{" "}
                              →{" "}
                              <span className="font-semibold text-indigo-300">
                                {up.betterPhrase}
                              </span>
                            </p>
                            <p className="text-white">
                              &ldquo;{up.fullNativeSentence}&rdquo;
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              {up.reasonVi}
                            </p>
                            <div className="flex items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  voicePlayer.unlock();
                                  speakReply(
                                    up.fullNativeSentence,
                                    `${turn.id}-u-${idx}`
                                  );
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[10px] text-zinc-300"
                              >
                                <Volume2 className="h-3 w-3" />
                                Nghe
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveUpgrade(up)}
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] ${
                                  saved
                                    ? "bg-amber-400/20 text-amber-300"
                                    : "bg-white/5 text-zinc-300"
                                }`}
                              >
                                <Star
                                  className={`h-3 w-3 ${saved ? "fill-current" : ""}`}
                                />
                                {saved ? "Đã lưu" : "Lưu"}
                              </button>
                              <button
                                type="button"
                                disabled={proLoadingTurnId === turn.id}
                                onClick={() =>
                                  handleAskPro(turn, up.fullNativeSentence)
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-300"
                              >
                                <Sparkles className="h-3 w-3" />
                                Ask Pro
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {turn.proAnalysis && <ProNuanceCard analysis={turn.proAnalysis} onSpeak={(txt) => {
                voicePlayer.unlock();
                speakReply(txt, `${turn.id}-pro`);
              }} />}
            </div>
          );
        })}

        {(isRecording || (sending && liveTranscript)) &&
          settings.progressiveCaptions && (
            <div className="space-y-1 pl-6">
              <div className="ml-auto w-fit max-w-full rounded-2xl rounded-tr-md border border-indigo-400/35 bg-indigo-500/20 px-3.5 py-2.5 text-sm leading-relaxed text-indigo-100">
                {liveTranscript ? (
                  <span>
                    {liveTranscript}
                    {isRecording && (
                      <span
                        aria-hidden="true"
                        className="ml-1 inline-block h-3.5 w-1 animate-pulse rounded-full bg-indigo-300 align-middle"
                      />
                    )}
                  </span>
                ) : (
                  <span className="italic text-indigo-200/80">
                    Đang lắng nghe bạn nói...
                  </span>
                )}
              </div>
            </div>
          )}

        {sending && (
          <div className="flex items-center gap-2 rounded-2xl rounded-tl-md border border-white/10 bg-[#14141a] px-3.5 py-3 text-xs text-zinc-400 w-fit">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
            Partner đang nghe & nghĩ câu đáp...
          </div>
        )}

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Bottom Input Dock floating cleanly above BottomNav */}
      <div className="fixed bottom-[calc(4.1rem+env(safe-area-inset-bottom,0px))] left-0 right-0 z-30 border-t border-white/10 bg-[#09090b]/95 px-4 py-2.5 backdrop-blur-xl">
        <div className="mx-auto max-w-md space-y-2">
          {/* Expandable Idea Hints */}
          {showHints && currentHints.length > 0 && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-2.5">
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                💡 Gợi ý hướng trả lời
              </p>
              <div className="flex flex-wrap gap-1.5">
                {currentHints.map((hint, idx) => (
                  <span
                    key={idx}
                    className="rounded-full border border-amber-400/25 bg-zinc-950/70 px-2.5 py-1 text-[11px] text-amber-100"
                  >
                    {hint}
                  </span>
                ))}
              </div>
            </div>
          )}

          {inputMode === "text" ? (
            <form onSubmit={handleSendText} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowHints((v) => !v)}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                  showHints
                    ? "border-amber-500/60 bg-amber-500/20 text-amber-300"
                    : "border-white/10 bg-[#121216] text-zinc-400"
                }`}
                aria-label="Gợi ý ý tưởng"
              >
                <Lightbulb className="h-4 w-4" />
              </button>
              <input
                type="text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                placeholder="Gõ tiếng Anh (chêm tiếng Việt nếu bí)..."
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#121216] px-3 py-2.5 text-xs text-white outline-none focus:border-indigo-500/60"
              />
              <button
                type="submit"
                disabled={sending || !textDraft.trim()}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500 text-white disabled:opacity-40"
                aria-label="Gửi tin nhắn"
              >
                <Send className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setInputMode("voice")}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#121216] text-zinc-300"
                aria-label="Chuyển sang nói bằng mic"
              >
                <Mic className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setShowHints((v) => !v)}
                disabled={currentHints.length === 0}
                className={`flex h-11 w-11 items-center justify-center rounded-2xl border transition disabled:opacity-40 ${
                  showHints
                    ? "border-amber-500/60 bg-amber-500/20 text-amber-300"
                    : "border-white/10 bg-[#121216] text-zinc-300"
                }`}
                aria-label="Gợi ý gỡ bí"
              >
                <Lightbulb className="h-5 w-5" />
              </button>

              <div className="flex flex-1 flex-col items-center gap-1">
                <div className="relative flex items-center justify-center">
                  {isRecording && (
                    <span className="absolute h-16 w-16 rounded-full bg-rose-500/30 animate-pulse-ring" />
                  )}
                  <button
                    type="button"
                    disabled={sending}
                    onClick={handleToggleMic}
                    className={`relative flex h-14 w-14 items-center justify-center rounded-full shadow-lg transition active:scale-95 disabled:opacity-50 ${
                      isRecording
                        ? "bg-rose-500 text-white shadow-rose-500/30"
                        : "bg-indigo-500 text-white hover:bg-indigo-400 shadow-indigo-500/30"
                    }`}
                    aria-label={isRecording ? "Dừng và gửi" : "Chạm để nói"}
                  >
                    {sending ? (
                      <Loader2 className="h-6 w-6 animate-spin" />
                    ) : isRecording ? (
                      <Square className="h-5 w-5 fill-current" />
                    ) : (
                      <Mic className="h-6 w-6" />
                    )}
                  </button>
                </div>
                {isRecording ? (
                  <div className="h-1 w-24 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-all duration-75"
                      style={{ width: `${Math.max(10, Math.round(audioLevel * 100))}%` }}
                    />
                  </div>
                ) : (
                  <span className="text-[10px] text-zinc-400">
                    {sending ? "Đang gửi..." : "Chạm để nói (chêm Việt thoải mái)"}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setInputMode("text")}
                className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-[#121216] text-zinc-300"
                aria-label="Chuyển sang gõ chữ"
              >
                <Keyboard className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {showCoachingModal && (
        <DeepCoachingModal
          session={activeSession}
          settings={settings}
          onClose={() => setShowCoachingModal(false)}
          onReportSaved={handleReportSaved}
        />
      )}
    </div>
  );
}

function ProNuanceCard({
  analysis,
  onSpeak,
}: {
  analysis: NonNullable<ChatTurn["proAnalysis"]>;
  onSpeak: (text: string) => void;
}) {
  return (
    <div className="space-y-2 rounded-2xl border border-emerald-500/30 bg-[#0e1714] p-3 text-xs">
      <div className="flex items-center justify-between text-[10px] text-emerald-300">
        <span className="font-semibold uppercase tracking-wider">
          ✨ Phân tích sắc thái (Gemini Pro)
        </span>
        {analysis.model && <span className="opacity-70">{analysis.model}</span>}
      </div>
      <p className="leading-relaxed text-zinc-200">{analysis.nuanceVi}</p>
      <div className="space-y-1.5">
        {analysis.alternatives.map((alt, idx) => (
          <div
            key={idx}
            className="flex items-start justify-between gap-2 rounded-xl bg-black/30 p-2"
          >
            <div>
              <p className="text-[10px] font-semibold text-emerald-300">
                {alt.label} <span className="font-normal text-zinc-400">• {alt.vibe}</span>
              </p>
              <p className="mt-0.5 text-white">&ldquo;{alt.sentence}&rdquo;</p>
            </div>
            <button
              type="button"
              onClick={() => onSpeak(alt.sentence)}
              className="shrink-0 rounded-lg bg-white/10 p-1 text-emerald-200"
              aria-label="Nghe câu thay thế"
            >
              <Volume2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
