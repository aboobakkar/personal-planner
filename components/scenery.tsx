const PINES: [x: number, y: number, scale: number][] = [
  [40, 560, 2.1], [112, 585, 1.5], [268, 545, 1], [305, 555, 0.8], [560, 522, 0.95], [592, 530, 0.75],
  [622, 520, 0.65], [1000, 514, 0.9], [1032, 522, 0.7], [1150, 530, 1], [1185, 540, 1.25], [1222, 526, 0.85],
  [1345, 590, 1.6], [1412, 565, 2.2],
];

const CLOUDS: [x: number, y: number, scale: number][] = [[300, 150, 0.8], [945, 255, 0.7], [1090, 110, 0.9], [1290, 300, 1.2]];

const STARS = [
  [90, 80], [210, 190], [360, 60], [470, 230], [590, 120], [655, 290], [705, 45], [870, 150],
  [1010, 60], [1130, 215], [1240, 50], [1385, 170], [530, 30], [925, 320],
];

type Point = [number, number];

/** The summit trail as cubic curves, from the base of the mountain to its peak. */
const TRAIL: [Point, Point, Point, Point][] = [
  [[690, 522], [770, 520], [860, 505], [835, 465]],
  [[835, 465], [808, 430], [730, 440], [752, 398]],
  [[752, 398], [770, 365], [845, 362], [820, 322]],
  [[820, 322], [800, 292], [755, 278], [780, 232]],
];
const TRAIL_PATH = `M${TRAIL[0][0]} ${TRAIL.map(([, a, b, c]) => `C${a} ${b} ${c}`).join(" ")}`;

// Points along the trail with the distance walked to each, so progress moves at an even pace.
const STEPS = TRAIL.flatMap(([p, a, b, c]) =>
  Array.from({ length: 40 }, (_, i): Point => {
    const t = (i + 1) / 40;
    const at = (k: 0 | 1) => (1 - t) ** 3 * p[k] + 3 * (1 - t) ** 2 * t * a[k] + 3 * (1 - t) * t ** 2 * b[k] + t ** 3 * c[k];
    return [at(0), at(1)];
  }),
);
STEPS.unshift(TRAIL[0][0]);
const WALKED = STEPS.reduce<number[]>((all, [x, y], i) => [...all, i ? all[i - 1] + Math.hypot(x - STEPS[i - 1][0], y - STEPS[i - 1][1]) : 0], []);

/** Where on the trail a fraction (0 to 1) of the way up is. */
function onTrail(fraction: number): Point {
  const target = Math.min(Math.max(fraction, 0), 1) * WALKED[WALKED.length - 1];
  const i = WALKED.findIndex((d) => d >= target);
  return STEPS[i === -1 ? STEPS.length - 1 : i].map((v) => Math.round(v * 10) / 10) as Point;
}

const FLAGS = [0.25, 0.5, 0.75, 1].map(onTrail);

