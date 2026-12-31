export function BrandMark({ size = 38 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="60" height="60" rx="14" fill="#B84A27" />
      <rect
        x="5"
        y="5"
        width="54"
        height="54"
        rx="11"
        stroke="#FFFDF9"
        strokeOpacity="0.22"
        strokeWidth="1.5"
      />
      <path
        d="M32 13C23.163 13 16 20.02 16 28.68C16 39.24 29.18 49.68 30.86 50.96C31.53 51.47 32.47 51.47 33.14 50.96C34.82 49.68 48 39.24 48 28.68C48 20.02 40.837 13 32 13Z"
        fill="#FFFDF9"
      />
      <path d="M32 21.5L38.5 28L32 34.5L25.5 28L32 21.5Z" fill="#B84A27" />
      <circle cx="32" cy="28" r="2.7" fill="#FFFDF9" />
      <circle cx="47" cy="17" r="7" fill="#F6F2EA" />
      <circle cx="47" cy="17" r="4.8" fill="#2F5D46" />
    </svg>
  );
}
