interface LogoProps {
  size?: number
  className?: string
}

export function Logo({ size = 32, className = '' }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Shield body — left side solid, right side fragmented (phantom) */}
      <path
        d="M60 8L16 28v32c0 28 44 52 44 52"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Right side — dashed to suggest invisibility */}
      <path
        d="M60 8l44 20v32"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="10 6"
      />
      {/* Right lower curve — dissolving */}
      <path
        d="M104 60c0 14-10 28-22 38"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray="6 8"
        opacity="0.6"
      />
      <path
        d="M82 98c-8 6-16 10-22 14"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray="4 10"
        opacity="0.3"
      />

      {/* Lock body — centered, represents the "lien" (financial claim) */}
      <rect
        x="42"
        y="54"
        width="36"
        height="28"
        rx="4"
        stroke="currentColor"
        strokeWidth="4.5"
      />
      {/* Lock shackle */}
      <path
        d="M50 54V44a10 10 0 0 1 20 0v10"
        stroke="currentColor"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      {/* Keyhole — vertical line, the "phantom" access */}
      <line
        x1="60"
        y1="64"
        x2="60"
        y2="74"
        stroke="currentColor"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <circle
        cx="60"
        cy="64"
        r="3"
        fill="currentColor"
      />

      {/* Dissolving particles — right side scatter effect */}
      <circle cx="108" cy="42" r="1.5" fill="currentColor" opacity="0.5" />
      <circle cx="112" cy="50" r="1" fill="currentColor" opacity="0.35" />
      <circle cx="106" cy="56" r="1.8" fill="currentColor" opacity="0.25" />
      <circle cx="110" cy="64" r="1.2" fill="currentColor" opacity="0.2" />
      <circle cx="104" cy="72" r="1" fill="currentColor" opacity="0.15" />
      <circle cx="96" cy="88" r="1.5" fill="currentColor" opacity="0.15" />
      <circle cx="90" cy="96" r="1" fill="currentColor" opacity="0.1" />
    </svg>
  )
}

export function LogoMark({ size = 20, className = '' }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path
        d="M60 8L16 28v32c0 28 44 52 44 52"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M60 8l44 20v32"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="10 6"
      />
      <path
        d="M104 60c0 14-10 28-22 38"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray="6 8"
        opacity="0.5"
      />
      <path
        d="M82 98c-8 6-16 10-22 14"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray="4 10"
        opacity="0.25"
      />
      <rect x="42" y="54" width="36" height="28" rx="4" stroke="currentColor" strokeWidth="5" />
      <path d="M50 54V44a10 10 0 0 1 20 0v10" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      <line x1="60" y1="64" x2="60" y2="74" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      <circle cx="60" cy="64" r="3.5" fill="currentColor" />
    </svg>
  )
}
