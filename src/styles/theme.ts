/**
 * Classi condivise, collegate ai componenti di src/app/hrm-ui.css e ai
 * token di docs/design/tokens.css. Al cambio tema le stesse classi cambiano
 * resa: qui non servono varianti dark: esplicite.
 */
export const theme = {
  colors: {
    appBg: "bg-[var(--bg)]",
    sidebarBg: "bg-[var(--ui-side-bg)]",
    cardBg: "bg-[var(--ui-card)]",
    border: "border-[var(--border)]",
    text: "text-[var(--ui-fg)]",
    muted: "text-[var(--ui-fg-2)]",
    brand: "text-[var(--ui-link)]",
  },

  page: {
    background: "bg-[var(--bg)]",
    padding: "px-4 py-6 md:px-8 md:py-10 lg:px-12",
    text: "text-[var(--ui-fg)]",
  },

  card: {
    base: "ui-card !p-0",
    padded: "ui-card",
    hover: "transition-shadow hover:shadow-[var(--shadow-card-hover)]",
  },

  layout: {
    main: "ui-main",
  },

  button: {
    base: "ui-btn",
    primary: "ui-btn-primary",
    secondary: "ui-btn-ghost",
    danger: "ui-btn-danger",
    ghost: "ui-btn-ghost",
  },

  text: {
    pageTitle: "ui-title",
    sectionTitle: "ui-card-title",
    label: "ui-label",
    muted: "text-sm text-[var(--ui-fg-2)]",
  },
};
