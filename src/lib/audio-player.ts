"use client";

import { VoiceProvider } from "@/lib/types";

// Tiny valid silent WAV (44-byte header + 2 bytes PCM silence) to unlock iOS Safari autoplay
const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

export interface SpeakOptions {
  provider: VoiceProvider;
  voiceId: string;
  rate: number;
  apiHeaders?: Record<string, string>;
  onStart?: () => void;
  onEnd?: () => void;
}

class VoicePlayer {
  private audioEl: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private activeObjectUrl: string | null = null;
  private unlocked = false;

  private ensureAudioEl(): HTMLAudioElement | null {
    if (typeof window === "undefined") return null;
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.preload = "auto";
      this.audioEl.setAttribute("playsinline", "true");
    }
    return this.audioEl;
  }

  /**
   * Call synchronously inside a user tap/click handler so iOS Safari allows
   * async TTS playback after API requests finish.
   */
  unlock(): void {
    if (typeof window === "undefined") return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        if (!this.audioCtx) {
          this.audioCtx = new AudioCtx();
        }
        if (this.audioCtx.state === "suspended") {
          this.audioCtx.resume().catch(() => {});
        }
      }
    } catch {
      // ignore
    }

    if (!this.unlocked) {
      const el = this.ensureAudioEl();
      if (el) {
        el.src = SILENT_WAV_DATA_URI;
        el.muted = true;
        const p = el.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            el.pause();
            el.currentTime = 0;
            el.muted = false;
            this.unlocked = true;
          }).catch(() => {
            el.muted = false;
          });
        } else {
          el.muted = false;
          this.unlocked = true;
        }
      }
    }
  }

  stop(): void {
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.currentTime = 0;
      } catch {
        // ignore
      }
      this.audioEl.onended = null;
      this.audioEl.onerror = null;
    }
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  private speakWithBrowser(
    text: string,
    rate: number,
    onStart?: () => void,
    onEnd?: () => void
  ): Promise<{ ok: boolean; usedFallback: boolean }> {
    return new Promise((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        onEnd?.();
        resolve({ ok: false, usedFallback: true });
        return;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-US";
      utterance.rate = Math.max(0.7, Math.min(1.3, rate));

      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => v.lang.startsWith("en-US") && /samantha|alex|aria|ava|andrew/i.test(v.name)) ||
        voices.find((v) => v.lang.startsWith("en-US")) ||
        voices.find((v) => v.lang.startsWith("en"));
      if (preferred) utterance.voice = preferred;

      utterance.onstart = () => onStart?.();
      utterance.onend = () => {
        onEnd?.();
        resolve({ ok: true, usedFallback: true });
      };
      utterance.onerror = () => {
        onEnd?.();
        resolve({ ok: false, usedFallback: true });
      };

      window.speechSynthesis.speak(utterance);
    });
  }

  async speak(
    text: string,
    opts: SpeakOptions
  ): Promise<{ ok: boolean; usedFallback: boolean; error?: string }> {
    this.stop();

    if (!text.trim()) {
      opts.onEnd?.();
      return { ok: false, usedFallback: false };
    }

    if (opts.provider === "browser") {
      const res = await this.speakWithBrowser(
        text,
        opts.rate,
        opts.onStart,
        opts.onEnd
      );
      return { ...res, usedFallback: false };
    }

    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(opts.apiHeaders ?? {}),
        },
        body: JSON.stringify({
          text,
          voiceId: opts.voiceId,
          rate: opts.rate,
          provider: opts.provider,
        }),
      });

      if (!response.ok) {
        const errPayload = await response.json().catch(() => null);
        throw new Error(errPayload?.error || `TTS HTTP ${response.status}`);
      }

      const blob = await response.blob();
      const el = this.ensureAudioEl();
      if (!el) {
        throw new Error("Không khởi tạo được trình phát audio.");
      }

      const url = URL.createObjectURL(blob);
      this.activeObjectUrl = url;
      el.src = url;
      el.muted = false;

      return await new Promise((resolve) => {
        let settled = false;
        const finish = (ok: boolean, usedFallback: boolean, error?: string) => {
          if (settled) return;
          settled = true;
          if (this.activeObjectUrl === url) {
            URL.revokeObjectURL(url);
            this.activeObjectUrl = null;
          }
          opts.onEnd?.();
          resolve({ ok, usedFallback, error });
        };

        el.onended = () => finish(true, false);
        el.onerror = () => finish(false, false, "Audio playback error");

        el.play()
          .then(() => {
            opts.onStart?.();
          })
          .catch(async (err) => {
            const fallback = await this.speakWithBrowser(
              text,
              opts.rate,
              opts.onStart,
              undefined
            );
            finish(
              fallback.ok,
              true,
              err instanceof Error ? err.message : "Autoplay blocked"
            );
          });
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "TTS failed";
      const fallback = await this.speakWithBrowser(
        text,
        opts.rate,
        opts.onStart,
        opts.onEnd
      );
      return { ok: fallback.ok, usedFallback: true, error: message };
    }
  }
}

export const voicePlayer = new VoicePlayer();
