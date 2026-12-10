/*
 * Script inline per <head>: in un modulo senza "use client" perché lo
 * importa il layout server.
 */

export const THEME_STORAGE_KEY = "myhrm-theme";

/**
 * Script eseguito prima del primo paint: evita il lampo del tema sbagliato.
 *
 * - `data-theme` contiene il tema effettivo ("light" | "dark"): è il
 *   selettore usato da docs/design/tokens.css.
 * - `data-theme-mode` conserva la preferenza ("light" | "dark" | "system").
 * - La classe `dark` resta per le varianti `dark:` di Tailwind.
 */
export const THEME_INIT_SCRIPT = `(function(){try{
var m=localStorage.getItem('${THEME_STORAGE_KEY}');
if(m!=='light'&&m!=='dark'&&m!=='system')m='system';
var d=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
var r=document.documentElement;
r.classList.toggle('dark',d);
r.dataset.theme=d?'dark':'light';
r.dataset.themeMode=m;
}catch(e){}})();`;

