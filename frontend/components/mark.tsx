export function Sprout({ size = 35 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="currentColor"
    >
      <path d="M1 21h38c0 9-9 16-19 16S1 30 1 21Zm17.6-3C8 18 4 13 4 5c9 .6 14.6 5 14.6 13Zm2.8 0C21.4 8 28 1 38 1c0 10.4-6.6 17-16.6 17Z" />
      <rect x="11" y="36" rx="1.4" width="18" height="3" />
    </svg>
  );
}
export function Brand() {
  return (
    <span className="brand">
      <Sprout />
      Twiggy<em>Genie</em>
    </span>
  );
}
