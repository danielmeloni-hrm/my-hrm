# Blocchi per MyHRM generati da un'altra AI

Istruzioni da dare all'AI che produce i blocchi (per esempio "Esito dei job per cliente"). MyHRM non calcola nulla: riceve ogni blocco già pronto e lo mostra come widget nella pagina **Widget** e, se l'utente lo sceglie, in **Home**.

## Cos'è un blocco

- **Un blocco = un widget = un file HTML completo**, che inizia con `<!DOCTYPE html>`.
- Tutto dentro il file: dati, stile e script. Meglio senza librerie esterne.
- Peso massimo 2 MB (meglio sotto i 300 KB).
- Un nome per blocco, fisso nel tempo: minuscole, numeri e trattini, per esempio `esito-scarico-ga4`. Ricaricare con lo stesso nome sostituisce il blocco.

Per l'esito dei job, per esempio:

| Nome | Titolo |
| --- | --- |
| `esito-scarico-ga4` | Scarico GA4 in BigQuery |
| `esito-dbt` | dbt_bronze_to_gold |
| `esito-errori-settimana` | Errori dei job per settimana |
| `esito-task-falliti` | Dove si fermano i job |
| `esito-elenco-run` | Elenco dei run |

## Come viene mostrato

- In un riquadro isolato (iframe con `sandbox`): gli script girano e i link possono aprire una nuova scheda (`target="_blank"`). Il blocco però **non vede** la sessione, i cookie né il `localStorage` di MyHRM: se lo usa, va messo in `try/catch`.
- Il titolo lo scrive MyHRM sopra il blocco: **il blocco non deve ripeterlo**.
- **Sfondo trasparente**, senza bordo né ombra esterna: la card la disegna MyHRM.
- L'indirizzo del blocco riceve due parametri, da leggere con `new URLSearchParams(location.search)`:
  - `tema` = `chiaro` oppure `scuro`: il blocco deve avere colori leggibili in entrambi. Usa la palette del prototipo MyHRM (cobalto, avorio, miele; verde, miele e rosso per ok, avviso ed errore).
  - `compatto` = `1` quando il blocco è in Home: mostra il minimo (meno righe, niente filtri), il resto solo nella pagina Widget.
- **Altezza**: il riquadro si adatta se il blocco comunica la sua altezza. Va messo in fondo al `<body>`:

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

- Larghezza: il blocco deve funzionare da circa 320 px (telefono, Home stretta) fino a 1200 px.
- In fondo al blocco MyHRM mostra l'ora dell'ultimo aggiornamento. **Se il blocco non viene aggiornato da più di 2 ore**, la scritta diventa rossa ("Non aggiornato da N ore"): così si capisce subito se l'AI si è fermata.

## Come si carica (ogni ora)

```
PUT https://my-hrm-tau.vercel.app/api/blocchi/<nome>
Authorization: Bearer <BLOCCHI_UPLOAD_KEY>
X-Titolo: <titolo, obbligatorio la prima volta>
X-Descrizione: <una riga, facoltativa>
Content-Type: text/html; charset=utf-8

<il file HTML>
```

Titolo e descrizione con accenti vanno codificati con `encodeURIComponent`.

Esempio con curl:

```
curl -X PUT "https://my-hrm-tau.vercel.app/api/blocchi/esito-dbt" \
  -H "Authorization: Bearer $BLOCCHI_UPLOAD_KEY" \
  -H "X-Titolo: dbt_bronze_to_gold" \
  -H "X-Descrizione: Esito%20giornaliero%20in%20produzione%2C%20ultimi%2014%20giorni" \
  -H "Content-Type: text/html; charset=utf-8" \
  --data-binary @esito-dbt.html
```

Esempio in PowerShell:

```powershell
$k = $env:BLOCCHI_UPLOAD_KEY
Invoke-RestMethod -Method Put -Uri "https://my-hrm-tau.vercel.app/api/blocchi/esito-dbt" `
  -Headers @{ Authorization = "Bearer $k"; "X-Titolo" = "dbt_bronze_to_gold" } `
  -ContentType "text/html; charset=utf-8" -InFile ".\esito-dbt.html"
```

Le risposte possibili:
- `{"ok":true,"nome":"esito-dbt","nuovo":false,…}`: caricato;
- `401`: chiave sbagliata;
- `400`: nome non valido, file che non inizia con `<!DOCTYPE html>`, oppure manca il titolo al primo caricamento;
- `413`: file oltre 2 MB.

Per togliere un blocco: `DELETE https://my-hrm-tau.vercel.app/api/blocchi/<nome>` con la stessa chiave.

## Sicurezza

- La chiave `BLOCCHI_UPLOAD_KEY` va solo nello strumento che carica i blocchi, come segreto. Mai in chat, per email o dentro un blocco.
- I blocchi possono contenere dati dei clienti: in MyHRM li vedono solo gli account HRM con email confermata.
