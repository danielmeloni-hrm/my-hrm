// Riconoscimento "tollerante" dei clienti rispetto all'anagrafica (tabella `clienti`).
// Gestisce:
// - maiuscole/minuscole, accenti, spazi e punteggiatura
// - lettere doppie e piccoli errori di battitura ("Eselunga", "Esseluunga" -> "Esselunga")
// - nomi composti in qualsiasi ordine ("Benetti/Azimut" -> "Azimut/Benetti")
// - testo aggiuntivo dopo il nome ("Sika Formazione" -> "Sika", "Hrm allineamento" -> "HRM")

export type ClienteAnagrafica = {
  id: string;
  nome: string;
};

// Parole normalizzate: minuscolo, senza accenti, solo lettere/numeri, lettere ripetute compresse
export function tokenizeClienteName(value: string | null | undefined): string[] {
  if (!value) return [];

  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((t) => t.replace(/(.)\1+/g, "$1"))
    .filter(Boolean);
}

export function normalizeClienteName(value: string | null | undefined): string {
  return tokenizeClienteName(value).join("");
}

function sortedKey(tokens: string[]) {
  return [...tokens].sort().join("");
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);

  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }

  return prev[b.length];
}

// Errori tollerati in base alla lunghezza: i nomi corti devono coincidere esattamente
function maxDistance(length: number) {
  if (length < 5) return 0;
  if (length < 9) return 1;
  return 2;
}

type MatchKey = { key: string; cliente: ClienteAnagrafica };

function findBest(candidates: MatchKey[], values: string[]) {
  let best: ClienteAnagrafica | null = null;
  let bestDistance = Infinity;
  let ambiguous = false;

  for (const value of values) {
    if (!value) continue;

    for (const candidate of candidates) {
      const limit = maxDistance(Math.min(value.length, candidate.key.length));
      if (Math.abs(candidate.key.length - value.length) > limit) continue;

      const distance = levenshtein(value, candidate.key);
      if (distance > limit) continue;

      if (distance < bestDistance) {
        best = candidate.cliente;
        bestDistance = distance;
        ambiguous = false;
      } else if (distance === bestDistance && best?.id !== candidate.cliente.id) {
        ambiguous = true;
      }
    }
  }

  return ambiguous ? null : best;
}

/**
 * Crea una funzione che, dato il nome cliente scritto nel timesheet
 * (ed eventualmente l'id_cliente già associato), restituisce il cliente
 * dell'anagrafica oppure null se non c'è una corrispondenza sicura.
 */
export function createClienteMatcher(anagrafica: ClienteAnagrafica[]) {
  const byId = new Map<string, ClienteAnagrafica>();
  const fullKeys: MatchKey[] = [];
  const partKeys: MatchKey[] = [];

  for (const cliente of anagrafica) {
    if (!cliente?.id || !cliente.nome?.trim()) continue;

    byId.set(cliente.id, cliente);

    const tokens = tokenizeClienteName(cliente.nome);
    if (!tokens.length) continue;

    // Nome completo, sia nell'ordine originale sia con le parole ordinate
    fullKeys.push({ key: tokens.join(""), cliente });
    if (tokens.length > 1) fullKeys.push({ key: sortedKey(tokens), cliente });

    // Singole parti dei nomi composti: "Azimut/Benetti" -> "Azimut", "Benetti"
    const parts = cliente.nome.split(/[\/|&+,]/);
    if (parts.length > 1) {
      for (const part of parts) {
        const key = normalizeClienteName(part);
        if (key.length >= 4) partKeys.push({ key, cliente });
      }
    }
  }

  const cache = new Map<string, ClienteAnagrafica | null>();

  function matchTokens(tokens: string[]) {
    const values = [tokens.join(""), sortedKey(tokens)];
    return findBest(fullKeys, values) ?? findBest(partKeys, values);
  }

  return function matchCliente(
    nome: string | null | undefined,
    idCliente?: string | null
  ): ClienteAnagrafica | null {
    if (idCliente && byId.has(idCliente)) return byId.get(idCliente)!;

    const tokens = tokenizeClienteName(nome);
    if (!tokens.length) return null;

    const cacheKey = tokens.join(" ");
    if (cache.has(cacheKey)) return cache.get(cacheKey)!;

    // Prova prima il testo intero, poi toglie le parole finali una alla volta:
    // "Sika Formazione" -> "Sika Formazione" (no) -> "Sika" (sì)
    let result: ClienteAnagrafica | null = null;
    for (let k = tokens.length; k >= 1 && !result; k--) {
      result = matchTokens(tokens.slice(0, k));
    }

    cache.set(cacheKey, result);
    return result;
  };
}
