/**
 * A drawn night-time street map with glowing report pins.
 * It is only a background, so it is hidden from screen readers. No image file is needed.
 */
const MINOR_STREETS = Array.from({ length: 24 }, (_, i) => -300 + i * 92 + (i % 3) * 9)
const CROSS_STREETS = Array.from({ length: 16 }, (_, i) => -200 + i * 104 - (i % 4) * 11)

const PINS = [
  { x: 1090, y: 250, color: '#3fd69a', r: 12 },
  { x: 1310, y: 470, color: '#5aa6ff', r: 10 },
  { x: 900, y: 560, color: '#f5b544', r: 9 },
  { x: 1180, y: 690, color: '#3fd69a', r: 8 },
  { x: 1450, y: 210, color: '#f5b544', r: 8 },
  { x: 760, y: 190, color: '#5aa6ff', r: 7 },
]

export function CityMap({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id="cm-glow" cx="72%" cy="45%" r="60%">
          <stop offset="0%" stopColor="#1c3f64" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#07121f" stopOpacity="1" />
        </radialGradient>
        <filter id="cm-blur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>

      <rect width="1600" height="900" fill="url(#cm-glow)" />

      {/* city blocks and a park */}
      <g transform="rotate(-14 800 450)">
        <rect x="520" y="300" width="260" height="170" rx="10" fill="#14614a" opacity="0.35" />
        {/* streets */}
        <g stroke="#5aa6ff" strokeOpacity="0.16" strokeWidth="2">
          {MINOR_STREETS.map((x) => (
            <line key={`v${x}`} x1={x} y1={-300} x2={x} y2={1300} />
          ))}
          {CROSS_STREETS.map((y) => (
            <line key={`h${y}`} x1={-300} y1={y} x2={2000} y2={y} />
          ))}
        </g>
        {/* main roads */}
        <g stroke="#8ec1ff" strokeOpacity="0.32" strokeWidth="6" strokeLinecap="round">
          <line x1={-300} y1={410} x2={2000} y2={410} />
          <line x1={1008} y1={-300} x2={1008} y2={1300} />
        </g>
      </g>

      {/* river */}
      <path
        d="M -50 780 C 300 700, 450 880, 800 800 S 1300 650, 1700 740"
        fill="none"
        stroke="#0d9488"
        strokeOpacity="0.28"
        strokeWidth="46"
        strokeLinecap="round"
      />

      {/* diagonal avenue */}
      <path d="M 300 -20 L 1500 920" stroke="#8ec1ff" strokeOpacity="0.2" strokeWidth="5" />

      {/* report pins: soft glow, ring, dot */}
      {PINS.map((p) => (
        <g key={`${p.x}-${p.y}`}>
          <circle cx={p.x} cy={p.y} r={p.r * 4} fill={p.color} opacity="0.35" filter="url(#cm-blur)" />
          <circle cx={p.x} cy={p.y} r={p.r * 2} fill="none" stroke={p.color} strokeOpacity="0.55" strokeWidth="2" />
          <circle cx={p.x} cy={p.y} r={p.r} fill={p.color} />
          <circle cx={p.x} cy={p.y} r={p.r * 0.4} fill="#07121f" opacity="0.7" />
        </g>
      ))}
    </svg>
  )
}
