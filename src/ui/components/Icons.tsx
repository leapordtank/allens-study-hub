// Original thick-ink icon set (inline SVG, currentColor). Drawn for Study Hub.
import type { ReactElement, SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { pressed?: boolean };
const base = (p: P) => ({
  viewBox: '0 0 48 48',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 3.2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false,
  ...p,
});

export const SunIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <circle cx="24" cy="24" r="8.5" fill="var(--mustard)" />
    <path d="M24 5.5v6M24 36.5v6M5.5 24h6M36.5 24h6M11 11l4.2 4.3M32.8 32.7 37 37M11 37l4.2-4.3M32.8 15.3 37 11" />
    <path d="M21 23.5c.6.8 1.5 1.3 3 1.3s2.4-.5 3-1.3" strokeWidth="2.4" />
  </svg>
);

export const BooksIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <path d="M8 39.5h32" />
    <rect x="9" y="12" width="8" height="27" rx="1.5" fill="var(--mint)" />
    <rect x="17" y="8" width="8" height="31" rx="1.5" fill="var(--lavender)" />
    <path d="m28 13.5 7.4-2 6.5 25.3-7.5 2z" fill="var(--mustard)" />
    <path d="M11.5 17h3M19.5 13h3M19.5 33h3" strokeWidth="2.4" />
  </svg>
);

export const SearchIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <circle cx="20.5" cy="20.5" r="11.5" fill="var(--reading-bg)" />
    <path d="m29 29 10.5 10.5" strokeWidth="5" />
    <path d="M15 17.5c1-2.4 3-3.8 5.6-4" strokeWidth="2.4" />
  </svg>
);

export const GearIcon = ({ pressed, ...p }: P): ReactElement => (
  <svg {...base(p)}>
    <g transform={pressed ? 'rotate(22 24 24)' : undefined}>
      <path
        d="M21 6h6l1 5 4 2 4.4-2.8 4.2 4.2L37.8 19l1.7 4 5 1v6l-5 1-1.7 4 2.8 4.6-4.2 4.2L32 41l-4 1.6-1 5h-6l-1-5L16 41l-4.4 2.8-4.2-4.2L10.2 35 8.5 31l-5-1v-6l5-1 1.7-4-2.8-4.6 4.2-4.2L16 13l4-2z"
        transform="scale(.88) translate(3.3 -1)"
        fill={pressed ? 'var(--mustard)' : 'var(--lavender)'}
      />
      <circle cx="24" cy="24" r="6" fill="var(--reading-bg)" />
    </g>
  </svg>
);

export const LearnIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <rect x="8" y="6" width="28" height="36" rx="4" fill="var(--reading-bg)" transform="rotate(-6 22 24)" />
    <path d="M26 12 17 27h8l-3 11 11-16h-8l4-10z" fill="var(--mustard)" />
  </svg>
);

export const BlurtIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <path d="M8 10h32a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H22l-9 8v-8H8a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3z" fill="var(--mint)" />
    <circle cx="16" cy="21.5" r="1.4" fill="currentColor" />
    <circle cx="24" cy="21.5" r="1.4" fill="currentColor" />
    <circle cx="32" cy="21.5" r="1.4" fill="currentColor" />
  </svg>
);

export const ReciteIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <path d="M4 25c5-8 12-12 20-12s15 4 20 12c-5 8-12 12-20 12S9 33 4 25z" fill="var(--reading-bg)" />
    <circle cx="24" cy="25" r="6.5" fill="var(--lavender)" />
    <circle cx="24" cy="25" r="2.4" fill="currentColor" />
    <path d="M5 23c5-9 12-13.5 19-13.5S38 14 43 23" strokeWidth="3.6" />
    <path d="M12 12.5 9.5 9M24 9V5M36 12.5 38.5 9" strokeWidth="2.6" />
  </svg>
);

export const FolderIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <path d="M5 13a3 3 0 0 1 3-3h10l4 4h18a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill="var(--mustard)" />
    <path d="M5 19h38" />
    <path d="M24 24v10M19.5 29.5 24 34l4.5-4.5" strokeWidth="2.8" />
  </svg>
);

export const FloppyIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <path d="M8 6h26l6 6v28a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" fill="var(--lavender)" />
    <rect x="14" y="6" width="17" height="11" fill="var(--reading-bg)" />
    <path d="M26 9v5" />
    <rect x="12" y="25" width="24" height="17" fill="var(--reading-bg)" />
    <path d="M16 31h16M16 36h11" strokeWidth="2.4" />
  </svg>
);

export const ClockIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <circle cx="24" cy="26" r="14" fill="var(--reading-bg)" />
    <path d="M24 18v8l5 4" />
    <path d="M8 13a7 7 0 0 1 9-6M40 13a7 7 0 0 0-9-6" fill="var(--band)" />
    <path d="m13 38-3 4M35 38l3 4" />
  </svg>
);

