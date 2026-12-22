import type { ReactNode } from 'react';

export type IconName = 'owed' | 'obligation' | 'tick' | 'dash' | 'suggested' | 'person' | 'clock';

const SHAPES: Record<IconName, ReactNode> = {
  owed: (
    <>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M5.75 5.75l4.5 4.5M10.25 5.75l-4.5 4.5" />
    </>
  ),
  obligation: <path d="M3.75 14V2.5M3.75 3h8.5l-2 3 2 3h-8.5" />,
  tick: <path d="M3 8.5l3.25 3.25L13 4.75" />,
  dash: <path d="M3.5 8h9" />,
  suggested: <path d="M6 12.25h4M6.75 14.25h2.5M5.75 10.25C4.5 9.5 3.75 8.25 3.75 6.75a4.25 4.25 0 118.5 0c0 1.5-.75 2.75-2 3.5z" />,
  person: (
    <>
      <circle cx="6" cy="5" r="2.75" />
      <path d="M1.5 13.75c0-2.5 2-4.25 4.5-4.25 1 0 1.75.25 2.5.75M9.25 12l1.75 1.75 3.5-3.75" />
    </>
  ),
  clock: (
    <>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.5V8l2.5 1.75" />
    </>
  ),
};

/** Decorative: a word always sits next to it. x and y place it inside another svg. */
export function Icon({ name, size = 16, x, y, className = '' }: { name: IconName; size?: number; x?: number; y?: number; className?: string }) {
  return (
    <svg
      className={`de-icon ${className}`}
      width={size}
      height={size}
      x={x}
      y={y}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {SHAPES[name]}
    </svg>
  );
}
