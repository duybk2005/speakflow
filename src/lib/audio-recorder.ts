"use client";

export interface RecordingResult {
  blob: Blob;
  base64: string;
  mimeType: string;
  rawMimeType: string;
  durationMs: number;
}

const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/aac",
];

export function detectSupportedMimeType(): string {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  ) {
    return "";
  }
  for (const candidate of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return "";
}

function normalizeMimeType(mime: string): string {
  const clean = mime.split(";")[0].trim().toLowerCase();
  if (!clean) return "audio/mp4";
  return clean;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Không đọc được dữ liệu ghi âm."));
    reader.readAsDataURL(blob);
  });
}

export class VoiceRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId: number | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private activeMimeType = "";

  get isRecording(): boolean {
    return this.mediaRecorder?.state === "recording";
  }

  async start(onLevel?: (level: number) => void): Promise<string> {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      throw new Error(
        "Trình duyệt không hỗ trợ ghi âm (trên iPhone cần chạy qua HTTPS hoặc localhost)."
      );
    }

    this.cleanup();
    this.chunks = [];

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.stream = stream;

    const detected = detectSupportedMimeType();
    let recorder: MediaRecorder;
    try {
      const options: MediaRecorderOptions = detected
        ? { mimeType: detected, audioBitsPerSecond: 32000 }
        : { audioBitsPerSecond: 32000 };
      recorder = new MediaRecorder(stream, options);
    } catch {
      recorder = detected
        ? new MediaRecorder(stream, { mimeType: detected })
        : new MediaRecorder(stream);
    }

    this.mediaRecorder = recorder;
    this.activeMimeType = recorder.mimeType || detected || "audio/mp4";

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    if (onLevel) {
      this.startLevelMeter(stream, onLevel);
    }

    this.startedAt = Date.now();
    // Timeslice keeps chunks flowing safely on iOS Safari
    recorder.start(250);
    return this.activeMimeType;
  }

  private startLevelMeter(stream: MediaStream, onLevel: (level: number) => void) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.audioCtx = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      this.analyser = analyser;

      const buffer = new Uint8Array(analyser.frequencyBinCount);
      let smoothed = 0;

      const tick = () => {
        if (!this.analyser) return;
        this.analyser.getByteTimeDomainData(buffer);
        let sumSq = 0;
        for (let i = 0; i < buffer.length; i++) {
          const v = (buffer[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / buffer.length);
        const normalized = Math.min(1, rms * 3.8);
        smoothed = smoothed * 0.65 + normalized * 0.35;
        onLevel(smoothed);
        this.rafId = requestAnimationFrame(tick);
      };

      tick();
    } catch {
      // Visualizer is optional; recording continues unaffected
    }
  }

  async stop(): Promise<RecordingResult> {
    const recorder = this.mediaRecorder;
    if (!recorder) {
      throw new Error("Chưa bắt đầu ghi âm.");
    }

    const durationMs = Math.max(0, Date.now() - this.startedAt);
    const rawMimeType =
      recorder.mimeType || this.activeMimeType || "audio/mp4";

    const blob = await new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const resultBlob = new Blob(this.chunks, { type: rawMimeType });
        resolve(resultBlob);
      };
      recorder.onerror = () => {
        reject(new Error("Có lỗi xảy ra khi dừng ghi âm."));
      };
      try {
        if (recorder.state !== "inactive") {
          recorder.stop();
        } else {
          resolve(new Blob(this.chunks, { type: rawMimeType }));
        }
      } catch (err) {
        reject(err);
      }
    });

    // CRITICAL on iPhone: release mic tracks immediately so audio routes back to loudspeaker
    this.cleanup();

    const base64 = await blobToBase64(blob);
    return {
      blob,
      base64,
      mimeType: normalizeMimeType(rawMimeType),
      rawMimeType,
      durationMs,
    };
  }

  cancel(): void {
    try {
      if (this.mediaRecorder && this.mediaRecorder.state !== "inactive") {
        this.mediaRecorder.stop();
      }
    } catch {
      // ignore
    }
    this.chunks = [];
    this.cleanup();
  }

  private cleanup(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.analyser = null;
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      this.stream = null;
    }
    this.mediaRecorder = null;
  }
}
