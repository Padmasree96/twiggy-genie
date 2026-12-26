import React from 'react';

/**
 * Original Twiggy Genie brand emblem:
 * Combines a refined covered culinary plate/cloche, a curling genie-wisp aroma
 * swirl terminating in a subtle botanical leaf, and a warm burnt-orange spark.
 */
export function BrandMark({ size = 40, variant = 'forest', className = '' }) {
  const isLight = variant === 'light';
  const bg = isLight ? '#FBF7F0' : '#14362B';
  const stroke = isLight ? '#14362B' : '#FBF7F0';
  const accent = '#C85A17';
  const leafFill = isLight ? '#1E5241' : '#3C7A63';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Twiggy Genie logo"
    >
      <rect width="64" height="64" rx="18" fill={bg} />
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        stroke={isLight ? 'rgba(20,54,43,0.12)' : 'rgba(251,247,240,0.14)'}
        strokeWidth="1"
      />
      {/* Plate base */}
      <path
        d="M14 45.5C14 44.6716 14.6716 44 15.5 44H48.5C49.3284 44 50 44.6716 50 45.5C50 46.8807 48.8807 48 47.5 48H16.5C15.1193 48 14 46.8807 14 45.5Z"
        fill={stroke}
      />
      {/* Subtle saucer shadow arc */}
      <path
        d="M21 51.2H43"
        stroke={accent}
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.9"
      />
      {/* Culinary cloche dome */}
      <path
        d="M17.5 41.5C17.5 33.4919 23.9919 27 32 27C40.0081 27 46.5 33.4919 46.5 41.5"
        stroke={stroke}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Dome sheen arc */}
      <path
        d="M23.5 37.5C24.9 34 27.6 31.8 31 31.2"
        stroke={stroke}
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity="0.48"
      />
      {/* Genie magical swirl rising smoothly from the cloche */}
      <path
        d="M32 27C32 22.8 38.2 21.8 37.4 17.5C36.7 13.7 31.3 13.1 28.4 15.8"
        stroke={accent}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Subtle botanical leaf crowning the swirl */}
      <path
        d="M28.2 16C24.2 15.8 21.8 13 21.5 9.8C25.2 9.9 28.2 12.1 28.2 16Z"
        fill={leafFill}
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Spark dot evoking magic */}
      <circle cx="43.5" cy="14.5" r="2.7" fill={accent} />
      <circle cx="19.5" cy="24.5" r="1.5" fill={stroke} opacity="0.65" />
    </svg>
  );
}

export function BrandWordmark({ size = 38, variant = 'forest', subtitle = '' }) {
  return (
    <div className={`brand-lockup brand-lockup-${variant}`}>
      <BrandMark size={size} variant={variant} />
      <div className="brand-copy">
        <span className="brand-name">Twiggy Genie</span>
        {subtitle && <span className="brand-subtitle">{subtitle}</span>}
      </div>
    </div>
  );
}
