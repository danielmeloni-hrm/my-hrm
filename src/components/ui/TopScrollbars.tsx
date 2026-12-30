"use client";

import { useEffect } from "react";

/**
 * Barra di scorrimento orizzontale anche SOPRA le aree che scorrono in
 * orizzontale (bacheche, tabelle, righe di schede). Montato una volta nel
 * layout: trova da solo le aree, aggiunge la barra superiore sincronizzata
 * con quella inferiore e la nasconde quando non serve.
 *
 * Aree considerate: .ui-board, .ui-table-wrap, .ui-wk-drop.row,
 * .overflow-x-auto, .overflow-x-scroll, .overflow-auto e [data-top-scroll].
 * Per escluderne una: data-no-top-scroll. Campi di testo e liste a tendina
 * sono sempre esclusi.
 */

const SELETTORE = [
  ".ui-board",
  ".ui-table-wrap",
  ".ui-wk-drop.row",
  ".overflow-x-auto",
  ".overflow-x-scroll",
  ".overflow-auto",
  "[data-top-scroll]",
].join(",");

type Collegamento = {
  barra: HTMLDivElement;
  interno: HTMLDivElement;
  pulisci: () => void;
};

const collegati = new Map<HTMLElement, Collegamento>();

function scorreInOrizzontale(el: HTMLElement) {
  const overflowX = getComputedStyle(el).overflowX;
  return (overflowX === "auto" || overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1;
}

/** In un genitore flex in riga una barra in più cambierebbe l'impaginazione. */
function genitoreAdatto(el: HTMLElement) {
  const genitore = el.parentElement;
  if (!genitore) return false;
  const stile = getComputedStyle(genitore);
  const flexInRiga =
    (stile.display === "flex" || stile.display === "inline-flex") &&
    !stile.flexDirection.startsWith("column");
  return !flexInRiga && !stile.display.includes("grid");
}

function collega(el: HTMLElement) {
  const barra = document.createElement("div");
  barra.className = "ui-topscroll";
  barra.setAttribute("aria-hidden", "true");
  barra.tabIndex = -1;
  const interno = document.createElement("div");
  barra.appendChild(interno);
  el.parentElement!.insertBefore(barra, el);

  // Si copia la posizione solo se diversa: niente rimbalzi tra le due barre.
  const suBarra = () => {
    if (Math.abs(el.scrollLeft - barra.scrollLeft) > 1) el.scrollLeft = barra.scrollLeft;
  };
  const suArea = () => {
    if (Math.abs(barra.scrollLeft - el.scrollLeft) > 1) barra.scrollLeft = el.scrollLeft;
  };

  barra.addEventListener("scroll", suBarra, { passive: true });
  el.addEventListener("scroll", suArea, { passive: true });

  const ro = new ResizeObserver(() => aggiorna(el));
  ro.observe(el);
  if (el.firstElementChild) ro.observe(el.firstElementChild);

  collegati.set(el, {
    barra,
    interno,
    pulisci: () => {
      barra.removeEventListener("scroll", suBarra);
      el.removeEventListener("scroll", suArea);
      ro.disconnect();
      barra.remove();
    },
  });

  aggiorna(el);
}

function aggiorna(el: HTMLElement) {
  const c = collegati.get(el);
  if (!c) return;
  const serve = el.isConnected && scorreInOrizzontale(el);
  c.barra.hidden = !serve;
  if (!serve) return;

  c.interno.style.width = `${el.scrollWidth}px`;
  // Allinea la barra alla larghezza e alla posizione orizzontale dell'area.
  c.barra.style.width = `${el.clientWidth}px`;
  const marginLeft = getComputedStyle(el).marginLeft;
  c.barra.style.marginLeft = marginLeft;
  if (c.barra.scrollLeft !== el.scrollLeft) c.barra.scrollLeft = el.scrollLeft;
}

function scansiona() {
  // Aree non più nella pagina: via la loro barra.
  collegati.forEach((c, el) => {
    if (!el.isConnected || el.hasAttribute("data-no-top-scroll")) {
      c.pulisci();
      collegati.delete(el);
    } else if (c.barra.nextElementSibling !== el) {
      // React ha riordinato i nodi: ricollega.
      c.pulisci();
      collegati.delete(el);
    }
  });

  document.querySelectorAll<HTMLElement>(SELETTORE).forEach((el) => {
    if (
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement ||
      el.hasAttribute("data-no-top-scroll") ||
      el.closest("[data-no-top-scroll]")
    ) {
      return;
    }

    if (collegati.has(el)) {
      aggiorna(el);
      return;
    }

    if (scorreInOrizzontale(el) && genitoreAdatto(el)) collega(el);
  });
}

export default function TopScrollbars() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const pianifica = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        scansiona();
      }, 250);
    };

    const mo = new MutationObserver((mutazioni) => {
      // Ignora i cambi fatti dalle barre stesse.
      const soloBarre = mutazioni.every((m) =>
        (m.target as Element).classList?.contains("ui-topscroll")
      );
      if (!soloBarre) pianifica();
    });
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", pianifica);
    pianifica();

    return () => {
      mo.disconnect();
      window.removeEventListener("resize", pianifica);
      if (timer) clearTimeout(timer);
      collegati.forEach((c) => c.pulisci());
      collegati.clear();
    };
  }, []);

  return null;
}
