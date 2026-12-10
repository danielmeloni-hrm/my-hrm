import { HTMLAttributes } from "react";

type AppCardProps = HTMLAttributes<HTMLDivElement> & {
  padded?: boolean;
};

/** Card del design system: sfondo card, bordo 1px, raggio 8px, padding 24px. */
export default function AppCard({
  padded = true,
  className = "",
  children,
  ...props
}: AppCardProps) {
  return (
    <div
      className={`ui-card ${padded ? "" : "!p-0"} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
