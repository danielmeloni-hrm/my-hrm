# Widget di MyHRM: come funzionano e come aggiungerne uno

Questa guida serve a chi costruisce un widget nuovo, anche facendolo scrivere a un'AI: incollale questo file insieme alla richiesta.

## Dove compaiono i widget

- **Impostazioni › Widget** (`/settings/widget`): il catalogo, una card per widget con anteprima al passaggio del mouse, **Metti in Home** e aggiunta alla dashboard.
- **Dashboard** (menu Lavoro, `/dashboard_widget`): la dashboard personale con schede, aree e filtro per tag.
- **Home**: ogni widget è anche una card del catalogo della Home, nel gruppo "Monitoraggio". Si aggiunge, sposta e ridimensiona come le altre card. Il layout di ogni utente sta in `user_preferences.home_widgets`.

## I pezzi

| Pezzo | File |
| --- | --- |
| Catalogo delle card (id, titolo, descrizione, dimensioni, gruppo) | `src/lib/home-widgets.ts`, `WIDGET_CATALOG` e il tipo `HomeWidgetId` |
| Componente mostrato in Home | `src/components/home/widgets.tsx`, `WIDGET_COMPONENTS` |
| Componenti dei widget operativi | `src/components/widget/*.tsx` |
| Catalogo (widget di MyHRM e blocchi AI) | `src/components/widget/catalogo.tsx` (`WIDGET_MYHRM`, `RenderWidget`) |
| Pagine | `src/app/(app)/settings/widget/page.tsx`, `src/app/(app)/dashboard_widget/page.tsx` |
| Stili | `src/app/hrm-ui.css`, sezione "Widget e monitoraggio" (classi `ui-wg-*`, `ui-jm-*`, `ui-lr-*`) |

## Aggiungere un widget: i passi

1. **Componente** in `src/components/widget/NomeWidget.tsx`, client (`'use client'`). Deve leggere da solo i propri dati e accettare `compatto?: boolean` (true in Home: meno righe, niente pannelli di gestione).
2. **Catalogo**: aggiungi l'id al tipo `HomeWidgetId` e una voce in `WIDGET_CATALOG` con `gruppo: "Monitoraggio"`, `larghezzaDefault` (colonne su 12) e `altezzaDefault`.
3. **Home**: in `WIDGET_COMPONENTS` collega l'id, per esempio `mio_widget: () => <MioWidget compatto />`.
4. **Catalogo**: aggiungi la voce in `WIDGET_MYHRM` e il caso in `RenderWidget` (`src/components/widget/catalogo.tsx`), e l'id nell'elenco `ID_WIDGET` di `src/lib/widget-dashboard.ts`.
5. Esegui `bash tc.sh` (tipi) e prova in Impostazioni › Widget, in Home e nella Dashboard.

Per i widget generati da un'altra AI, senza codice: `docs/blocchi-ai.md`.

## Regole da rispettare (valgono anche per l'AI)

- **Dati**: Supabase dal client con le regole RLS dell'utente (`createClient()` di `@/lib/supabase`). Controlla sempre `error`, gestisci null e liste vuote, non inventare tabelle o colonne.
- **Segreti**: le chiavi di servizio solo lato server (API in `src/app/api/...`, che controllano da sole l'utente, perché il middleware esclude `/api`). Mai `NEXT_PUBLIC_` per una chiave segreta.
- **Carico sul database**: niente realtime nei widget. Rileggi ogni 5 minuti solo se la pagina è visibile (`document.visibilityState`) e prendi solo le colonne e le righe che servono (filtri, `limit`). Il progetto Supabase ha poca memoria.
- **Grafica**: usa le classi del design system (`ui-card`, `ui-btn`, `ui-chip`, `ui-dot[data-tone]`, `ui-empty`, `ui-banner`) e i token (`--ui-fg`, `--st-ok/warn/danger`…), non colori Tailwind fissi.
- **Testi** in italiano, brevi; con un problema, dire cosa fare.

## Il monitoraggio dei job

Un job (script su PC, flusso n8n o Power Automate, GitHub Actions, cron) **avvisa MyHRM** a ogni esecuzione: MyHRM non va a interrogare i sistemi esterni.

1. In Impostazioni › Widget › Job di manutenzione › **Apri** › **Gestisci job** › **Nuovo job**: nome, dove gira, frequenza attesa e tolleranza.
2. Copia la **chiave del job** (una per job) e uno degli esempi pronti (PowerShell, curl, n8n, Power Automate, GitHub Actions).
3. Lo script, a fine lavoro, chiama:

```
POST https://my-hrm-tau.vercel.app/api/jobs/ping
Authorization: Bearer <chiave del job>
Content-Type: application/json

{ "stato": "ok", "messaggio": "Backup completato", "durata_ms": 52000 }
```

- `stato`: `ok`, `errore`, `avviso` oppure `in_corso`. Per un job lungo puoi mandare `in_corso` all'inizio e l'esito alla fine, con lo stesso campo `"esecuzione": "id-qualsiasi"`: le due chiamate diventano un'esecuzione sola, con la durata calcolata.
- Se non arriva nessuna chiamata entro **frequenza + tolleranza**, il job risulta **Non eseguito** (rosso).
- Chi **segue** un job (stella) riceve un avviso in MyHRM quando fallisce o non gira.
- Lo storico resta 90 giorni.
- **Job interni di MyHRM**: per farli comparire basta creare un job con il codice giusto (Gestisci job). Per esempio il codice `knowledge-sync` riceve l'esito della sincronizzazione notturna della Knowledge (`registraJobInterno` in `src/lib/job-monitor-server.ts`).

## Idee di widget futuri

- Esito degli import email (Power Automate → `mail_threads`), con un job che segnala ogni passaggio.
- Avviso quando il budget disco o la memoria di Supabase sono alti (servirebbe un job esterno che legge le metriche di Supabase e chiama `/api/jobs/ping` con `avviso`).
- Dashboard esterna incorporata in un widget, sul modello di `/api/dashboard/[nome]` (iframe isolato).
- Avvisi anche per email o Teams per chi segue un job (oggi solo dentro MyHRM).
