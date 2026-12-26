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
  onProgress?: (ratio: number) => void;
  onEnd?: () => void;
}

class VoicePlayer {
  private audioEl: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private activeObjectUrl: string | null = null;
  private progressRafId: number | null = null;
  private browserTimerId: number | null = null;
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

  private clearTimers(): void {
    if (this.progressRafId !== null) {
      cancelAnimationFrame(this.progressRafId);
      this.progressRafId = null;
    }
    if (this.browserTimerId !== null) {
      window.clearInterval(this.browserTimerId);
      this.browserTimerId = null;
    }
  }

  stop(): void {
    this.clearTimers();
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.currentTime = 0;
        this.audioEl.volume = 1;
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

  private playAudioBlob(
    blob: Blob,
    text: string,
    rate: number,
    opts: Pick<SpeakOptions, "onStart" | "onProgress" | "onEnd">,
    allowBrowserFallback: boolean
  ): Promise<{ ok: boolean; usedFallback: boolean; error?: string }> {
    const el = this.ensureAudioEl();
    if (!el) {
      return Promise.resolve({
        ok: false,
        usedFallback: false,
        error: "Không khởi tạo được trình phát audio.",
      });
    }

    const url = URL.createObjectURL(blob);
    this.activeObjectUrl = url;
    el.src = url;
    el.muted = false;
    el.volume = 1;

    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok: boolean, usedFallback: boolean, error?: string) => {
        if (settled) return;
        settled = true;
        this.clearTimers();
        el.volume = 1;
        if (this.activeObjectUrl === url) {
          URL.revokeObjectURL(url);
          this.activeObjectUrl = null;
        }
        opts.onProgress?.(1);
        opts.onEnd?.();
        resolve({ ok, usedFallback, error });
      };

      el.onended = () => finish(true, false);
      el.onerror = () => finish(false, false, "Audio playback error");

      el.play()
        .then(() => {
          opts.onStart?.();
          const tick = () => {
            if (settled) return;
            if (el.duration && Number.isFinite(el.duration) && el.duration > 0) {
              // Smoothly fade out last 60ms to prevent trailing hiss/click on iPhone speakers
              const remaining = el.duration - el.currentTime;
              if (el.duration > 0.3 && remaining <= 0.06) {
                el.volume = Math.max(0.02, remaining / 0.06);
              } else if (el.volume < 1) {
                el.volume = 1;
              }
              if (opts.onProgress) {
                const effective =
                  (el.currentTime - 0.04) / Math.max(0.25, el.duration - 0.28);
                opts.onProgress(Math.max(0, Math.min(1, effective)));
              }
            }
            this.progressRafId = requestAnimationFrame(tick);
          };
          this.progressRafId = requestAnimationFrame(tick);
        })
        .catch(async (err) => {
          if (!allowBrowserFallback) {
            finish(
              false,
              false,
              err instanceof Error ? err.message : "Autoplay blocked"
            );
            return;
          }
          const fallback = await this.speakWithBrowser(
            text,
            rate,
            opts.onStart,
            undefined,
            opts.onProgress
          );
          finish(
            fallback.ok,
            true,
            err instanceof Error ? err.message : "Autoplay blocked"
          );
        });
    });
  }

  /**
   * Immediately play pre-synthesized inline audio returned inside /api/chat or /api/reflex
   * with zero extra network round-trip.
   */
  async playBase64(
    base64: string,
    mimeType: string,
    text: string,
    rate: number,
    opts: Pick<SpeakOptions, "onStart" | "onProgress" | "onEnd">
  ): Promise<{ ok: boolean; usedFallback: boolean; error?: string }> {
    this.stop();
    try {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: mimeType || "audio/mpeg" });
      return await this.playAudioBlob(blob, text, rate, opts, true);
    } catch (err) {
      const fallback = await this.speakWithBrowser(
        text,
        rate,
        opts.onStart,
        opts.onEnd,
        opts.onProgress
      );
      return {
        ok: fallback.ok,
        usedFallback: true,
        error: err instanceof Error ? err.message : "Invalid inline audio",
      };
    }
  }

  private speakWithBrowser(
    text: string,
    rate: number,
    onStart?: () => void,
    onEnd?: () => void,
    onProgress?: (ratio: number) => void
  ): Promise<{ ok: boolean; usedFallback: boolean }> {
    return new Promise((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        onProgress?.(1);
        onEnd?.();
        resolve({ ok: false, usedFallback: true });
        return;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-US";
      const safeRate = Math.max(0.7, Math.min(1.3, rate));
      utterance.rate = safeRate;

      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => v.lang.startsWith("en-US") && /samantha|alex|aria|ava|andrew/i.test(v.name)) ||
        voices.find((v) => v.lang.startsWith("en-US")) ||
        voices.find((v) => v.lang.startsWith("en"));
      if (preferred) utterance.voice = preferred;

      let boundaryFired = false;
      const wordCount = Math.max(1, text.trim().split(/\s+/).length);
      const estimatedDurationMs = Math.max(
        800,
        (wordCount / ((155 * safeRate) / 60)) * 1000
      );
      const startedAtRef = { val: 0 };

      utterance.onstart = () => {
        startedAtRef.val = Date.now();
        onStart?.();
        if (onProgress) {
          onProgress(0.05);
          this.browserTimerId = window.setInterval(() => {
            if (boundaryFired) return;
            const elapsed = Date.now() - startedAtRef.val;
            onProgress(Math.min(0.95, elapsed / estimatedDurationMs));
          }, 80);
        }
      };
      utterance.onboundary = (event: SpeechSynthesisEvent) => {
        if (!onProgress) return;
        boundaryFired = true;
        const pos = event.charIndex + (event.charLength || 1);
        onProgress(Math.min(0.99, pos / Math.max(1, text.length)));
      };
      utterance.onend = () => {
        this.clearTimers();
        onProgress?.(1);
        onEnd?.();
        resolve({ ok: true, usedFallback: true });
      };
      utterance.onerror = () => {
        this.clearTimers();
        onProgress?.(1);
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
      opts.onProgress?.(1);
      opts.onEnd?.();
      return { ok: false, usedFallback: false };
    }

    if (opts.provider === "browser") {
      const res = await this.speakWithBrowser(
        text,
        opts.rate,
        opts.onStart,
        opts.onEnd,
        opts.onProgress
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
      return await this.playAudioBlob(blob, text, opts.rate, opts, true);
    } catch (err) {
      const message = err instanceof Error ? err.message : "TTS failed";
      const fallback = await this.speakWithBrowser(
        text,
        opts.rate,
        opts.onStart,
        opts.onEnd,
        opts.onProgress
      );
      return { ok: fallback.ok, usedFallback: true, error: message };
    }
  }
}

export const voicePlayer = new VoicePlayer();
