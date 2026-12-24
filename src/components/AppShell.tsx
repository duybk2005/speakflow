"use client";

import { useEffect, useState } from "react";
import { Lock, Loader2, ShieldCheck } from "lucide-react";
import { BottomNav } from "@/components/BottomNav";

interface AuthState {
  checked: boolean;
  passcodeEnabled: boolean;
  authenticated: boolean;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [auth, setAuth] = useState<AuthState>({
    checked: false,
    passcodeEnabled: false,
    authenticated: true,
  });
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setAuth({
          checked: true,
          passcodeEnabled: Boolean(data.passcodeEnabled),
          authenticated: Boolean(data.authenticated),
        });
      })
      .catch(() => {
        if (!active) return;
        setAuth({
          checked: true,
          passcodeEnabled: false,
          authenticated: true,
        });
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!pin.trim()) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: pin }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Mã PIN không đúng.");
        return;
      }
      setAuth((prev) => ({ ...prev, authenticated: true }));
      setPin("");
    } catch {
      setError("Không thể kết nối máy chủ.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!auth.checked) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#09090b]">
        <div className="flex flex-col items-center gap-3 text-zinc-400">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
          <span className="text-xs tracking-wide">Đang mở SpeakFlow...</span>
        </div>
      </div>
    );
  }

  if (auth.passcodeEnabled && !auth.authenticated) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#09090b] px-6 pt-safe pb-safe">
        <div className="w-full max-w-xs rounded-3xl border border-white/10 bg-[#121216] p-6 shadow-2xl">
          <div className="mb-5 flex flex-col items-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-semibold text-white">SpeakFlow</h1>
            <p className="mt-1 text-xs text-zinc-400">
              Nhập passcode cá nhân để mở ứng dụng
            </p>
          </div>

          <form onSubmit={handleUnlock} className="space-y-3">
            <input
              type="password"
              inputMode="text"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Passcode..."
              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-3 text-center text-sm tracking-widest text-white outline-none transition focus:border-indigo-500/70"
            />
            {error && (
              <p className="text-center text-xs text-rose-400">{error}</p>
            )}
            <button
              type="submit"
              disabled={submitting || !pin.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 py-3 text-sm font-medium text-white transition hover:bg-indigo-400 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              Mở khóa
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#09090b] pt-safe">
      <main className="mx-auto min-h-dvh max-w-md px-4 pb-nav-safe pt-4">
        {children}
      </main>
      <BottomNav />
    </div>
  );
}
