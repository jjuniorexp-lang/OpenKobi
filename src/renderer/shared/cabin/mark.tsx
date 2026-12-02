/** Marca da Cabin: uma cabana com a janela acesa (desenho próprio, sem nada do mascote antigo). */
export function CabinMark({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Cabin">
      <defs>
        <linearGradient id="cabin-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3a2a1f" />
          <stop offset="1" stopColor="#1c1410" />
        </linearGradient>
        <radialGradient id="cabin-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffd28a" />
          <stop offset="1" stopColor="#f2a24a" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#cabin-bg)" />
      <rect x="2.5" y="2.5" width="59" height="59" rx="17.5" fill="none" stroke="#5a4433" />
      {/* telhado */}
      <path
        d="M14 31 L32 16 L50 31"
        fill="none"
        stroke="#f5ede4"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* paredes */}
      <path
        d="M19 29 V46 a2 2 0 0 0 2 2 H43 a2 2 0 0 0 2 -2 V29"
        fill="none"
        stroke="#f5ede4"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {/* janela acesa */}
      <rect x="27" y="33" width="10" height="9" rx="2" fill="url(#cabin-glow)" />
    </svg>
  );
}
