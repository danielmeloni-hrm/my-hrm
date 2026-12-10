/** Icona dell'AI: cerchio con "ai" dentro, nel colore del testo. */
export default function AiIcon({
  size = 14,
  className = '',
}: {
  size?: number
  className?: string
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
      style={{ userSelect: 'none', pointerEvents: 'none' }}
    >
      <circle cx="8" cy="8" r="7.25" stroke="currentColor" strokeWidth="1.5" />
      <text
        x="8"
        y="8.4"
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize="7.5"
        fontWeight="600"
        fontFamily="var(--font-sans), system-ui, sans-serif"
        fill="currentColor"
      >
        ai
      </text>
    </svg>
  )
}
