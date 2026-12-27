/* Small shared helpers: time text, position suffixes, safe storage. */

export function fmtTime(t) {
  if (t === null || t === undefined || !Number.isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const c = Math.floor((t * 100) % 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

export function ordinal(n) {
  const v = Math.abs(Math.trunc(n));
  if (v % 100 >= 11 && v % 100 <= 13) return 'th';
  if (v % 10 === 1) return 'st';
  if (v % 10 === 2) return 'nd';
  if (v % 10 === 3) return 'rd';
  return 'th';
}

export function loadStore(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function saveStore(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* storage can be blocked in private windows */
  }
}
