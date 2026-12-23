// Run with: node --test tailnet-listener.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { findTailnetIPv4, watchTailnetListener } = require('./bridge/tailnet-listener.cjs');

function interfacesWith(address) {
  return { Tailscale: [{ family: 'IPv4', address, internal: false }] };
}

function fakeServer(ip) {
  const server = new EventEmitter();
  server.ip = ip;
  server.closeCount = 0;
  server.close = () => { server.closeCount += 1; };
  server.closeAllConnections = () => {};
  return server;
}

test('findTailnetIPv4 selects a non-internal Tailscale IPv4 address', () => {
  assert.equal(findTailnetIPv4({}), null);
  assert.equal(findTailnetIPv4({ WLAN: [{ family: 'IPv4', address: '192.168.1.5', internal: false }] }), null);
  assert.equal(findTailnetIPv4({ Tailscale: [{ family: 'IPv6', address: 'fd7a:115c:a1e0::1', internal: false }] }), null);
  assert.equal(findTailnetIPv4({ Tailscale: [{ family: 'IPv4', address: '100.64.0.10', internal: true }] }), null);
  assert.equal(findTailnetIPv4(interfacesWith('100.113.130.103')), '100.113.130.103');
});

test('watcher binds after the Tailscale interface appears and follows address changes', () => {
  let interfaces = {};
  let tick = null;
  let cleared = 0;
  const servers = [];
  const watcher = watchTailnetListener({
    createListener(ip) {
      const server = fakeServer(ip);
      servers.push(server);
      return server;
    },
    getInterfaces: () => interfaces,
    log: { warn() {} },
    setInterval: (fn) => { tick = fn; return { unref() {} }; },
    clearInterval: () => { cleared += 1; },
  });
  watcher.start();
  assert.equal(servers.length, 0);
  interfaces = interfacesWith('100.64.1.2');
  tick();
  assert.equal(servers.length, 1);
  assert.equal(servers[0].ip, '100.64.1.2');
  tick();
  assert.equal(servers.length, 1, 'no duplicate bind for the same address');
  interfaces = interfacesWith('100.64.1.3');
  tick();
  assert.equal(servers.length, 2);
  assert.equal(servers[0].closeCount, 1);
  assert.equal(servers[1].ip, '100.64.1.3');
  interfaces = {};
  tick();
  assert.equal(servers[1].closeCount, 1);
  interfaces = interfacesWith('100.64.1.4');
  tick();
  assert.equal(servers.length, 3);
  watcher.stop();
  assert.equal(servers[2].closeCount, 1);
  assert.equal(cleared, 1);
});

test('watcher retries after the listener emits an asynchronous bind error', () => {
  const servers = [];
  const watcher = watchTailnetListener({
    createListener(ip) {
      const server = fakeServer(ip);
      servers.push(server);
      return server;
    },
    getInterfaces: () => interfacesWith('100.64.2.2'),
    log: { warn() {} },
    setInterval: () => ({ unref() {} }),
    clearInterval: () => {},
  });
  watcher.check();
  assert.equal(servers.length, 1);
  servers[0].emit('error', new Error('listen EADDRNOTAVAIL 100.64.2.2'));
  watcher.check();
  assert.equal(servers.length, 2);
  assert.equal(servers[0].closeCount, 1);
  watcher.stop();
});
