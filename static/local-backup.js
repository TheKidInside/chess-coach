// Keeps a copy of this app's browser storage (every 'chess-coach-*' key) on the laptop server, in data/local-backup.json.
// Why: the desktop app (app/chess_app.py) runs in its own WebView2 window, whose storage is separate from Edge's.
// This copy carries progress across (lesson levels, walkthroughs, middlegame drills...) and survives a reset of either.
// Runs before every other script: a key missing here is restored from the server copy; a key already here is never
// overwritten. On the hosted site (GitHub Pages) there is no server, so it does nothing.
(function () {
  if (!/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return;
  const PREFIX = 'chess-coach-';
  const URL = '/api/local-backup';
  const mine = () => {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) out[k] = localStorage.getItem(k);
    }
    return out;
  };
  try {   // synchronous on purpose: the app's modules read storage as they load, so the restore must land first
    const x = new XMLHttpRequest();
    x.open('GET', URL, false);
    x.send();
    if (x.status === 200) {
      const saved = JSON.parse(x.responseText || '{}');
      for (const [k, v] of Object.entries(saved)) {
        if (k.startsWith(PREFIX) && typeof v === 'string' && localStorage.getItem(k) === null) localStorage.setItem(k, v);
      }
    }
  } catch { /* old server without the route, or storage blocked: carry on without it */ }

  let last = '';
  const save = (beacon) => {
    try {
      const body = JSON.stringify(mine());
      if (body === last) return;
      if (beacon && navigator.sendBeacon) { if (navigator.sendBeacon(URL, new Blob([body], { type: 'application/json' }))) last = body; return; }
      fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
        .then((r) => { if (r.ok) { last = body; if (/[?&]migrate=1\b/.test(location.search)) window.close(); } })
        .catch(() => {});
    } catch { /* ignore */ }
  };
  setTimeout(() => save(false), 3000);   // after the app has loaded (and migrated anything old)
  setInterval(() => save(false), 30000);
  addEventListener('pagehide', () => save(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });
})();
