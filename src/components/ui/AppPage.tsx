import { ReactNode } from "react";
import PageHeader from "@/components/ui/PageHeader";

type AppPageProps = {
  title?: string;
  /** Segmento finale del titolo in Newsreader corsivo (al massimo uno). */
  titleAccent?: string;
  subtitle?: string;
  /** Mantenuto per compatibilità: il nuovo stile non mostra icone nel titolo. */
  icon?: ReactNode;
  /** Pulsanti a destra dell'intestazione: un solo pulsante primario per pagina. */
  actions?: ReactNode;
  /** Gruppo da mostrare nell'eyebrow, se diverso da quello del menu. */
  eyebrow?: string;
  /** Orario dell'ultimo caricamento dei dati, se la pagina lo conosce. */
  syncedAt?: Date | null;
  showSearch?: boolean;
  children: ReactNode;
  maxWidth?: "full" | "xl" | "2xl" | "4xl" | "7xl";
  className?: string;
};

/**
 * Contenitore delle pagine: larghezza massima 1360px, intestazione comune
 * (eyebrow, titolo, ricerca, azioni) e spaziatura su scala 8.
 * I formati "xl" e "2xl" restano stretti per form e dialoghi.
 */
const widthClass = {
  full: "is-full",
  xl: "is-narrow",
  "2xl": "is-narrow",
  "4xl": "",
  "7xl": "",
};

export default function AppPage({
  title,
  titleAccent,
  subtitle,
  actions,
  eyebrow,
  syncedAt,
  showSearch,
  children,
  maxWidth = "7xl",
  className = "",
}: AppPageProps) {
  return (
    <div className={`ui-page animate-app-fade-in ${widthClass[maxWidth]} ${className}`}>
      {title && (
        <PageHeader
          title={title}
          titleAccent={titleAccent}
          subtitle={subtitle}
          eyebrow={eyebrow}
          syncedAt={syncedAt}
          actions={actions}
          showSearch={showSearch}
        />
      )}

      <div className="min-w-0">{children}</div>
    </div>
  );
}
