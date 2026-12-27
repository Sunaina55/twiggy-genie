type GenieLogoProps = {
  size?: number;
  showWordmark?: boolean;
  className?: string;
};

export function GenieLogo({
  size = 34,
  showWordmark = true,
  className = "",
}: GenieLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="40" height="40" rx="12" fill="#E85D32" />
        {/* Original chef-genie mark: cloche/chef hat crown + genie swirl base + sparkle */}
        <path
          d="M12 20.5C10.3 20.5 9 19.1 9 17.4C9 15.8 10.2 14.5 11.8 14.3C12.3 11.5 14.8 9.5 17.8 9.5C18.6 9.5 19.4 9.7 20 10C20.6 9.7 21.4 9.5 22.2 9.5C25.2 9.5 27.7 11.5 28.2 14.3C29.8 14.5 31 15.8 31 17.4C31 19.1 29.7 20.5 28 20.5H12Z"
          fill="#FFF9F2"
        />
        <path
          d="M13 23H27C26.7 26.8 23.8 29.5 20 29.5C18.2 29.5 17.1 30.2 16.4 31.3C15.9 29.5 16.5 27.8 17.8 26.7C15 26.2 13.2 24.8 13 23Z"
          fill="#FFF9F2"
        />
        <circle cx="29.5" cy="10.5" r="2" fill="#FFF9F2" />
      </svg>
      {showWordmark && (
        <span className="font-display text-[20px] font-semibold tracking-tight text-[#252321] leading-none">
          Twiggy <span className="text-[#E85D32] italic">Genie</span>
        </span>
      )}
    </span>
  );
}
