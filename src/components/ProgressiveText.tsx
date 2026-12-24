"use client";

import { useEffect, useMemo, useState } from "react";

interface ProgressiveTextProps {
  text: string;
  enabled: boolean;
  /** 0..1 audio-synced progress; when provided, drives word reveal directly */
  progress?: number;
  /** When true (and progress is undefined), reveals words smoothly via timer */
  animateReveal?: boolean;
  wordDelayMs?: number;
  className?: string;
}

export function ProgressiveText({
  text,
  enabled,
  progress,
  animateReveal = false,
  wordDelayMs = 55,
  className = "",
}: ProgressiveTextProps) {
  const words = useMemo(
    () => (text.trim() ? text.trim().split(/\s+/) : []),
    [text]
  );

  const shouldTimerReveal = enabled && animateReveal && progress === undefined;

  const [revealedCount, setRevealedCount] = useState<number>(() =>
    shouldTimerReveal ? Math.min(1, words.length) : words.length
  );

  useEffect(() => {
    if (!shouldTimerReveal || words.length <= 1) return;
    const id = window.setInterval(() => {
      setRevealedCount((prev) => {
        const next = Math.min(words.length, prev + 1);
        if (next >= words.length) {
          window.clearInterval(id);
        }
        return next;
      });
    }, wordDelayMs);

    return () => window.clearInterval(id);
  }, [shouldTimerReveal, words.length, wordDelayMs]);

  if (words.length === 0) return null;

  let visibleCount = words.length;
  if (enabled) {
    if (typeof progress === "number") {
      visibleCount =
        progress >= 1
          ? words.length
          : Math.max(1, Math.ceil(words.length * Math.max(0.02, progress)));
    } else if (animateReveal) {
      visibleCount = Math.min(words.length, Math.max(1, revealedCount));
    }
  }

  const isStreaming = visibleCount < words.length;
  const visibleWords = words.slice(0, visibleCount);

  return (
    <span className={className}>
      {visibleWords.map((word, idx) => {
        const isCurrent = isStreaming && idx === visibleWords.length - 1;
        return (
          <span
            key={idx}
            className={
              isCurrent
                ? "rounded bg-indigo-400/20 px-0.5 text-white transition-colors"
                : "transition-opacity duration-150"
            }
          >
            {word}
            {idx < visibleWords.length - 1 ? " " : ""}
          </span>
        );
      })}
      {isStreaming && (
        <span
          aria-hidden="true"
          className="ml-1 inline-block h-3.5 w-1 animate-pulse rounded-full bg-indigo-400 align-middle"
        />
      )}
    </span>
  );
}
