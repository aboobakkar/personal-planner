const PINES: [x: number, y: number, scale: number][] = [
  [40, 560, 2.1], [112, 585, 1.5], [268, 545, 1], [305, 555, 0.8], [560, 522, 0.95], [592, 530, 0.75],
  [622, 520, 0.65], [942, 514, 0.9], [972, 522, 0.7], [1150, 530, 1], [1185, 540, 1.25], [1222, 526, 0.85],
  [1345, 590, 1.6], [1412, 565, 2.2],
];

const CLOUDS: [x: number, y: number, scale: number][] = [[300, 150, 0.8], [945, 255, 0.7], [1090, 110, 0.9], [1290, 300, 1.2]];

const STARS = [
  [90, 80], [210, 190], [360, 60], [470, 230], [590, 120], [655, 290], [705, 45], [870, 150],
  [1010, 60], [1130, 215], [1240, 50], [1385, 170], [530, 30], [925, 320],
];

const FLAGS = [[842, 446], [752, 372], [812, 306], [780, 232]];

/**
 * Full-viewport mountain landscape behind every page. "slice" crops the edges, so the peak and cabin
 * sit near the middle to stay visible on a phone. Dark mode lays a night tint over the same scene.
 */
export function Scenery() {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-lvh" aria-hidden>
      <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="block size-full">
        <defs>
          <linearGradient id="scene-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e6b0d6" />
            <stop offset="0.3" stopColor="#efc2da" />
            <stop offset="0.55" stopColor="#fadbd3" />
          </linearGradient>
          <linearGradient id="scene-meadow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#b3c596" />
            <stop offset="1" stopColor="#8fa873" />
          </linearGradient>
        </defs>

        <rect width="1440" height="900" fill="url(#scene-sky)" />
        <circle cx="610" cy="345" r="42" fill="#ffeec2" />
        <circle cx="610" cy="345" r="68" fill="#ffeec2" opacity="0.3" />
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
        <path d="M0 440 L130 300 L220 390 L350 270 L500 450 L640 340 L720 420 L1000 330 L1110 420 L1270 280 L1390 400 L1440 360 V640 H0 Z" fill="#b9a3d0" />
        <path d="M350 270 L386 312 L366 306 L352 322 L338 303 L318 308 Z M1270 280 L1304 316 L1284 310 L1270 326 L1256 308 L1238 314 Z" fill="#fbf5ff" />
        {/* the summit */}
        <path d="M520 520 L780 230 L1060 520 Z" fill="#a98dc2" />
        <path d="M780 230 L1060 520 H830 L862 380 Z" fill="#8a6fa8" />
        <path d="M780 230 L832 284 L808 280 L794 300 L776 278 L752 294 L732 284 Z" fill="#fdf8ff" />
        <path d="M0 520 L150 390 L290 500 L420 395 L580 520 Z M960 520 L1130 385 L1230 470 L1350 370 L1440 440 V520 Z" fill="#9c87bd" />
        {/* olive foothills */}
        <path d="M0 540 L110 440 L240 540 Z M300 540 L465 420 L640 540 Z M960 540 L1060 450 L1150 540 Z M1180 540 L1340 415 L1440 500 V540 Z" fill="#a3a676" />
        <path d="M110 440 L240 540 H130 Z M465 420 L640 540 H490 Z M1340 415 L1440 500 V540 H1360 Z" fill="#8d915f" />

        {/* meadow and rolling hills */}
        <path d="M0 520 Q240 488 520 516 T1000 506 T1440 510 V900 H0 Z" fill="url(#scene-meadow)" />
        <path d="M0 640 Q260 560 620 650 T1440 620 V900 H0 Z" fill="#96ab74" />
        <path d="M0 740 Q380 650 780 760 T1440 720 V900 H0 Z" fill="#809762" />
        <path d="M0 850 Q300 780 700 860 T1440 820 V900 H0 Z" fill="#6c8251" />

        {/* path winding from the foreground past the cabin and up to the summit */}
        <path d="M640 900 C660 800 850 760 830 680 C815 620 700 610 735 560 C755 535 850 540 860 508" fill="none" stroke="#eadfc4" strokeWidth="18" strokeLinecap="round" opacity="0.75" />
        <path d="M735 560 C760 500 880 490 842 446 C810 410 735 405 752 372 C768 345 830 335 812 306 C795 280 760 270 780 232" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeDasharray="0.1 12" />
        {FLAGS.map(([x, y]) => (
          <g key={y} transform={`translate(${x} ${y})`}>
            <path d="M0 0 V-26" stroke="#5b4668" strokeWidth="2.5" />
            <path d="M1 -26 L18 -21 L1 -15 Z" fill="#fff" />
          </g>
        ))}

        {PINES.map(([x, y, s]) => (
          <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
            <rect x="-3" y="-2" width="6" height="12" fill="#5d4a3a" />
            <path d="M0 -60 L15 -34 H8 L20 -17 H12 L24 0 H-24 L-12 -17 H-20 L-8 -34 H-15 Z" fill="#46593a" />
          </g>
        ))}

        {/* night falls over everything above this line */}
        <rect width="1440" height="900" fill="#080a26" opacity="0.76" className="hidden dark:inline" />
        <g className="hidden dark:inline">
          {STARS.map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="1.8" fill="#fff" opacity="0.8" />
          ))}
          <path d="M955 90a34 34 0 1 0 30 52a28 28 0 0 1-30-52z" fill="#f7efd0" />
          <circle cx="880" cy="495" r="55" fill="#ffd27a" opacity="0.18" />
        </g>

        {/* cabin */}
        <g transform="translate(880 510)">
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
      </svg>
    </div>
  );
}
