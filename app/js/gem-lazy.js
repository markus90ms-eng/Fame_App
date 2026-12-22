// 3D-Steine erst laden, wenn eine Seite wirklich einen zeigt (V122). three.js ist mit Abstand die größte
// Datei der App; auf der Startseite (abgemeldet), beim Prüfen, im Profil und auf der Card wird es nicht gebraucht.
// createDiamond() hat dieselbe Schnittstelle wie in diamond3d.js. Aufrufe vor dem Laden werden nachgeholt.

import { glassDiamond } from './ui.js';

let mod = null;
const load = () => (mod ||= import('./diamond3d.js').catch((e) => { mod = null; throw e; }));

const METHODS = ['setLevel', 'setGem', 'setMystery', 'setRim', 'setGlow', 'setTiltPitch', 'pulse'];

export function createDiamond(container, opts = {}) {
  let real = null;
  let dead = false;
  const waiting = new Map(); // je Methode nur der letzte Aufruf, in der Reihenfolge der Aufrufe
  load().then((m) => {
    if (dead) return;
    real = m.createDiamond(container, opts);
    container.classList.add('is-3d');
    waiting.forEach((args, name) => real[name]?.(...args));
    waiting.clear();
  }).catch((e) => {
    console.warn('3D-Stein nicht geladen:', e?.message || e);
    if (!dead) container.innerHTML = `<div class="diamond-fallback">${glassDiamond()}</div>`;
  });
  const api = {
    dispose() {
      dead = true;
      if (real) real.dispose(); else container.innerHTML = '';
      real = null;
    },
  };
  METHODS.forEach((name) => {
    api[name] = (...args) => {
      if (real) { real[name]?.(...args); return; }
      if (dead) return;
      waiting.delete(name);
      waiting.set(name, args);
    };
  });
  return api;
}