export const FlameIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <path d="M24 5c2 7 11 11 11 22a11 11 0 0 1-22 0c0-5 2.5-8 5-10 0 4 1.5 6 3.5 6.5C20 18 21 11 24 5z" fill="var(--band)" />
    <path d="M24 40a5 5 0 0 1-5-5c0-3 2.5-4.5 3.5-7 2 2.5 6.5 4 6.5 7a5 5 0 0 1-5 5z" fill="var(--mustard)" strokeWidth="2.6" />
  </svg>
);

export const CheckIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <path d="M9 25.5c3.5 2.6 6.4 5.6 9 9.5 5-10.5 12-18.6 21-24" strokeWidth="5.5" />
  </svg>
);

export const CloseIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <path d="M12 12.5c8 7.5 16 15.5 24 23.5M35.5 12c-8.5 8-15.5 15.5-23.5 24" strokeWidth="4.2" />
  </svg>
);

export const BackIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <path d="M28 10 14 24l14 14" strokeWidth="4.5" />
  </svg>
);

export const ShareIcon = (p: P): ReactElement => (
  <svg {...base(p)}>
    <path d="M24 30V7M16 14.5l8-8 8 8" />
    <path d="M15 20H10v21h28V20h-5" />
  </svg>
);

/** Mastery coins: New = blank, Learning = half, Mastered = star coin. */
export function Coin({ level, ...p }: P & { level: 'new' | 'learning' | 'mastered' }): ReactElement {
  return (
    <svg {...base({ viewBox: '0 0 24 24', strokeWidth: 2, ...p })} className={`coin ${p.className ?? ''}`} role="img" aria-label={level}>
      <circle cx="12" cy="12" r="9.5" fill="var(--reading-bg)" />
      {level === 'learning' && <path d="M12 2.5a9.5 9.5 0 0 1 0 19z" fill="var(--mustard)" />}
      {level === 'mastered' && (
        <>
          <circle cx="12" cy="12" r="9.5" fill="var(--mustard)" />
          <path d="m12 6.2 1.7 3.6 3.9.4-2.9 2.6.8 3.9L12 14.8l-3.5 1.9.8-3.9-2.9-2.6 3.9-.4z" fill="var(--reading-bg)" strokeWidth="1.4" />
        </>
      )}
      <circle cx="12" cy="12" r="6.8" strokeWidth="1" opacity=".5" />
    </svg>
  );
}

/** Study Hub mark: an open book with a little star. */
export function BrandMark(p: P): ReactElement {
  return (
    <svg {...base(p)} viewBox="0 0 48 48">
      <path d="M4 12c7-2 13-1 20 3 7-4 13-5 20-3v26c-7-2-13-1-20 3-7-4-13-5-20-3z" fill="var(--reading-bg)" />
      <path d="M24 15v26" />
      <path d="m33 4 2 4.3 4.6.5-3.4 3.1 1 4.5-4.2-2.4-4.1 2.4.9-4.5-3.4-3.1 4.6-.5z" fill="var(--mustard)" strokeWidth="2.2" />
      <path d="M9 20c3-.6 6-.3 9 1M9 26c3-.6 6-.3 9 1M30 21c3-1.2 6-1.4 9-1M30 27c3-1.2 6-1.4 9-1" strokeWidth="2.2" />
    </svg>
  );
}

/** Original rubber-hose star with pie-cut eyes, for the session-done celebration. */
export function StarBuddy(p: P): ReactElement {
  return (
    <svg viewBox="0 0 120 120" aria-hidden focusable={false} {...p}>
      <g fill="none" stroke="var(--ink)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
        {/* rubber-hose legs and arms */}
        <path d="M48 86c-2 10-6 16-12 20" />
        <path d="M72 86c2 10 6 16 12 20" />
        <path d="M30 105c3-2 7-2 10 0M80 106c3-2 7-2 10 0" strokeWidth="7" />
        <path d="M30 58c-9-2-14-8-16-16" />
        <path d="M90 58c9-2 14-8 16-16" />
        <circle cx="13" cy="39" r="5" fill="var(--reading-bg)" />
        <circle cx="107" cy="39" r="5" fill="var(--reading-bg)" />
        {/* the star */}
        <path
          d="M60 10 72 38l30 2.5-23 19.5 7.5 29L60 73.5 33.5 89l7.5-29-23-19.5 30-2.5z"
          fill="var(--mustard)"
        />
        {/* pie-cut eyes */}
        <path d="M52 44a5.5 7.5 0 1 0 0 15 5.5 7.5 0 1 0 0-15z" fill="var(--ink)" />
        <path d="M68 44a5.5 7.5 0 1 0 0 15 5.5 7.5 0 1 0 0-15z" fill="var(--ink)" />
        <path d="M52 47.5 55 51h-5z" fill="var(--reading-bg)" stroke="none" />
        <path d="M68 47.5 71 51h-5z" fill="var(--reading-bg)" stroke="none" />
        <path d="M51 64c5 5 13 5 18 0" />
      </g>
    </svg>
  );
}
