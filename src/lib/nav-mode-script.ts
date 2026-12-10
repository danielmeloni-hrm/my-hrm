/**
 * Script inline per <head>: imposta data-nav su <html> prima del rendering.
 * Sta in un modulo senza "use client" perché lo importa il layout server.
 */

export const NAV_STORAGE_KEY = 'myhrm-nav'

export const NAV_INIT_SCRIPT = `(function(){try{
var v=localStorage.getItem('${NAV_STORAGE_KEY}');
document.documentElement.dataset.nav=v==='dock'?'dock':'side';
}catch(e){document.documentElement.dataset.nav='side';}})();`
