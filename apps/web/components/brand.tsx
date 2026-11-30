import Link from "next/link";
import { LOGO } from "./logo.generated";

export function BrandMark({
  className = "h-8 w-8",
  onDark = false,
}: {
  className?: string;
  onDark?: boolean;
}) {
  const { tile } = LOGO;
  return (
    <svg
      aria-hidden="true"
      viewBox={onDark ? LOGO.bareViewBox : LOGO.viewBox}
      className={`shrink-0 ${className}`}
    >
      {onDark ? null : (
        <rect
          x={tile.x}
          y={tile.y}
          width={tile.size}
          height={tile.size}
          rx={tile.rx}
          fill={LOGO.tileColor}
        />
      )}
      {LOGO.dots.map(({ cx, cy, r, action }) => (
        <circle
          key={`${cx}-${cy}`}
          cx={cx}
          cy={cy}
          r={r}
          fill={action ? LOGO.accentColor : LOGO.dotColor}
        />
      ))}
    </svg>
  );
}

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-2.5 rounded-md text-[19px] font-bold tracking-[-0.04em] text-ink"
    >
      <BrandMark />
      <span className="whitespace-nowrap">StateAction.ai</span>
    </Link>
  );
}
