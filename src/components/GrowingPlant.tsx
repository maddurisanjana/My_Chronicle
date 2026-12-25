import React from 'react';

function clamp(n: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, n));
}

function easeOutCubic(t: number): number {
  const c = clamp(t);
  return 1 - Math.pow(1 - c, 3);
}

export function getPlantStageLabel(progress: number, bloomed: boolean): string {
  const p = bloomed ? 1 : clamp(progress);
  if (p >= 0.99) return 'Fully bloomed';
  if (p >= 0.78) return 'Blooming';
  if (p >= 0.58) return 'Budding';
  if (p >= 0.35) return 'Growing leaves';
  if (p >= 0.14) return 'Sprouting';
  if (p > 0.01) return 'Seed awakening';
  return 'Planted seed';
}

/**
 * Handcrafted botanical SVG that grows smoothly from a seed in a clay pot (0)
 * to a fully bloomed flower (1) based on continuous timer progress.
 */
export function GrowingPlant({
  progress,
  bloomed = false,
  className = '',
}: {
  /** Continuous progress value between 0 and 1 */
  progress: number;
  /** Forces full bloom state (e.g., when timer finishes / alarm rings) */
  bloomed?: boolean;
  className?: string;
}) {
  const p = bloomed ? 1 : clamp(progress);

  // Smooth stage curves
  const stemT = easeOutCubic(clamp((p - 0.03) / 0.74));
  const seedOpacity = clamp(1 - p * 5);

  const leaf1T = easeOutCubic(clamp((p - 0.14) / 0.24));
  const leaf2T = easeOutCubic(clamp((p - 0.34) / 0.24));
  const leaf3T = easeOutCubic(clamp((p - 0.54) / 0.24));

  const sideStemLeftT = easeOutCubic(clamp((p - 0.38) / 0.22));
  const sideStemRightT = easeOutCubic(clamp((p - 0.48) / 0.22));
  const smallLeafLeftT = easeOutCubic(clamp((p - 0.56) / 0.2));
  const smallLeafRightT = easeOutCubic(clamp((p - 0.64) / 0.2));

  const budT = easeOutCubic(clamp((p - 0.68) / 0.18));
  const bloomT = easeOutCubic(clamp((p - 0.8) / 0.2));

  // Main stem path length approx 158
  const mainStemLength = 158;
  const sideLeftLength = 34;
  const sideRightLength = 32;

  return (
    <svg
      viewBox="0 0 240 260"
      className={className}
      role="img"
      aria-label={`Growing plant: ${getPlantStageLabel(p, bloomed)} (${Math.round(p * 100)}%)`}
    >
      <defs>
        <radialGradient id="bloomGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--accent-blush)" stopOpacity="0.32" />
          <stop offset="65%" stopColor="var(--accent-lavender)" stopOpacity="0.12" />
          <stop offset="100%" stopColor="var(--accent-lavender)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="potGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#B8765C" />
          <stop offset="45%" stopColor="#CE8E72" />
          <stop offset="100%" stopColor="#9E624A" />
        </linearGradient>
        <linearGradient id="potRimGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#C48267" />
          <stop offset="50%" stopColor="#D99B7F" />
          <stop offset="100%" stopColor="#A96A51" />
        </linearGradient>
      </defs>

      {/* Soft bloom halo as the flower opens */}
      {bloomT > 0.02 && (
        <circle
          cx="120"
          cy="68"
          r={24 + bloomT * 34}
          fill="url(#bloomGlow)"
          style={{
            opacity: bloomT,
            transition: 'opacity 600ms ease, r 600ms ease',
          }}
        />
      )}

      {/* Subtle spark dots when fully bloomed */}
      {p >= 0.96 && (
        <g fill="var(--accent-amber)" opacity={clamp((p - 0.96) / 0.04)}>
          <circle cx="76" cy="48" r="2.2" className="animate-pulse" />
          <circle cx="164" cy="54" r="2.4" className="animate-pulse" />
          <circle cx="120" cy="22" r="2" className="animate-pulse" />
          <circle cx="88" cy="88" r="1.6" />
          <circle cx="152" cy="84" r="1.6" />
        </g>
      )}

      {/* Ground shadow under pot */}
      <ellipse cx="120" cy="240" rx="52" ry="6" fill="var(--ink-primary)" opacity="0.08" />

      {/* Soil mound behind rim (where stem emerges) */}
      <ellipse cx="120" cy="196" rx="41" ry="9" fill="#4A3A33" />

      {/* Seed resting gently in the soil at the start */}
      {seedOpacity > 0.02 && (
        <g opacity={seedOpacity} transform="translate(120, 193)">
          <ellipse cx="0" cy="0" rx="6" ry="4" fill="#C9A276" transform="rotate(-14)" />
          <path d="M -2 -1 Q 1 -3 4 -1" stroke="#8C6A47" strokeWidth="1" fill="none" />
        </g>
      )}

      {/* Growing plant group */}
      <g>
        {/* Main stem */}
        <path
          d="M 120 196 C 120 165, 113 142, 120 112 C 125 92, 120 80, 120 68"
          fill="none"
          stroke="var(--accent-sage)"
          strokeWidth={4.5 + stemT * 1.5}
          strokeLinecap="round"
          strokeDasharray={mainStemLength}
          strokeDashoffset={mainStemLength * (1 - stemT)}
          style={{ transition: 'stroke-dashoffset 500ms ease-out' }}
        />

        {/* Lower left & right side branches */}
        <path
          d="M 118 148 Q 100 138 89 124"
          fill="none"
          stroke="var(--accent-sage)"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeDasharray={sideLeftLength}
          strokeDashoffset={sideLeftLength * (1 - sideStemLeftT)}
          style={{ transition: 'stroke-dashoffset 500ms ease-out' }}
        />
        <path
          d="M 120 132 Q 139 124 149 110"
          fill="none"
          stroke="var(--accent-sage)"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeDasharray={sideRightLength}
          strokeDashoffset={sideRightLength * (1 - sideStemRightT)}
          style={{ transition: 'stroke-dashoffset 500ms ease-out' }}
        />

        {/* Pair 1: Lower sprout leaves */}
        <g
          transform={`translate(118, 174) scale(${leaf1T})`}
          style={{ transition: 'transform 500ms ease-out', opacity: leaf1T > 0.02 ? 1 : 0 }}
        >
          <path
            d="M 0 0 C -18 -4, -30 -18, -26 -28 C -14 -28, -2 -16, 0 0 Z"
            fill="#6E947F"
          />
          <path d="M 0 0 Q -12 -14 -22 -24" stroke="#4F705E" strokeWidth="1.2" fill="none" opacity="0.55" />
        </g>
        <g
          transform={`translate(119, 170) scale(${leaf1T})`}
          style={{ transition: 'transform 500ms ease-out', opacity: leaf1T > 0.02 ? 1 : 0 }}
        >
          <path
            d="M 0 0 C 18 -4, 30 -17, 27 -27 C 15 -27, 3 -16, 0 0 Z"
            fill="#5C7D6C"
          />
          <path d="M 0 0 Q 12 -13 23 -23" stroke="#3F5C4D" strokeWidth="1.2" fill="none" opacity="0.55" />
        </g>

        {/* Pair 2: Lush mid leaves */}
        <g
          transform={`translate(117, 146) scale(${leaf2T})`}
          style={{ transition: 'transform 500ms ease-out', opacity: leaf2T > 0.02 ? 1 : 0 }}
        >
          <path
            d="M 0 0 C -22 -2, -40 -14, -38 -27 C -22 -30, -6 -16, 0 0 Z"
            fill="#5C7D6C"
          />
          <path d="M 0 0 Q -17 -13 -32 -22" stroke="#3E5A4C" strokeWidth="1.2" fill="none" opacity="0.5" />
        </g>
        <g
          transform={`translate(120, 140) scale(${leaf2T})`}
          style={{ transition: 'transform 500ms ease-out', opacity: leaf2T > 0.02 ? 1 : 0 }}
        >
          <path
            d="M 0 0 C 22 -2, 39 -14, 37 -27 C 21 -30, 6 -16, 0 0 Z"
            fill="#6E947F"
          />
          <path d="M 0 0 Q 17 -13 31 -22" stroke="#4F705E" strokeWidth="1.2" fill="none" opacity="0.5" />
        </g>

        {/* Branch tip tiny leaves */}
        <g
          transform={`translate(89, 124) scale(${smallLeafLeftT})`}
          style={{ transition: 'transform 500ms ease-out', opacity: smallLeafLeftT > 0.02 ? 1 : 0 }}
        >
          <path d="M 0 0 C -12 -8, -14 -20, -4 -22 C 2 -14, 2 -6, 0 0 Z" fill="#7EA690" />
        </g>
        <g
          transform={`translate(149, 110) scale(${smallLeafRightT})`}
          style={{ transition: 'transform 500ms ease-out', opacity: smallLeafRightT > 0.02 ? 1 : 0 }}
        >
          <path d="M 0 0 C 12 -8, 14 -20, 4 -22 C -2 -14, -2 -6, 0 0 Z" fill="#7EA690" />
        </g>

        {/* Pair 3: Delicate upper leaves framing the flower */}
        <g
          transform={`translate(119, 108) scale(${leaf3T})`}
          style={{ transition: 'transform 500ms ease-out', opacity: leaf3T > 0.02 ? 1 : 0 }}
        >
          <path d="M 0 0 C -16 -2, -28 -14, -24 -25 C -12 -24, -2 -12, 0 0 Z" fill="#7EA690" />
        </g>
        <g
          transform={`translate(121, 104) scale(${leaf3T})`}
          style={{ transition: 'transform 500ms ease-out', opacity: leaf3T > 0.02 ? 1 : 0 }}
        >
          <path d="M 0 0 C 16 -2, 28 -14, 24 -25 C 12 -24, 2 -12, 0 0 Z" fill="#6E947F" />
        </g>

        {/* Calyx / bud base */}
        {budT > 0.02 && (
          <g
            transform={`translate(120, 74) scale(${budT})`}
            style={{ transition: 'transform 500ms ease-out' }}
          >
            <path d="M 0 4 C -9 0, -12 -8, -8 -14 C -3 -8, 0 -4, 0 4 Z" fill="#5C7D6C" />
            <path d="M 0 4 C 9 0, 12 -8, 8 -14 C 3 -8, 0 -4, 0 4 Z" fill="#4F705E" />
            {/* Closed bud before petals unfold */}
            {bloomT < 0.7 && (
              <ellipse
                cx="0"
                cy="-8"
                rx={5.5 + bloomT * 3}
                ry={9 + bloomT * 2}
                fill="var(--accent-blush)"
                opacity={clamp(1 - bloomT * 1.1)}
              />
            )}
          </g>
        )}

        {/* Full blooming flower petals */}
        {bloomT > 0.02 && (
          <g
            transform={`translate(120, 64) scale(${0.35 + bloomT * 0.65})`}
            style={{ opacity: bloomT, transition: 'transform 550ms ease-out, opacity 450ms ease-out' }}
          >
            {/* Outer petals (soft lavender) */}
            {[0, 60, 120, 180, 240, 300].map((angle) => (
              <g key={`outer-${angle}`} transform={`rotate(${angle})`}>
                <ellipse
                  cx="0"
                  cy={-18 * bloomT}
                  rx="11"
                  ry="18"
                  fill="var(--accent-lavender)"
                  opacity="0.82"
                />
              </g>
            ))}

            {/* Inner petals (warm blush) */}
            {[30, 90, 150, 210, 270, 330].map((angle) => (
              <g key={`inner-${angle}`} transform={`rotate(${angle})`}>
                <ellipse
                  cx="0"
                  cy={-13 * bloomT}
                  rx="8.5"
                  ry="14"
                  fill="var(--accent-blush)"
                  opacity="0.92"
                />
              </g>
            ))}

            {/* Warm golden center */}
            <circle cx="0" cy="0" r={8.5} fill="#E6BE72" />
            <circle cx="-2.2" cy="-2.2" r={2.2} fill="#F8E4B4" opacity="0.85" />
            <circle cx="2.6" cy="2" r={1.6} fill="#C89648" opacity="0.6" />
          </g>
        )}
      </g>

      {/* Terracotta pot body */}
      <path d="M 80 198 L 160 198 L 151 238 C 150 241, 147 242, 144 242 L 96 242 C 93 242, 90 241, 89 238 Z" fill="url(#potGrad)" />
      {/* Subtle pot sheen stripe */}
      <path d="M 96 202 L 103 239" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.13" />
      {/* Pot rim */}
      <rect x="74" y="191" width="92" height="10" rx="5" fill="url(#potRimGrad)" />
      {/* Inner rim shadow for depth */}
      <rect x="80" y="201" width="80" height="3" fill="#6E3F2E" opacity="0.28" />
    </svg>
  );
}
