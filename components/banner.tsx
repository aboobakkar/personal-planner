const pine = (x: number, y: number, s: number, fill: string) => (
  <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x="-3" y="0" width="6" height="10" fill="#6b5844" />
    <path d="M0 -52 L14 -28 H8 L19 -12 H11 L23 3 H-23 L-11 -12 H-19 L-8 -28 H-14 Z" fill={fill} />
  </g>
);

/** Dreamy mountain landscape. "slice" crops the sides on narrow screens, keeping the cabin in view. */
export function Banner() {
  return (
    <svg viewBox="0 0 800 260" preserveAspectRatio="xMidYMax slice" className="block h-44 w-full sm:h-56 lg:h-64" role="img" aria-label="Mountains, pine trees and a cozy cabin">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b6a3e8" />
          <stop offset="0.55" stopColor="#e3c3e6" />
          <stop offset="1" stopColor="#fbd5dd" />
        </linearGradient>
        <linearGradient id="far" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fa0cf" />
          <stop offset="1" stopColor="#c3c3e6" />
        </linearGradient>
        <linearGradient id="near" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7d86b8" />
          <stop offset="1" stopColor="#a9b9c9" />
        </linearGradient>
        <linearGradient id="meadow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a9c9ae" />
          <stop offset="1" stopColor="#7fa58c" />
        </linearGradient>
      </defs>
      <rect width="800" height="260" fill="url(#sky)" />
      <circle cx="545" cy="70" r="30" fill="#fff4e6" />
      <circle cx="545" cy="70" r="46" fill="#fff4e6" opacity="0.3" />
      <g fill="#fff" opacity="0.6">
        <ellipse cx="240" cy="55" rx="48" ry="11" />
        <ellipse cx="268" cy="47" rx="28" ry="12" />
        <ellipse cx="640" cy="105" rx="52" ry="9" />
      </g>
      <path d="M0 170 L110 90 L190 145 L300 62 L430 165 L540 108 L650 170 L720 120 L800 165 V260 H0 Z" fill="url(#far)" />
      <path d="M300 62 L332 87 L314 83 L304 96 L292 80 L272 84 Z" fill="#f8f5ff" />
      <path d="M0 205 L150 128 L255 192 L385 122 L520 205 L660 140 L800 200 V260 H0 Z" fill="url(#near)" />
      <path d="M385 122 L412 139 L394 137 L385 148 L373 135 L361 137 Z" fill="#f8f5ff" />
      <path d="M0 200 Q180 172 370 204 T800 194 V260 H0 Z" fill="url(#meadow)" />
      {[
        [40, 220, 1], [78, 232, 0.8], [118, 214, 0.7], [205, 222, 0.6], [305, 236, 0.9],
        [505, 228, 1.1], [545, 222, 0.75], [680, 222, 0.9], [722, 236, 1.2], [770, 218, 0.8],
      ].map(([x, y, s], i) => pine(x, y, s, i % 2 ? "#4f7d68" : "#3f6b59"))}
      {/* cabin */}
      <g transform="translate(400 196)">
        <rect x="-30" y="0" width="60" height="34" fill="#a7765f" />
        <path d="M-40 4 L0 -28 L40 4 Z" fill="#6d4c63" />
        <path d="M-40 4 L0 -28 L40 4" fill="none" stroke="#fdf2f8" strokeWidth="4" strokeLinejoin="round" />
        <rect x="14" y="-26" width="9" height="16" fill="#8a6457" />
        <rect x="-6" y="12" width="13" height="22" rx="2" fill="#5b3f44" />
        <rect x="-24" y="9" width="12" height="11" rx="1.5" fill="#ffd98a" />
        <rect x="13" y="9" width="12" height="11" rx="1.5" fill="#ffd98a" />
        <g fill="#fff" opacity="0.65">
          <circle cx="22" cy="-36" r="5" />
          <circle cx="29" cy="-47" r="7" />
          <circle cx="24" cy="-61" r="9" />
        </g>
      </g>
      <path d="M394 230 Q385 246 350 260 H410 Q408 244 407 230 Z" fill="#f4dfd0" opacity="0.8" />
    </svg>
  );
}
