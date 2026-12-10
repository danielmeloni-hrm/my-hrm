import { ReactNode } from "react";
import PageHeader from "@/components/ui/PageHeader";

type AppCalendarPageProps = {
  title?: string;
  titleAccent?: string;
  subtitle?: string;
  actions?: ReactNode;
  filters?: ReactNode;
  legend?: ReactNode;
  children: ReactNode;
};

/** Pagina calendario: intestazione comune, barra comandi e griglia in card. */
export default function AppCalendarPage({
  title = "Calendario",
  titleAccent,
  subtitle,
  actions,
  filters,
  legend,
  children,
}: AppCalendarPageProps) {
  return (
    <div className="ui-page is-full">
      <PageHeader title={title} titleAccent={titleAccent} showSearch={false} />

      <section className="ui-card flex flex-col gap-5" aria-label="Calendario">
        <div className="flex flex-wrap items-center gap-3">
          {subtitle && (
            <h2 className="ui-card-title mr-3 first-letter:uppercase">{subtitle}</h2>
          )}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>

        {(filters || legend) && (
          <div className="flex flex-col gap-3 border-t border-[var(--ui-divider)] pt-4 lg:flex-row lg:items-center lg:justify-between">
            {filters && <div className="ui-toolbar">{filters}</div>}
            {legend && (
              <div className="flex flex-wrap items-center gap-4 text-[13px] text-[var(--ui-fg-2)]">
                {legend}
              </div>
            )}
          </div>
        )}

        <div className="min-h-0 overflow-x-auto border-t border-[var(--border-strong)]">{children}</div>
      </section>
    </div>
  );
}
