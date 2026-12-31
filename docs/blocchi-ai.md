# Widget generati da un'altra AI (blocchi)

MyHRM non calcola nulla: un'**attività pianificata di Claude** legge i dati, prepara ogni widget come file HTML (un "blocco") e lo carica in MyHRM. I blocchi compaiono da soli in **Impostazioni › Widget**, da dove si mettono in **Home** o nella **Dashboard** personale.

Il modo più semplice per prepararli è il pulsante **Aggiungi widget dall'AI** in Impostazioni › Widget: compili il modulo e ottieni il prompt completo.

## Un'attività per fonte di dati

- **Un blocco = un widget**, con un nome fisso (minuscole, numeri, trattini: `esito-dbt`).
- **Un'attività per fonte di dati**: se più widget nascono dagli stessi dati (per esempio le email dei job), una sola attività li legge una volta e carica tutti i blocchi. Widget con dati diversi hanno attività diverse.
- Se un blocco fallisce, l'attività carica comunque gli altri.

## Come si crea l'attività (una volta sola)

1. **Ambiente cloud** "MyHRM blocchi" (Impostazioni › Code › Ambienti cloud):
   - Accesso alla rete: Limitato, con `my-hrm-tau.vercel.app` tra i domini consentiti;
   - Segreti di rete: host `my-hrm-tau.vercel.app`, tipo Token, intestazione `Authorization`, prefisso `Bearer`, token = `BLOCCHI_UPLOAD_KEY` (lo stesso valore impostato su Vercel).
2. **Nuova attività pianificata** su claude.ai:
   - Istruzioni: il prompt copiato da MyHRM;
   - Attivazione: Pianificazione, ogni ora;
   - Ambiente cloud: **MyHRM blocchi** (se il campo non c'è, scegli prima un repository: l'attività diventa di Claude Code);
   - Impostazioni avanzate › Connettori: quelli dei dati (per le email: Microsoft 365).
3. **Crea** e falla partire una volta a mano. In Impostazioni › Widget compaiono i blocchi.

La chiave **non** va mai nel prompt o in chat: la aggiunge l'ambiente alle richieste verso MyHRM.

## Regole di un blocco

- File HTML completo che inizia con `<!DOCTYPE html>`, con dati, stile e script dentro. Massimo 2 MB (meglio sotto 300 KB).
- Niente titolo dentro il blocco (lo scrive MyHRM), sfondo trasparente, nessun bordo o ombra esterna.
- Gira in un iframe isolato: script sì, link con `target="_blank"`, niente `localStorage` né cookie (eventuale uso in `try/catch`).
- Parametri in `location.search`: `tema` = `chiaro` | `scuro`; `compatto` = `1` in Home e nelle anteprime.
- Larghezza da 320 a 1200 px.
- Altezza: in fondo al `<body>`

```html
<script>
  (function () {
    var invia = function () {
      parent.postMessage({ tipo: 'myhrm-blocco-altezza', altezza: document.documentElement.scrollHeight }, '*')
    }
    new ResizeObserver(invia).observe(document.documentElement)
    window.addEventListener('load', invia)
    invia()
  })()
</script>
```

- Se un blocco non viene aggiornato da più di 2 ore, MyHRM lo segnala in rosso.

## Caricamento

```
PUT https://my-hrm-tau.vercel.app/api/blocchi/<nome>
X-Titolo: <titolo>            (obbligatorio la prima volta)
X-Descrizione: <una riga>     (facoltativa)
X-Tag: <tag1, tag2>           (facoltativi: servono a filtrare catalogo e dashboard)
Content-Type: text/html; charset=utf-8

<il file HTML>
```

Titolo, descrizione e tag con accenti vanno codificati con `encodeURIComponent`. L'intestazione `Authorization` la aggiunge l'ambiente "MyHRM blocchi"; da un PC, per una prova, si mette a mano: `Authorization: Bearer <BLOCCHI_UPLOAD_KEY>`.

Risposte: `{"ok":true,…}` caricato · `401` chiave mancante o sbagliata · `400` nome, titolo o file non validi · `413` oltre 2 MB.
Per togliere un blocco: `DELETE https://my-hrm-tau.vercel.app/api/blocchi/<nome>` con la stessa chiave.

## Sicurezza

- La chiave sta solo su Vercel e nei segreti di rete dell'ambiente: mai in chat, nel prompt o in un blocco.
- I blocchi possono contenere dati dei clienti: in MyHRM li vedono solo gli account HRM con email confermata.