/** The whole scene in a 1440 x 900 frame. `scene-peak` marks the mountain with its trail and cabin, `scene-range` the ones behind it. */
function Landscape({ id }: { id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e6b0d6" />
          <stop offset="0.3" stopColor="#efc2da" />
          <stop offset="0.55" stopColor="#fadbd3" />
        </linearGradient>
        <linearGradient id={`${id}-meadow`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b3c596" />
          <stop offset="1" stopColor="#8fa873" />
        </linearGradient>
      </defs>

      <rect y="-300" width="1440" height="1200" fill={`url(#${id}-sky)`} />
      <circle cx="610" cy="345" r="42" fill="#ffeec2" className="scene-range" />
      <circle cx="610" cy="345" r="68" fill="#ffeec2" opacity="0.3" className="scene-range" />
      {CLOUDS.map(([x, y, s]) => (
        <path
          key={x}
          transform={`translate(${x} ${y}) scale(${s})`}
          d="M-52 12a16 16 0 0 1 10-28a26 26 0 0 1 46-10a22 22 0 0 1 32 14a13 13 0 0 1 4 24z"
          fill="#fff"
          opacity="0.7"
        />
      ))}

      {/* far range */}
      <path d="M0 440 L130 300 L220 390 L350 270 L500 450 L640 340 L720 420 L1000 330 L1110 420 L1270 280 L1390 400 L1440 360 V640 H0 Z" fill="#b9a3d0" className="scene-range" />
      <path d="M350 270 L386 312 L366 306 L352 322 L338 303 L318 308 Z M1270 280 L1304 316 L1284 310 L1270 326 L1256 308 L1238 314 Z" fill="#fbf5ff" className="scene-range scene-snow" />
      <g className="scene-peak">
        {/* the summit */}
        <path d="M520 520 L780 230 L1060 520 Z" fill="#a98dc2" />
        <path d="M780 230 L1060 520 H830 L862 380 Z" fill="#8a6fa8" />
        <path d="M780 230 L832 284 L808 280 L794 300 L776 278 L752 294 L732 284 Z" fill="#fdf8ff" />
      </g>
      <path d="M0 520 L150 390 L290 500 L420 395 L580 520 Z M960 520 L1130 385 L1230 470 L1350 370 L1440 440 V520 Z" fill="#9c87bd" className="scene-range" />
      {/* olive foothills */}
      <path d="M0 540 L110 440 L240 540 Z M300 540 L465 420 L640 540 Z M960 540 L1060 450 L1150 540 Z M1180 540 L1340 415 L1440 500 V540 Z" fill="#a3a676" />
      <path d="M110 440 L240 540 H130 Z M465 420 L640 540 H490 Z M1340 415 L1440 500 V540 H1360 Z" fill="#8d915f" />

      {/* meadow and rolling hills */}
      <path d="M0 520 Q240 488 520 516 T1000 506 T1440 510 V900 H0 Z" fill={`url(#${id}-meadow)`} />
      <path d="M0 640 Q260 560 620 650 T1440 620 V900 H0 Z" fill="#96ab74" />
      <path d="M0 740 Q380 650 780 760 T1440 720 V900 H0 Z" fill="#809762" />
      <path d="M0 850 Q300 780 700 860 T1440 820 V900 H0 Z" fill="#6c8251" />

      <g className="scene-peak">
        {/* path winding from the foreground past the cabin and up to the summit */}
        <path d="M640 900 C660 800 850 760 830 680 C815 620 700 610 735 560 C755 535 890 545 894 512" fill="none" stroke="#eadfc4" strokeWidth="18" strokeLinecap="round" opacity="0.75" />
        <path d={TRAIL_PATH} fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeDasharray="0.1 12" />
        {FLAGS.map(([x, y]) => (
          <g key={y} transform={`translate(${x} ${y})`}>
            <path d="M0 0 V-26" stroke="#5b4668" strokeWidth="2.5" />
            <path d="M1 -26 L18 -21 L1 -15 Z" fill="#fff" />
          </g>
        ))}
      </g>

      {PINES.map(([x, y, s]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
          <rect x="-3" y="-2" width="6" height="12" fill="#5d4a3a" />
          <path d="M0 -60 L15 -34 H8 L20 -17 H12 L24 0 H-24 L-12 -17 H-20 L-8 -34 H-15 Z" fill="#46593a" />
        </g>
      ))}

      {/* night falls over everything above this line */}
      <rect y="-300" width="1440" height="1200" fill="#080a26" opacity="0.76" className="hidden dark:inline" />
      <g className="hidden dark:inline">
        {STARS.map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="1.8" fill="#fff" opacity="0.8" />
        ))}
        <path d="M955 90a34 34 0 1 0 30 52a28 28 0 0 1-30-52z" fill="#f7efd0" />
        <circle cx="915" cy="495" r="55" fill="#ffd27a" opacity="0.18" className="scene-peak" />
      </g>

      {/* cabin */}
      <g transform="translate(915 510)" className="scene-peak">
        <rect x="-44" y="-40" width="88" height="46" fill="#c58f86" className="dark:fill-[#6a4a57]" />
        <path d="M-56 -36 L0 -82 L56 -36 Z" fill="#6f3f5c" className="dark:fill-[#3f2440]" />
        <path d="M-56 -36 L0 -82 L14 -70" fill="none" stroke="#fdf2f8" strokeWidth="6" strokeLinejoin="round" />
        <rect x="22" y="-78" width="12" height="22" fill="#7d4f55" />
        <rect x="-30" y="-24" width="18" height="30" rx="2" fill="#5b3a44" />
        <rect x="6" y="-26" width="24" height="18" rx="2" fill="#ffd87f" />
        <path d="M18 -26 V-8 M6 -17 H30" stroke="#8a5a50" strokeWidth="2" />
        <g fill="#fff" opacity="0.45">
          <circle cx="32" cy="-90" r="6" />
          <circle cx="42" cy="-104" r="8" />
          <circle cx="36" cy="-122" r="10" />
        </g>
      </g>
    </>
  );
}

