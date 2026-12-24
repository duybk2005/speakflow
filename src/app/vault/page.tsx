"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  BookMarked,
  Plus,
  Trash2,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import { voicePlayer } from "@/lib/audio-player";
import {
  buildGeminiHeaders,
  deleteVocabItem,
  loadSettings,
  loadVocab,
  upsertVocabItem,
} from "@/lib/storage";
import {
  AppSettings,
  DEFAULT_SETTINGS,
  VocabItem,
  VocabMastery,
  VocabSource,
} from "@/lib/types";

const SOURCE_STYLE: Record<
  VocabSource,
  { label: string; badgeClass: string }
> = {
  "code-switch": {
    label: "🆘 Bí từ",
    badgeClass: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
  },
  upgrade: {
    label: "⬆️ Upgrade",
    badgeClass: "border-indigo-500/30 bg-indigo-500/15 text-indigo-300",
  },
  "native-drop": {
    label: "✨ Native Drop",
    badgeClass: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  },
  reflex: {
    label: "⚡ Reflex",
    badgeClass: "border-sky-500/30 bg-sky-500/15 text-sky-300",
  },
};

const MASTERY_NEXT: Record<VocabMastery, VocabMastery> = {
  new: "practicing",
  practicing: "mastered",
  mastered: "new",
};

