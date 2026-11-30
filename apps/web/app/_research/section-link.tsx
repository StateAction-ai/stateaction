"use client";

import type { ReactNode } from "react";

export function SectionLink({
  targetId,
  className,
  children,
}: {
  targetId: string;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <a
      href={`#${targetId}`}
      className={className}
      onClick={(event) => {
        const el = document.getElementById(targetId);
        if (!el) return;
        event.preventDefault();
        const reduced = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        el.scrollIntoView({
          behavior: reduced ? "auto" : "smooth",
          block: "start",
        });
        window.history.replaceState(null, "", `#${targetId}`);
      }}
    >
      {children}
    </a>
  );
}