/**
 * Full-viewport landscape behind every page. "slice" crops the edges, so the peak and cabin
 * sit near the middle to stay visible on a phone. Dark mode lays a night tint over the same scene.
 * globals.css leaves only sky and hills on Today, whose header shows the climb.
 */
export function Scenery() {
  return (
    // On phones the scene sits lower, so the summit clears the title, and to the left, so the cabin fits.
    <div className="scene-backdrop pointer-events-none fixed inset-x-0 top-0 -z-10 h-lvh" aria-hidden>
      <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="block size-full overflow-visible max-sm:-translate-x-10 max-sm:translate-y-[8lvh]">
        <Landscape id="scene" />
      </svg>
      <div className="absolute inset-0 bg-(--veil)" />
    </div>
  );
}

/** Today's climb: the hiker is at the foot of the trail at 0% and on the summit at 100%. Fills a positioned parent. */
export function TrailScene({ percent }: { percent: number }) {
  const [x, y] = onTrail(percent / 100);
  return (
    <div className="scene-trail pointer-events-none absolute inset-0 overflow-hidden rounded-3xl" aria-hidden>
      {/* A fixed scale, which keeps the mountain (54% across the scene) in the middle whatever the width. */}
      <svg viewBox="0 0 1440 900" className="absolute bottom-0 left-1/2 w-[950px] max-w-none -translate-x-[54.2%] translate-y-[38%] sm:w-[1065px]">
        <Landscape id="trail" />
        <g style={{ transform: `translate(${x}px, ${y}px)` }} className="transition-transform duration-700 ease-out">
          <g className="dark:brightness-90">
            <ellipse cx="0" cy="1" rx="13" ry="3" fill="#000" opacity="0.18" />
            <path d="M-3 -15 L-6 0 M3 -15 L7 0" stroke="#3b2c48" strokeWidth="5" strokeLinecap="round" />
            <rect x="-13" y="-33" width="9" height="17" rx="4" fill="#6f3f5c" />
            <rect x="-7" y="-34" width="14" height="22" rx="6" fill="#c4487a" />
            <path d="M5 -28 L12 -20" stroke="#c4487a" strokeWidth="4" strokeLinecap="round" />
            <path d="M13 -27 L15 1" stroke="#5b4636" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="0" cy="-41" r="7.5" fill="#f1c7a5" />
            <path d="M-8 -41 A8 8 0 0 1 8 -43 Q0 -41 -8 -41 Z" fill="#3b2c48" />
            <circle cx="-6" cy="-48" r="4" fill="#3b2c48" />
          </g>
          <rect x="-23" y="-79" width="46" height="22" rx="11" fill="#fff" opacity="0.95" />
          <path d="M-4 -58 L0 -53 L4 -58 Z" fill="#fff" opacity="0.95" />
          <text x="0" y="-63.5" textAnchor="middle" fontSize="13" fontWeight="700" fill="#2b2440">
            {percent}%
          </text>
        </g>
      </svg>
    </div>
  );
}
