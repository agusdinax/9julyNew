import { useId } from 'react';
export default function BakeryArt({
  kind = 'bread',
  hero = false,
}: {
  kind?: string;
  hero?: boolean;
}) {
  const artId = useId();
  const pastry = kind === 'Facturas';
  const cake = kind === 'Confitería';
  return (
    <svg
      viewBox="0 0 600 420"
      role="img"
      aria-label={
        cake
          ? 'Ilustración de una tarta artesanal'
          : pastry
            ? 'Ilustración de medialunas'
            : 'Ilustración de panes artesanales'
      }
      className={hero ? 'bakery-art hero-art' : 'bakery-art'}
    >
      <defs>
        <linearGradient id={`bread-${artId}`} x2="0.7" y2="1">
          <stop stopColor="#eebc73" />
          <stop offset=".5" stopColor="#ce883e" />
          <stop offset="1" stopColor="#8e4825" />
        </linearGradient>
        <filter id={`shadow-${artId}`}>
          <feDropShadow dx="0" dy="14" stdDeviation="9" floodColor="#63361c" floodOpacity=".16" />
        </filter>
      </defs>
      <ellipse cx="300" cy="330" rx="218" ry="45" fill="#b68b62" opacity=".15" />
      <g filter={`url(#shadow-${artId})`}>
        {cake ? (
          <>
            <ellipse cx="300" cy="296" rx="172" ry="50" fill="#a76231" />
            <path d="M128 237v53c0 65 344 65 344 0v-53" fill="#d7a660" />
            <ellipse cx="300" cy="239" rx="172" ry="60" fill="#f9e6bd" />
            {[210, 260, 310, 360, 410].map((x, i) => (
              <g key={x} transform={`translate(${x},${220 + (i % 2) * 23})`}>
                <path d="M-21-10Q0-40 21-10Q13 20 0 25Q-13 20-21-10" fill="#a12841" />
                <path d="M-13-20L0-30L13-20L0-17" fill="#556c3d" />
              </g>
            ))}
          </>
        ) : pastry ? (
          <>
            {[0, 1, 2].map((i) => (
              <g
                key={i}
                transform={`translate(${100 + i * 130},${110 + (i % 2) * 65}) rotate(${i * 12 - 12} 80 90)`}
              >
                <path
                  d="M8 126Q-8 31 83 24Q176 35 161 126L125 108Q137 69 83 66Q36 66 43 107Z"
                  fill={`url(#bread-${artId})`}
                  stroke="#ac662d"
                  strokeWidth="3"
                />
                <path
                  d="M58 29L65 70M104 29L99 70M26 50L45 83M143 51L122 85"
                  stroke="#f1cf93"
                  strokeWidth="9"
                />
              </g>
            ))}
          </>
        ) : (
          <>
            <path
              d="M107 245C83 129 169 60 280 89C373 114 405 276 326 309C249 342 118 326 107 245"
              fill={`url(#bread-${artId})`}
            />
            <path
              d="M148 175Q208 114 264 145M149 218Q232 151 293 191M172 263Q248 202 312 243"
              fill="none"
              stroke="#f5d5a1"
              strokeWidth="16"
              strokeLinecap="round"
            />
            <g transform="rotate(-27 400 230)">
              <rect x="335" y="86" width="105" height="270" rx="53" fill={`url(#bread-${artId})`} />
              <path
                d="M359 137L411 162M355 195L417 221M357 253L410 278"
                fill="none"
                stroke="#f5d5a1"
                strokeWidth="12"
                strokeLinecap="round"
              />
            </g>
          </>
        )}
      </g>
      <g fill="#f9e8cb" opacity=".65">
        {[140, 177, 210, 263, 315, 355, 390, 437].map((x, i) => (
          <circle key={x} cx={x} cy={135 + ((i * 37) % 150)} r="2" />
        ))}
      </g>
    </svg>
  );
}
