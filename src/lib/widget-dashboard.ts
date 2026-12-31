/**
 * Dashboard personale dei widget (/dashboard_widget): schede, aree con
 * griglia a 12 colonne e widget del catalogo. Salvata per utente nella
 * tabella user_widget_dashboard (supabase/widget_dashboard.sql).
 * Modulo senza dipendenze dal browser: valida anche ciò che arriva dal DB.
 */

export const COLONNE = 12
export const LARGHEZZA_MIN = 2
/** Altezza della card in px; 0 = automatica (quella del contenuto). */
export const ALTEZZA_MIN = 160
export const ALTEZZA_MAX = 1400
export const ALTEZZA_AUTO = 0
export const ALTEZZA_PREDEFINITA = 380
/** Vecchie altezze a livelli (1-4), convertite in px. */
const ALTEZZE_LIVELLI = [0, 260, 380, 520, 680]
export const MAX_SCHEDE = 12
export const MAX_AREE = 20
export const MAX_WIDGET_PER_AREA = 30
export const MAX_NOME = 40

export type WidgetInArea = {
  key: string
  /** id del catalogo: "monitor_job", "blocco:<nome>"… */
  widget: string
  /** Colonne su 12 (2-12). */
  larghezza: number
  /** Px, oppure 0 = automatica. */
  altezza: number
}

export type Area = { id: string; titolo: string; widget: WidgetInArea[] }
export type Scheda = { id: string; nome: string; aree: Area[] }
export type ConfigDashboard = { schede: Scheda[] }

export const nuovoId = (prefisso: string) => `${prefisso}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

const ID_WIDGET = /^(monitor_job|stato_sistema|prossime_scadenze|link_rapidi|blocco:[a-z0-9][a-z0-9-]{1,59})$/

const testo = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)

const idValido = (v: unknown, prefisso: string) => {
  const s = String(v ?? '').replace(/[^a-z0-9-]/gi, '').slice(0, 40)
  return s || nuovoId(prefisso)
}

export function larghezzaValida(n: unknown) {
  const v = Math.round(typeof n === 'number' ? n : Number(n))
  return Number.isFinite(v) ? Math.min(COLONNE, Math.max(LARGHEZZA_MIN, v)) : 6
}

export function altezzaValida(n: unknown) {
  const v = Math.round(typeof n === 'number' ? n : Number(n))
  if (!Number.isFinite(v)) return ALTEZZA_PREDEFINITA
  if (v === ALTEZZA_AUTO) return ALTEZZA_AUTO
  if (v >= 1 && v <= 4) return ALTEZZE_LIVELLI[v]
  return Math.min(ALTEZZA_MAX, Math.max(ALTEZZA_MIN, v))
}

export function configIniziale(): ConfigDashboard {
  return {
    schede: [
      {
        id: 'principale',
        nome: 'Principale',
        aree: [
          {
            id: 'monitoraggio',
            titolo: 'Monitoraggio',
            widget: [
              { key: nuovoId('w'), widget: 'monitor_job', larghezza: 8, altezza: ALTEZZA_PREDEFINITA },
              { key: nuovoId('w'), widget: 'stato_sistema', larghezza: 4, altezza: ALTEZZA_PREDEFINITA },
            ],
          },
        ],
      },
    ],
  }
}

/**
 * Configurazione valida o null. Id doppi, widget sconosciuti e misure fuori
 * scala vengono corretti. Con `mentreScrivi` i nomi non vengono ripuliti
 * (spazi finali, campo vuoto): serve mentre l'utente li sta digitando.
 */
export function normalizzaConfig(raw: unknown, mentreScrivi = false): ConfigDashboard | null {
  const nome = (v: unknown, riserva: string) =>
    mentreScrivi ? String(v ?? '').slice(0, MAX_NOME) : testo(v, MAX_NOME) || riserva
  if (!raw || typeof raw !== 'object') return null
  const schedeGrezze = (raw as { schede?: unknown }).schede
  if (!Array.isArray(schedeGrezze)) return null

  const idVisti = new Set<string>()
  const unico = (id: string, prefisso: string) => {
    let finale = id
    while (idVisti.has(finale)) finale = nuovoId(prefisso)
    idVisti.add(finale)
    return finale
  }

  const schede: Scheda[] = []
  for (const s of schedeGrezze.slice(0, MAX_SCHEDE)) {
    if (!s || typeof s !== 'object') continue
    const ss = s as Record<string, unknown>
    const aree: Area[] = []
    for (const a of (Array.isArray(ss.aree) ? ss.aree : []).slice(0, MAX_AREE)) {
      if (!a || typeof a !== 'object') continue
      const aa = a as Record<string, unknown>
      const widget: WidgetInArea[] = []
      for (const w of (Array.isArray(aa.widget) ? aa.widget : []).slice(0, MAX_WIDGET_PER_AREA)) {
        if (!w || typeof w !== 'object') continue
        const ww = w as Record<string, unknown>
        if (typeof ww.widget !== 'string' || !ID_WIDGET.test(ww.widget)) continue
        widget.push({
          key: unico(idValido(ww.key, 'w'), 'w'),
          widget: ww.widget,
          larghezza: larghezzaValida(ww.larghezza),
          altezza: altezzaValida(ww.altezza),
        })
      }
      aree.push({ id: unico(idValido(aa.id, 'a'), 'a'), titolo: nome(aa.titolo, 'Area'), widget })
    }
    schede.push({ id: unico(idValido(ss.id, 's'), 's'), nome: nome(ss.nome, 'Dashboard'), aree })
  }
  return { schede }
}
