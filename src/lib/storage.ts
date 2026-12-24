"use client";

import { get, set } from "idb-keyval";
import { z } from "zod";
import {
  AppSettings,
  ChatSession,
  DEFAULT_SETTINGS,
  VocabItem,
} from "@/lib/types";

const KEY_SETTINGS = "speakflow:settings";
const KEY_VOCAB = "speakflow:vocab";
const KEY_SESSIONS = "speakflow:sessions";

async function readStore<T>(key: string): Promise<T | undefined> {
  if (typeof window === "undefined") return undefined;
  try {
    return await get<T>(key);
  } catch {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : undefined;
    } catch {
      return undefined;
    }
  }
}

async function writeStore<T>(key: string, value: T): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    await set(key, value);
  } catch {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
  }
}

const OLD_FAST_MODELS = new Set([
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-1.5-flash",
]);

const OLD_PRO_MODELS = new Set([
  "gemini-2.5-pro",
  "gemini-1.5-pro",
]);

export async function loadSettings(): Promise<AppSettings> {
  const stored = await readStore<Partial<AppSettings>>(KEY_SETTINGS);
  if (!stored) return { ...DEFAULT_SETTINGS };

  const merged: AppSettings = { ...DEFAULT_SETTINGS, ...stored };
  let migrated = false;

  if (OLD_FAST_MODELS.has(merged.fastModel.trim())) {
    merged.fastModel = DEFAULT_SETTINGS.fastModel;
    migrated = true;
  }
  if (OLD_PRO_MODELS.has(merged.proModel.trim())) {
    merged.proModel = DEFAULT_SETTINGS.proModel;
    migrated = true;
  }

  if (migrated) {
    await writeStore(KEY_SETTINGS, merged);
  }
  return merged;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await writeStore(KEY_SETTINGS, settings);
}

export async function loadVocab(): Promise<VocabItem[]> {
  const stored = await readStore<VocabItem[]>(KEY_VOCAB);
  return Array.isArray(stored) ? stored : [];
}

export async function saveVocab(items: VocabItem[]): Promise<void> {
  await writeStore(KEY_VOCAB, items);
}

export async function upsertVocabItem(item: VocabItem): Promise<VocabItem[]> {
  const items = await loadVocab();
  const key = item.phrase.trim().toLowerCase();
  const idx = items.findIndex(
    (existing) => existing.id === item.id || existing.phrase.trim().toLowerCase() === key
  );
  if (idx >= 0) {
    items[idx] = { ...items[idx], ...item };
  } else {
    items.unshift(item);
  }
  await saveVocab(items);
  return items;
}

export async function deleteVocabItem(id: string): Promise<VocabItem[]> {
  const items = await loadVocab();
  const next = items.filter((item) => item.id !== id);
  await saveVocab(next);
  return next;
}

export async function loadSessions(): Promise<ChatSession[]> {
  const stored = await readStore<ChatSession[]>(KEY_SESSIONS);
  return Array.isArray(stored) ? stored : [];
}

export async function saveSessions(sessions: ChatSession[]): Promise<void> {
  await writeStore(KEY_SESSIONS, sessions);
}

export function buildGeminiHeaders(settings: AppSettings): Record<string, string> {
  const headers: Record<string, string> = {};
  if (settings.fastApiKey.trim()) {
    headers["x-gemini-fast-key"] = settings.fastApiKey.trim();
  }
  if (settings.proApiKey.trim()) {
    headers["x-gemini-pro-key"] = settings.proApiKey.trim();
  }
  if (settings.fastModel.trim()) {
    headers["x-gemini-fast-model"] = settings.fastModel.trim();
  }
  if (settings.proModel.trim()) {
    headers["x-gemini-pro-model"] = settings.proModel.trim();
  }
  return headers;
}

const BackupSchema = z.object({
  version: z.number().int().min(1),
  exportedAt: z.string(),
  settings: z.record(z.string(), z.unknown()).optional(),
  vocab: z.array(z.record(z.string(), z.unknown())).optional(),
  sessions: z.array(z.record(z.string(), z.unknown())).optional(),
});

export async function exportAllData(includeKeys = false): Promise<string> {
  const [settings, vocab, sessions] = await Promise.all([
    loadSettings(),
    loadVocab(),
    loadSessions(),
  ]);

  const safeSettings: AppSettings = includeKeys
    ? settings
    : { ...settings, fastApiKey: "", proApiKey: "" };

  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: safeSettings,
      vocab,
      sessions,
    },
    null,
    2
  );
}

export async function importAllData(jsonText: string): Promise<{
  vocabCount: number;
  sessionCount: number;
}> {
  const parsed = BackupSchema.parse(JSON.parse(jsonText));

  if (parsed.settings) {
    const current = await loadSettings();
    const incoming = parsed.settings as Partial<AppSettings>;
    await saveSettings({
      ...DEFAULT_SETTINGS,
      ...current,
      ...incoming,
      // Preserve locally saved keys when importing a redacted backup
      fastApiKey: incoming.fastApiKey || current.fastApiKey,
      proApiKey: incoming.proApiKey || current.proApiKey,
    });
  }

  let vocabCount = 0;
  if (Array.isArray(parsed.vocab)) {
    const incomingVocab = parsed.vocab as unknown as VocabItem[];
    await saveVocab(incomingVocab);
    vocabCount = incomingVocab.length;
  }

  let sessionCount = 0;
  if (Array.isArray(parsed.sessions)) {
    const incomingSessions = parsed.sessions as unknown as ChatSession[];
    await saveSessions(incomingSessions);
    sessionCount = incomingSessions.length;
  }

  return { vocabCount, sessionCount };
}
