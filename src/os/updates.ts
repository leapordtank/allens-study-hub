// Keeps the installed app current: look for a new version whenever the app is opened or comes back to the front.
let reg: ServiceWorkerRegistration | undefined;

export function watchUpdates(r: ServiceWorkerRegistration | undefined): void {
  reg = r;
  if (!r) return;
  // a new version took over: reload once so the page runs it (not on the very first install)
  let hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) {
      reloaded = true;
      location.reload();
    }
    hadController = true;
  });
  const check = () => void r.update().catch(() => undefined);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
  window.setInterval(check, 30 * 60 * 1000);
  check();
}

/** Control Panel button: check now; if there is a new version the page reloads into it. */
export async function checkForUpdate(): Promise<'reloading' | 'current' | 'offline'> {
  if (!navigator.onLine) return 'offline';
  if (!reg) return 'current';
  await reg.update().catch(() => undefined);
  if (reg.waiting || reg.installing) {
    reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
    window.setTimeout(() => location.reload(), 1500);
    return 'reloading';
  }
  return 'current';
}
