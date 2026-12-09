import React from 'react';

/* SHIELD mark: squared survey plate, descending open-pit bench profile, teal observation point.
   Geometry is generated from the same definition as scripts/build_brand.py; keep both in sync. */
const PLATE = 'M12 10H52V33C52 45.5 43 53.5 32 58C21 53.5 12 45.5 12 33Z';
const PLATE_INNER = 'M17 15H47V33C47 42.5 40 49.5 32 53C24 49.5 17 42.5 17 33Z';
const BENCHES = 'M14 29H23V35H32V41H41V47H50V60H14Z';

let counter = 0;

export function Mark({
  size = 28,
  tone = 'colour',
  className,
}: {
  size?: number;
  tone?: 'colour' | 'mono' | 'reverse';
  className?: string;
}) {
  const id = React.useMemo(() => 'mark-' + ++counter, []);
  const ink = tone === 'reverse' ? '#ffffff' : 'currentColor';
  const accent = tone === 'colour' ? '#006b64' : tone === 'reverse' ? '#6bc4b5' : 'currentColor';
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={id}>
          <path d={PLATE_INNER} />
        </clipPath>
      </defs>
      <path d={PLATE} fill="none" stroke={ink} strokeWidth="4.5" strokeLinejoin="round" />
      <path clipPath={`url(#${id})`} d={BENCHES} fill={ink} />
      <circle cx="42" cy="24" r="4.5" fill={accent} />
    </svg>
  );
}

export function Wordmark({descriptor = true, tone = 'colour', size = 28}: {descriptor?: boolean; tone?: 'colour' | 'mono' | 'reverse'; size?: number}) {
  return (
    <span className={'wordmark' + (tone === 'reverse' ? ' wordmark-reverse' : '')}>
      <Mark size={size} tone={tone} />
      <span className="wordmark-text">
        SHIELD
        {descriptor && <small>Field evidence. Accountable response.</small>}
      </span>
    </span>
  );
}
