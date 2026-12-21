interface BrandLogoProps {
  compact?: boolean;
}

export function BrandLogo({ compact = false }: BrandLogoProps) {
  return (
    <div className="flex items-center gap-3 select-none">
      {/* Custom geometric water polo emblem */}
      <svg
        width={compact ? 32 : 48}
        height={compact ? 32 : 48}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M24 3L43 13.5V34.5L24 45L5 34.5V13.5L24 3Z"
          fill="#0B2239"
          stroke="#38BDF8"
          strokeWidth="2.2"
        />
        <circle cx="24" cy="20" r="8.5" fill="#FACC15" stroke="#0F172A" strokeWidth="1.8" />
        <path d="M16 20H32" stroke="#0284C7" strokeWidth="1.6" />
        <path d="M24 11.5C21.5 15 21.5 25 24 28.5" stroke="#0F172A" strokeWidth="1.4" />
        <path d="M24 11.5C26.5 15 26.5 25 24 28.5" stroke="#0F172A" strokeWidth="1.4" />
        <path
          d="M11 32.5C15.2 29.8 19.6 35.2 24 32.5C28.4 29.8 32.8 35.2 37 32.5"
          stroke="#38BDF8"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M14 37C17.4 35 20.7 39 24 37C27.3 35 30.6 39 34 37"
          stroke="#E0F2FE"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>

      <div className="flex flex-col leading-none">
        <span
          className={`font-bold tracking-[0.06em] text-white whitespace-nowrap ${
            compact ? 'text-xl' : 'text-[2.6rem] sm:text-[3.25rem]'
          }`}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          B&amp;B <span className="text-[#38bdf8]">WATERPOLO</span>
        </span>
      </div>
    </div>
  );
}
