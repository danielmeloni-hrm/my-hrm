import { ButtonHTMLAttributes } from "react";

type AppButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /**
   * primary: pillola miele (uno per pagina) · secondary: contorno cobalto
   * (miele sullo scuro) · ink: pieno cobalto · danger: contorno rosso, solo
   * per Elimina · ghost: alias di secondary.
   */
  variant?: "primary" | "secondary" | "ink" | "danger" | "ghost";
  /** Aggiunge la freccia "→" in Newsreader corsivo. */
  arrow?: boolean;
};

const VARIANTI = {
  primary: "ui-btn-primary",
  secondary: "ui-btn-ghost",
  ghost: "ui-btn-ghost",
  ink: "ui-btn-ink",
  danger: "ui-btn-danger",
};

export default function AppButton({
  variant = "primary",
  arrow = false,
  className = "",
  type = "button",
  children,
  ...props
}: AppButtonProps) {
  return (
    <button
      type={type}
      className={`ui-btn ${VARIANTI[variant]} ${className}`}
      {...props}
    >
      {children}
      {arrow && (
        <span className="arr" aria-hidden="true">
          →
        </span>
      )}
    </button>
  );
}