const MASTERY_LABEL: Record<VocabMastery, string> = {
  new: "Mới gặp",
  practicing: "Đang luyện",
  mastered: "Thành phản xạ",
};

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function VaultPage() {
  const [items, setItems] = useState<VocabItem[] | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [filter, setFilter] = useState<VocabSource | "all">("all");
  const [showAdd, setShowAdd] = useState(false);
  const [newPhrase, setNewPhrase] = useState("");
  const [newMeaning, setNewMeaning] = useState("");
  const [newExample, setNewExample] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([loadVocab(), loadSettings()]).then(([v, s]) => {
      if (!active) return;
      setItems(v);
      setSettings(s);
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleDelete(id: string) {
    const next = await deleteVocabItem(id);
    setItems(next);
  }

  async function handleCycleMastery(item: VocabItem) {
    const next = await upsertVocabItem({
      ...item,
      mastery: MASTERY_NEXT[item.mastery],
      lastPracticedAt: new Date().toISOString(),
    });
    setItems(next);
  }

  async function handleAddManual(e: React.FormEvent) {
    e.preventDefault();
    if (!newPhrase.trim() || !newMeaning.trim()) return;
    const next = await upsertVocabItem({
      id: makeId(),
      phrase: newPhrase.trim(),
      meaningVi: newMeaning.trim(),
      exampleEn: newExample.trim() || newPhrase.trim(),
      source: "reflex",
      mastery: "new",
      practiceCount: 0,
      createdAt: new Date().toISOString(),
    });
    setItems(next);
    setNewPhrase("");
    setNewMeaning("");
    setNewExample("");
    setShowAdd(false);
  }

  function handleSpeak(phrase: string, example: string) {
    voicePlayer.unlock();
    const text = example && example !== phrase ? `${phrase}. ${example}` : phrase;
    voicePlayer.speak(text, {
      provider: settings.ttsProvider,
      voiceId: settings.voiceId,
      rate: settings.speechRate,
      apiHeaders: buildGeminiHeaders(settings),
    });
  }

  const allItems = items ?? [];
  const unmasteredCount = allItems.filter((v) => v.mastery !== "mastered").length;
  const filtered = allItems.filter(
    (item) => filter === "all" || item.source === filter
  );

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between pt-1">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Vocab Vault
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Kho từ cá nhân • {allItems.length} từ đã lưu
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1 rounded-xl border border-indigo-500/30 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
        >
          {showAdd ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {showAdd ? "Đóng" : "Thêm từ"}
        </button>
      </header>

      {/* Manual quick-add form */}
      {showAdd && (
        <form
          onSubmit={handleAddManual}
          className="space-y-2.5 rounded-2xl border border-indigo-500/30 bg-[#121216] p-3.5"
        >
          <p className="text-[11px] font-semibold text-indigo-300">
            Thêm cụm từ / slang muốn ép phản xạ
          </p>
          <input
            type="text"
            required
            value={newPhrase}
            onChange={(e) => setNewPhrase(e.target.value)}
            placeholder="Cụm tiếng Anh (vd: play it by ear)"
            className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500/60"
          />
          <input
            type="text"
            required
            value={newMeaning}
            onChange={(e) => setNewMeaning(e.target.value)}
            placeholder="Nghĩa tiếng Việt (vd: tới đâu tính tới đó)"
            className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500/60"
          />
          <input
            type="text"
            value={newExample}
            onChange={(e) => setNewExample(e.target.value)}
            placeholder="Câu ví dụ (tùy chọn)"
            className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500/60"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-indigo-500 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
          >
            Lưu vào Vault
          </button>
        </form>
      )}

      {/* CTA to jump into Reflex Drill with weak vocab */}
      {unmasteredCount > 0 && (
        <Link
          href="/reflex?mode=vault"
          className="flex items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 transition hover:bg-emerald-500/15"
        >
          <div className="flex items-center gap-2.5">
            <Zap className="h-4 w-4 text-emerald-300" />
            <div>
              <p className="text-xs font-semibold text-white">
                Luyện phản xạ với {unmasteredCount} từ đang yếu
              </p>
              <p className="text-[10px] text-emerald-200/80">
                AI tự chế câu tiếng Việt để ép bạn nói lại
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-emerald-300">→</span>
        </Link>
      )}

      {/* Filter pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: "all", label: "Tất cả" },
            { id: "code-switch", label: "🆘 Bí từ" },
            { id: "native-drop", label: "✨ Native Drop" },
            { id: "upgrade", label: "⬆️ Upgrade" },
            { id: "reflex", label: "⚡ Reflex" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
              filter === tab.id
                ? "border-indigo-500/60 bg-indigo-500/20 text-indigo-200"
                : "border-white/10 bg-[#121216] text-zinc-400"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {items !== null && filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-white/10 bg-[#121216] px-6 py-12 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/25">
            <BookMarked className="h-7 w-7" />
          </div>
          <h2 className="text-base font-semibold text-white">
            Chưa có từ nào ở mục này
          </h2>
          <p className="mt-2 max-w-[260px] text-xs leading-relaxed text-zinc-400">
            Sang tab <span className="text-indigo-300">Partner</span> hoặc{" "}
            <span className="text-sky-300">Reflex</span> luyện nói — hễ chêm
            tiếng Việt khi bí từ hoặc bấm ⭐ lưu slang hay, nó sẽ tự gom về đây!
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const meta = SOURCE_STYLE[item.source];
            return (
              <div
                key={item.id}
                className="space-y-1.5 rounded-2xl border border-white/10 bg-[#121216] p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9px] font-medium ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCycleMastery(item)}
                        title="Bấm để đổi mức độ thành thạo"
                        className={`rounded-full px-2 py-0.5 text-[9px] font-medium transition ${
                          item.mastery === "mastered"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : item.mastery === "practicing"
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-white/10 text-zinc-400"
                        }`}
                      >
                        {MASTERY_LABEL[item.mastery]}
                        {item.practiceCount > 0 ? ` (${item.practiceCount})` : ""}
                      </button>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-white">
                      {item.phrase}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleSpeak(item.phrase, item.exampleEn)}
                      className="rounded-lg bg-white/5 p-1.5 text-zinc-300 hover:bg-white/10"
                      aria-label="Nghe ví dụ"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="rounded-lg bg-white/5 p-1.5 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400"
                      aria-label="Xóa từ"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-zinc-200">{item.meaningVi}</p>
                {item.exampleEn && item.exampleEn !== item.phrase && (
                  <p className="italic text-zinc-400">
                    &ldquo;{item.exampleEn}&rdquo;
                  </p>
                )}
                {item.nuance && (
                  <p className="text-[10px] text-zinc-500">{item.nuance}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
