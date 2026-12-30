/** Dashboard HTML di Simona mostrate in /overview_progetti (vedi supabase/dashboard_html.sql). */

export const DASHBOARD_NOMI = ['ess', 'sika'] as const
export type DashboardNome = (typeof DASHBOARD_NOMI)[number]

export const DASHBOARD_ETICHETTE: Record<DashboardNome, string> = {
  ess: 'ESS',
  sika: 'Sika',
}

export function isDashboardNome(v: string | null | undefined): v is DashboardNome {
  return Boolean(v) && (DASHBOARD_NOMI as readonly string[]).includes(v as string)
}

/**
 * Permessi della dashboard: gli script girano, i link possono aprire nuove
 * schede, ma la pagina ha un'origine "opaca": non vede la sessione MyHRM,
 * i cookie né il localStorage del sito. Stesso valore per l'iframe e per
 * l'header CSP della risposta.
 */
export const DASHBOARD_SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads'
