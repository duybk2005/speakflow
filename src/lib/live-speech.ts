"use client";

export function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  // iPadOS reports MacIntel with touch points
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export class LiveSpeechPreview {
  private recognition: SpeechRecognitionInstance | null = null;

  start(onTranscript: (text: string) => void): boolean {
    if (typeof window === "undefined" || isIOSDevice()) {
      // Avoid conflicting with MediaRecorder audio session on iOS Safari
      return false;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return false;

    this.stop();

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        const finals: string[] = [];
        const interims: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item?.[0]?.transcript?.trim() ?? "";
          if (!text) continue;
          if (item.isFinal) finals.push(text);
          else interims.push(text);
        }
        const combined = [...finals, ...interims].join(" ").trim();
        if (combined) onTranscript(combined);
      };

      rec.onerror = () => {
        // Silent fallback: MediaRecorder keeps recording safely
      };

      rec.onend = () => {
        this.recognition = null;
      };

      this.recognition = rec;
      rec.start();
      return true;
    } catch {
      this.recognition = null;
      return false;
    }
  }

  stop(): void {
    const rec = this.recognition;
    this.recognition = null;
    if (!rec) return;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      rec.stop();
    } catch {
      try {
        rec.abort();
      } catch {
        // ignore
      }
    }
  }
}
