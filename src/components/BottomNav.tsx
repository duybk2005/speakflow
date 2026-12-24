"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookMarked, MessageCircle, Settings, Zap } from "lucide-react";

const TABS = [
  { href: "/", label: "Partner", icon: MessageCircle },
  { href: "/reflex", label: "Reflex", icon: Zap },
  { href: "/vault", label: "Vault", icon: BookMarked },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary Navigation"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-[#09090b]/85 backdrop-blur-xl pb-safe"
    >
      <div className="mx-auto flex max-w-md items-center justify-around px-2 py-2">
        {TABS.map(({ href, label, icon: Icon }) => {
          const isActive =
            href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex min-w-[68px] flex-col items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors ${
                isActive
                  ? "text-indigo-400"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <Icon
                className={`h-5 w-5 transition-transform ${
                  isActive ? "scale-105" : ""
                }`}
                strokeWidth={isActive ? 2.2 : 1.8}
              />
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
