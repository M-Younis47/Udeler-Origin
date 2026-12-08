import React from 'react'

/** The Udeler Origin mark, drawn in the theme's own accent and ink so it
 *  follows light and dark mode. Same geometry as resources/icon.svg. */
export const BrandMark: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <svg
    aria-hidden="true"
    width={(size * 560) / 712}
    height={size}
    viewBox="232 156 560 712"
    className="shrink-0"
  >
    <path
      d="M 312 250 V 560 A 200 200 0 0 0 712 560 V 250"
      fill="none"
      stroke="var(--color-accent)"
      strokeWidth="96"
    />
    <path d="M 512 236 V 560" fill="none" stroke="var(--color-ink)" strokeWidth="64" />
    <path
      d="M 418 470 L 512 564 L 606 470"
      fill="none"
      stroke="var(--color-ink)"
      strokeWidth="64"
      strokeLinecap="square"
    />
  </svg>
)
