"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Save,
  Sparkles,
  Upload,
  User,
  Volume2,
  Zap,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import {
  buildGeminiHeaders,
  exportAllData,
  importAllData,
  loadSettings,
  saveSettings,
} from "@/lib/storage";
import { voicePlayer } from "@/lib/audio-player";
import {
  AppSettings,
  DEFAULT_SETTINGS,
  EDGE_VOICES,
  FAST_MODEL_PRESETS,
  GEMINI_VOICES,
  NATIVE_DROP_OPTIONS,
  PARTNER_STYLES,
  PRO_MODEL_PRESETS,
  VOCAB_LEVEL_OPTIONS,
  VoiceProvider,
} from "@/lib/types";

export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [showFastKey, setShowFastKey] = useState(false);
  const [showProKey, setShowProKey] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [testingTier, setTestingTier] = useState<"fast" | "pro" | null>(null);
  const [tierMsg, setTierMsg] = useState<string>("");
  const [previewing, setPreviewing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    loadSettings().then((s) => {
      setSettings(s);
      setLoaded(true);
    });
  }, []);

  function flash(text: string, type: "ok" | "err" = "ok") {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  }

  function updateField<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }

  function handleProviderChange(provider: VoiceProvider) {
    setSettings((prev) => {
      let nextVoice = prev.voiceId;
      if (provider === "edge" && !EDGE_VOICES.some((v) => v.id === prev.voiceId)) {
        nextVoice = EDGE_VOICES[0].id;
      } else if (
        provider === "gemini" &&
        !GEMINI_VOICES.some((v) => v.id === prev.voiceId)
      ) {
        nextVoice = GEMINI_VOICES[0].id;
      }
      return { ...prev, ttsProvider: provider, voiceId: nextVoice };
    });
  }

  async function handleSave() {
    await saveSettings(settings);
    flash("Đã lưu cài đặt trên máy!");
  }

  async function handleTestTier(tier: "fast" | "pro") {
    await saveSettings(settings);
    setTestingTier(tier);
    setTierMsg("");
    try {
      const res = await fetch("/api/health-gemini", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildGeminiHeaders(settings),
        },
        body: JSON.stringify({ tier }),
      });
      const data = await res.json();
      if (data.ok) {
        setTierMsg(
          `✅ ${tier.toUpperCase()} OK — ${data.model} (${data.latencyMs}ms, nguồn: ${data.keySource})`
        );
      } else {
        setTierMsg(`❌ ${tier.toUpperCase()}: ${data.error}`);
      }
    } catch {
      setTierMsg("❌ Không thể kết nối API.");
    } finally {
      setTestingTier(null);
    }
  }

  async function handlePreviewVoice() {
    voicePlayer.unlock();
    await saveSettings(settings);
    setPreviewing(true);
    await voicePlayer.speak(
      "Hey there! Ready to boost your English reflexes today?",
      {
        provider: settings.ttsProvider,
        voiceId: settings.voiceId,
        rate: settings.speechRate,
        apiHeaders: buildGeminiHeaders(settings),
        onEnd: () => setPreviewing(false),
      }
    );
    setPreviewing(false);
  }

  async function handleExport() {
    try {
      const json = await exportAllData(false);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `speakflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      flash("Đã xuất file backup JSON (đã ẩn API key).");
    } catch {
      flash("Không xuất được dữ liệu.", "err");
    }
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { vocabCount, sessionCount } = await importAllData(text);
      const refreshed = await loadSettings();
      setSettings(refreshed);
      flash(`Đã khôi phục ${vocabCount} từ & ${sessionCount} phiên chat.`);
    } catch {
      flash("File backup không hợp lệ.", "err");
    } finally {
      e.target.value = "";
    }
  }

  const voiceList =
    settings.ttsProvider === "gemini" ? GEMINI_VOICES : EDGE_VOICES;

  if (!loaded) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-zinc-400">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between pt-1">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Settings
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Cấu hình Dual-Model Gemini, giọng đọc & hồ sơ cá nhân
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          className="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 active:scale-95"
        >
          <Save className="h-3.5 w-3.5" />
          Lưu
        </button>
      </header>

      {toast && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs ${
            toast.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {toast.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          {toast.text}
        </div>
      )}

      {/* 1. Dual-Model Gemini Config */}
      <section className="space-y-3 rounded-2xl border border-white/10 bg-[#121216] p-4">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-indigo-400" />
          <h2 className="text-sm font-semibold text-white">
            Dual-Model Gemini Engine
          </h2>
        </div>

        <div className="space-y-2.5">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-zinc-300">
              Fast API Key (hội thoại real-time & nghe audio)
            </span>
            <div className="relative">
              <input
                type={showFastKey ? "text" : "password"}
                value={settings.fastApiKey}
                onChange={(e) => updateField("fastApiKey", e.target.value)}
                placeholder="AIza... (để trống nếu dùng .env.local)"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 pr-10 text-xs text-white outline-none focus:border-indigo-500/60"
              />
              <button
                type="button"
                onClick={() => setShowFastKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
                aria-label="Hiện/ẩn Fast API Key"
              >
                {showFastKey ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </label>

          <div className="space-y-1.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-zinc-300">
                Fast Model
              </span>
              <input
                type="text"
                value={settings.fastModel}
                onChange={(e) => updateField("fastModel", e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-200 outline-none focus:border-indigo-500/60"
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {FAST_MODEL_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updateField("fastModel", preset.id)}
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-medium transition ${
                    settings.fastModel === preset.id
                      ? "border-indigo-500/60 bg-indigo-500/20 text-indigo-200"
                      : "border-white/10 bg-zinc-950/60 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="my-1 border-t border-white/5" />

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-zinc-300">
              Pro API Key (tùy chọn — tài khoản thứ 2 cho phân tích sâu)
            </span>
            <div className="relative">
              <input
                type={showProKey ? "text" : "password"}
                value={settings.proApiKey}
                onChange={(e) => updateField("proApiKey", e.target.value)}
                placeholder="AIza... (trống sẽ fallback về Fast Key)"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 pr-10 text-xs text-white outline-none focus:border-emerald-500/60"
              />
              <button
                type="button"
                onClick={() => setShowProKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
                aria-label="Hiện/ẩn Pro API Key"
              >
                {showProKey ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </label>

          <div className="space-y-1.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-zinc-300">
                Pro Model
              </span>
              <input
                type="text"
                value={settings.proModel}
                onChange={(e) => updateField("proModel", e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-200 outline-none focus:border-emerald-500/60"
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {PRO_MODEL_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updateField("proModel", preset.id)}
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-medium transition ${
                    settings.proModel === preset.id
                      ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-200"
                      : "border-white/10 bg-zinc-950/60 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              updateField(
                "preferCopyPromptForPro",
                !settings.preferCopyPromptForPro
              )
            }
            className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-zinc-950/60 px-3 py-2.5 text-left"
          >
            <div>
              <p className="text-xs font-medium text-zinc-200">
                Ưu tiên Copy Prompt cho Gemini Pro Web
              </p>
              <p className="text-[10px] text-zinc-400">
                Bật nếu bạn dùng gói Google AI Pro trên app/web (0đ)
              </p>
            </div>
            <span
              className={`flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                settings.preferCopyPromptForPro
                  ? "bg-emerald-500 justify-end"
                  : "bg-zinc-700 justify-start"
              }`}
            >
              <span className="h-4 w-4 rounded-full bg-white shadow" />
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleTestTier("fast")}
              disabled={testingTier !== null}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 py-2 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/20 disabled:opacity-50"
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
              onClick={() => handleTestTier("pro")}
              disabled={testingTier !== null}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-2 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
            >
              {testingTier === "pro" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Test Pro
            </button>
          </div>
          {tierMsg && (
            <p className="rounded-lg bg-zinc-950 px-2.5 py-2 text-[11px] text-zinc-300">
              {tierMsg}
            </p>
          )}
        </div>
      </section>

      {/* 2. Voice / TTS Config */}
      <section className="space-y-3 rounded-2xl border border-white/10 bg-[#121216] p-4">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-white">
            Giọng đọc Partner (TTS)
          </h2>
        </div>

        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-zinc-950 p-1">
          {(
            [
              { id: "edge", label: "Edge (Free)" },
              { id: "gemini", label: "Gemini TTS" },
              { id: "browser", label: "Browser" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleProviderChange(opt.id)}
              className={`rounded-lg py-2 text-[11px] font-medium transition ${
                settings.ttsProvider === opt.id
                  ? "bg-indigo-500 text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {settings.ttsProvider !== "browser" && (
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-zinc-300">
              Chọn giọng
            </span>
            <select
              value={settings.voiceId}
              onChange={(e) => updateField("voiceId", e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-xs text-white outline-none focus:border-indigo-500/60"
            >
              {voiceList.map((v) => (
                <option key={v.id} value={v.id}>
                  [{v.accent}] {v.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-zinc-300">Tốc độ nói</span>
            <span className="font-mono text-indigo-300">
              {settings.speechRate.toFixed(2)}x
            </span>
          </div>
          <input
            type="range"
            min={0.85}
            max={1.15}
            step={0.05}
            value={settings.speechRate}
            onChange={(e) => updateField("speechRate", Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => updateField("autoPlayPartner", !settings.autoPlayPartner)}
            className="flex items-center gap-2 text-xs text-zinc-300"
          >
            <span
              className={`flex h-4 w-4 items-center justify-center rounded border ${
                settings.autoPlayPartner
                  ? "border-indigo-500 bg-indigo-500 text-white"
                  : "border-zinc-600"
              }`}
            >
              {settings.autoPlayPartner && <Check className="h-3 w-3" />}
            </span>
            Tự đọc câu đáp của Partner
          </button>

          <button
            type="button"
            onClick={handlePreviewVoice}
            disabled={previewing}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
          >
            {previewing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
            Nghe thử
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            updateField("progressiveCaptions", !settings.progressiveCaptions)
          }
          className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-zinc-950/60 px-3 py-2.5 text-left"
        >
          <div className="pr-2">
            <p className="text-xs font-medium text-zinc-200">
              Chữ hiện từ từ khi tôi nói & khi AI đọc
            </p>
            <p className="text-[10px] text-zinc-400">
              Hiện từng từ theo nhịp nói & giọng đọc (tắt để hiện cả câu ngay)
            </p>
          </div>
          <span
            className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${
              settings.progressiveCaptions
                ? "bg-indigo-500 justify-end"
                : "bg-zinc-700 justify-start"
            }`}
          >
            <span className="h-4 w-4 rounded-full bg-white shadow" />
          </span>
        </button>
      </section>

      {/* 3. Personalization */}
      <section className="space-y-3 rounded-2xl border border-white/10 bg-[#121216] p-4">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-white">
            Cá nhân hóa Partner
          </h2>
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-zinc-300">
            Mức độ từ vựng
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {VOCAB_LEVEL_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => updateField("vocabLevel", opt.value)}
                className={`rounded-xl border px-2 py-2 text-center transition ${
                  settings.vocabLevel === opt.value
                    ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                    : "border-white/10 bg-zinc-950/60 text-zinc-400"
                }`}
              >
                <p className="text-[11px] font-semibold">{opt.shortLabel}</p>
                <p className="mt-0.5 text-[9px] leading-tight opacity-80">
                  {opt.desc}
                </p>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-zinc-300">
            Gu giao tiếp
          </span>
          <div className="grid grid-cols-2 gap-2">
            {PARTNER_STYLES.map((style) => (
              <button
                key={style.value}
                type="button"
                onClick={() => updateField("partnerStyle", style.value)}
                className={`rounded-xl border px-3 py-2 text-left transition ${
                  settings.partnerStyle === style.value
                    ? "border-indigo-500/60 bg-indigo-500/15"
                    : "border-white/10 bg-zinc-950/60 hover:border-white/20"
                }`}
              >
                <p className="text-xs font-semibold text-white">{style.label}</p>
                <p className="text-[10px] text-zinc-400">{style.desc}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-zinc-300">
            Tần suất Native Drop (slang / từ đắt)
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {NATIVE_DROP_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => updateField("nativeDropFrequency", opt.value)}
                className={`rounded-xl border px-2 py-2 text-center transition ${
                  settings.nativeDropFrequency === opt.value
                    ? "border-amber-500/60 bg-amber-500/15 text-amber-200"
                    : "border-white/10 bg-zinc-950/60 text-zinc-400"
                }`}
              >
                <p className="text-xs font-semibold">{opt.label}</p>
                <p className="text-[10px] opacity-80">{opt.desc}</p>
              </button>
            ))}
          </div>
        </div>

        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-zinc-300">
            Hồ sơ bản thân (giúp Partner gợi mở đúng gu)
          </span>
          <textarea
            rows={3}
            value={settings.userProfile}
            onChange={(e) => updateField("userProfile", e.target.value)}
            placeholder="Vd: Mình thích công nghệ, cà phê, chơi piano. Muốn luyện nói tự nhiên, hay bị bí từ và dịch word-by-word..."
            className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-xs text-white outline-none focus:border-indigo-500/60"
          />
        </label>
      </section>

      {/* 4. Backup & Restore */}
      <section className="space-y-3 rounded-2xl border border-white/10 bg-[#121216] p-4">
        <h2 className="text-sm font-semibold text-white">Dữ liệu & Sao lưu</h2>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
          >
            <Upload className="h-3.5 w-3.5" />
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImport}
            className="hidden"
          />
        </div>
        <p className="text-[10px] text-zinc-500">
          API key chỉ lưu cục bộ trên thiết bị này (không kèm trong file backup
          JSON).
        </p>
      </section>

      {/* 5. iPhone PWA Install Guide */}
      <section className="space-y-2 rounded-2xl border border-indigo-500/20 bg-indigo-500/5 p-4 text-xs">
        <h2 className="text-sm font-semibold text-white">
          Cài lên màn hình chính iPhone
        </h2>
        <ol className="space-y-1.5 text-zinc-300">
          <li>1. Mở link web HTTPS của bạn bằng <strong>Safari</strong> trên iPhone.</li>
          <li>2. Chạm nút <strong>Chia sẻ (Share)</strong> ở thanh dưới cùng.</li>
          <li>3. Chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong> → <strong>Thêm</strong>.</li>
        </ol>
        <p className="text-[10px] text-zinc-400">
          Sau khi cài, icon SpeakFlow mở tràn viền và dùng Micro như app thật!
        </p>
      </section>
    </div>
  );
}
