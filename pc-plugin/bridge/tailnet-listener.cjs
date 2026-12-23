// Keeps a bridge listener bound to the current Tailscale IPv4 address.
//
// DSH can start before Tailscale has created its interface (for example during
// Windows startup). The bridge must not scan interfaces only once: when the
// Tailscale address appears later, the phone needs this listener to reach the
// bridge. Re-check so the listener follows the interface appearing, changing,
// or disappearing across reconnects.
const os = require('os');

function findTailnetIPv4(interfaces) {
  for (const entries of Object.values(interfaces || {})) {
    for (const ni of entries || []) {
      if (ni && ni.family === 'IPv4' && !ni.internal && typeof ni.address === 'string' && ni.address.startsWith('100.')) {
        return ni.address;
      }
    }
  }
  return null;
}

function watchTailnetListener({
  createListener,
  getInterfaces = () => os.networkInterfaces(),
  log = console,
  intervalMs = 5000,
  setInterval: setIntervalFn = setInterval,
  clearInterval: clearIntervalFn = clearInterval,
}) {
  if (typeof createListener !== 'function') throw new TypeError('watchTailnetListener: createListener is required');
  let server = null;
  let boundIp = null;
  let timer = null;
  let checking = false;
  let lastWarning = '';

  function warn(message) {
    if (message === lastWarning) return;
    lastWarning = message;
    log.warn?.(message);
  }

  function release() {
    if (!server) return;
    const old = server;
    server = null;
    boundIp = null;
    try { old.close?.(); } catch {}
    try { old.closeAllConnections?.(); } catch {}
  }

  function check() {
    if (checking) return;
    checking = true;
    try {
      const ip = findTailnetIPv4(getInterfaces());
      if (!ip) {
        release();
        lastWarning = '';
        return;
      }
      if (server && boundIp === ip) return;
      release();
      let next;
      try {
        next = createListener(ip);
      } catch (error) {
        warn(`dsh phone proxy: tailnet listener create failed: ${error && error.message}`);
        return;
      }
      if (!next) return;
      server = next;
      boundIp = ip;
      lastWarning = '';
      if (typeof next.on === 'function') {
        next.on('error', (error) => {
          warn(`dsh phone proxy: tailnet listener ${ip} failed: ${error && error.message}`);
          if (server === next) release();
        });
      }
    } catch (error) {
      warn(`dsh phone proxy: tailnet listener check failed: ${error && error.message}`);
    } finally {
      checking = false;
    }
  }

  function start() {
    if (timer) return;
    check();
    timer = setIntervalFn(check, intervalMs);
    if (timer && typeof timer.unref === 'function') timer.unref();
  }

  function stop() {
    if (timer) {
      clearIntervalFn(timer);
      timer = null;
    }
    release();
  }

  return { check, start, stop };
}

module.exports = { findTailnetIPv4, watchTailnetListener };
