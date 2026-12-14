'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const { createBridgeServer } = require('../../companion/bridge/bridge-server');

function httpRequest(port, path, method = 'GET', headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function createMaskedClientTextFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const mask = crypto.randomBytes(4);
  const masked = Buffer.alloc(payload.length);
  for (let i = 0; i < payload.length; i++) {
    masked[i] = payload[i] ^ mask[i & 3];
  }
  let header;
  if (payload.length < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = 0x80 | payload.length;
  } else {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(payload.length, 2);
  }
  return Buffer.concat([header, mask, masked]);
}

test('Bridge server binds strictly to 127.0.0.1 and enforces session token auth', async () => {
  const bridge = createBridgeServer({ port: 0 });
  const info = await bridge.start();
  try {
    assert.equal(info.host, '127.0.0.1');
    assert.ok(info.token.length === 64);

    // Unauthorized request must be rejected with 401
    const unauth = await httpRequest(info.port, '/health', 'GET', { 'X-ZAU-Token': 'wrong-token' });
    assert.equal(unauth.status, 401);

    // Authorized request succeeds
    const auth = await httpRequest(info.port, '/health', 'GET', { 'X-ZAU-Token': info.token });
    assert.equal(auth.status, 200);
    assert.equal(auth.body.ok, true);
    assert.equal(auth.body.photoshopConnected, false);
  } finally {
    await bridge.stop();
  }
});

test('Bridge server completes WebSocket handshake and dispatches execute command to Photoshop', async () => {
  const bridge = createBridgeServer({ port: 0 });
  const info = await bridge.start();
  let wsSock = null;

  try {
    const key = crypto.randomBytes(16).toString('base64');
    wsSock = net.createConnection({ host: '127.0.0.1', port: info.port });

    await new Promise((resolve, reject) => {
      wsSock.once('connect', () => {
        wsSock.write(
          `GET /?token=${info.token}&role=photoshop HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${info.port}\r\n` +
          `Upgrade: websocket\r\n` +
          `Connection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${key}\r\n` +
          `Sec-WebSocket-Version: 13\r\n\r\n`
        );
      });
      wsSock.once('data', (chunk) => {
        const str = chunk.toString('utf8');
        assert.ok(str.includes('101 Switching Protocols'));
        resolve();
      });
      wsSock.once('error', reject);
    });

    // Listen for incoming execute message from bridge and reply (RFC 6455 7-bit & 16-bit length safe)
    wsSock.on('data', (buf) => {
      let offset = 2;
      let len = buf[1] & 0x7f;
      if (len === 126) {
        len = buf.readUInt16BE(2);
        offset = 4;
      }
      const msg = JSON.parse(buf.subarray(offset, offset + len).toString('utf8'));
      if (msg.type === 'execute') {
        const reply = JSON.stringify({
          type: 'executeResult',
          requestId: msg.requestId,
          commandId: msg.commandId,
          result: { ok: true, commandName: 'Gaussian Blur' },
        });
        wsSock.write(createMaskedClientTextFrame(reply));
      }
    });

    const execRes = await httpRequest(
      info.port,
      '/execute',
      'POST',
      { 'X-ZAU-Token': info.token, 'Content-Type': 'application/json' },
      { commandId: 'filter.gaussianBlur' }
    );

    assert.equal(execRes.status, 200);
    assert.equal(execRes.body.ok, true);
    assert.equal(execRes.body.response.commandName, 'Gaussian Blur');
  } finally {
    if (wsSock) wsSock.destroy();
    await bridge.stop();
  }
});

test('Bridge server reassembles fragmented RFC 6455 WebSocket frames and handles contextUpdate', async () => {
  const { decodeWsFrames } = require('../../companion/bridge/bridge-server');
  const fullJson = JSON.stringify({ type: 'contextUpdate', favorites: ['adjust.curves'], context: { hasDocument: true } });
  const buf = Buffer.from(fullJson, 'utf8');
  const mid = Math.floor(buf.length / 2);

  function makeFrame(fin, opcode, payload) {
    const mask = crypto.randomBytes(4);
    const masked = Buffer.alloc(payload.length);
    for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i & 3];
    const header = Buffer.alloc(2);
    header[0] = (fin ? 0x80 : 0x00) | opcode;
    header[1] = 0x80 | payload.length;
    return Buffer.concat([header, mask, masked]);
  }

  const combined = Buffer.concat([
    makeFrame(false, 0x01, buf.subarray(0, mid)),
    makeFrame(true, 0x00, buf.subarray(mid)),
  ]);
  const { messages, remaining } = decodeWsFrames(combined);
  assert.equal(remaining.length, 0);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].fin, false);
  assert.equal(messages[1].fin, true);
  const reassembled = JSON.parse(Buffer.concat([messages[0].payload, messages[1].payload]).toString('utf8'));
  assert.equal(reassembled.type, 'contextUpdate');
  assert.deepEqual(reassembled.favorites, ['adjust.curves']);
});

test('Bridge server syncs theme bidirectionally over authenticated endpoints, persists across restarts, and never triggers command execution', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const tempThemeFile = path.join(os.tmpdir(), `zau-theme-test-${Date.now()}.json`);

  const bridge1 = createBridgeServer({ port: 0, themeFilePath: tempThemeFile });
  const info1 = await bridge1.start();
  let wsSock = null;
  const receivedTypes = [];

  try {
    // 1. Unauthorized GET/POST /theme must return 401
    const unauthGet = await httpRequest(info1.port, '/theme', 'GET', { 'X-ZAU-Token': 'invalid' });
    assert.equal(unauthGet.status, 401);
    const unauthPost = await httpRequest(
      info1.port,
      '/theme',
      'POST',
      { 'X-ZAU-Token': 'invalid', 'Content-Type': 'application/json' },
      { preset: 'ember' }
    );
    assert.equal(unauthPost.status, 401);

    // 2. Connect simulated Photoshop UXP WebSocket client
    const key = crypto.randomBytes(16).toString('base64');
    wsSock = net.createConnection({ host: '127.0.0.1', port: info1.port });
    await new Promise((resolve, reject) => {
      wsSock.once('connect', () => {
        wsSock.write(
          `GET /?token=${info1.token}&role=photoshop HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${info1.port}\r\n` +
          `Upgrade: websocket\r\n` +
          `Connection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${key}\r\n` +
          `Sec-WebSocket-Version: 13\r\n\r\n`
        );
      });
      wsSock.once('data', (chunk) => {
        assert.ok(chunk.toString('utf8').includes('101 Switching Protocols'));
        resolve();
      });
      wsSock.once('error', reject);
    });

    const themeReceivedPromise = new Promise((resolve) => {
      wsSock.on('data', (buf) => {
        let offset = 2;
        let len = buf[1] & 0x7f;
        if (len === 126) {
          len = buf.readUInt16BE(2);
          offset = 4;
        }
        const msg = JSON.parse(buf.subarray(offset, offset + len).toString('utf8'));
        receivedTypes.push(msg.type);
        if (msg.type === 'themeUpdate') resolve(msg);
      });
    });

    // 3. Helper POSTs custom Red/Orange theme to bridge
    const postRes = await httpRequest(
      info1.port,
      '/theme',
      'POST',
      { 'X-ZAU-Token': info1.token, 'Content-Type': 'application/json' },
      {
        theme: {
          preset: 'custom',
          customName: 'Sunset Red',
          accentPrimary: '#FF3D3D',
          accentSecondary: '#FF8A32',
          accentTertiary: '#FFB84D',
          bridgeToken: 'LEAK_ATTEMPT',
        },
        savedCustomThemes: [
          {
            id: 'custom_sunset_red',
            name: 'Sunset Red',
            bridgeToken: 'OUTER_LEAK_ATTEMPT',
            theme: {
              preset: 'custom',
              accentPrimary: '#FF3D3D',
              cornerRadius: 16,
              bridgeToken: 'INNER_LEAK_ATTEMPT',
            },
          },
        ],
      }
    );
    assert.equal(postRes.status, 200);
    assert.equal(postRes.body.ok, true);
    assert.equal(postRes.body.syncedToPhotoshop, true);
    assert.equal(postRes.body.theme.accentPrimary, '#FF3D3D');
    assert.equal('bridgeToken' in postRes.body.theme, false);
    assert.equal(postRes.body.savedCustomThemes.length, 1);
    assert.equal(postRes.body.savedCustomThemes[0].theme.accentPrimary, '#FF3D3D');
    assert.equal(postRes.body.savedCustomThemes[0].theme.cornerRadius, 16);
    assert.equal('bridgeToken' in postRes.body.savedCustomThemes[0], false);
    assert.equal('bridgeToken' in postRes.body.savedCustomThemes[0].theme, false);

    // 4. Photoshop UXP receives themeUpdate and NEVER receives execute
    const pushed = await themeReceivedPromise;
    assert.equal(pushed.type, 'themeUpdate');
    assert.equal(pushed.theme.accentPrimary, '#FF3D3D');
    assert.equal(receivedTypes.includes('execute'), false);

    // 5. Persisted file contains no credentials (including inside savedCustomThemes)
    const rawFile = fs.readFileSync(tempThemeFile, 'utf8');
    assert.equal(rawFile.includes('LEAK_ATTEMPT'), false);
    assert.equal(rawFile.includes('OUTER_LEAK_ATTEMPT'), false);
    assert.equal(rawFile.includes('INNER_LEAK_ATTEMPT'), false);
    assert.equal(rawFile.includes(info1.token), false);
  } finally {
    if (wsSock) wsSock.destroy();
    await bridge1.stop();
  }

  // 6. Simulate bridge restart -> persisted theme loads automatically
  const bridge2 = createBridgeServer({ port: 0, themeFilePath: tempThemeFile });
  const info2 = await bridge2.start();
  try {
    const getRes = await httpRequest(info2.port, '/theme', 'GET', { 'X-ZAU-Token': info2.token });
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.theme.accentPrimary, '#FF3D3D');
    assert.equal(getRes.body.theme.customName, 'Sunset Red');
  } finally {
    await bridge2.stop();
    try { fs.unlinkSync(tempThemeFile); } catch (_) {}
  }
});

test('Safe atomic migration from ZAU Console 2.0.0 preserves token & themes and pairs Photoshop UXP PluginData', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { migrateLegacyZauData, ensurePhotoshopPluginPairing } = require('../../companion/bridge/bridge-server');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vayro-mig-'));
  const fakeLocal = path.join(tmpRoot, 'LocalAppData');
  const fakeAppData = path.join(tmpRoot, 'AppData');
  const legacyDir = path.join(fakeLocal, 'ZAU-Console');
  fs.mkdirSync(legacyDir, { recursive: true });

  const legacyToken = 'a'.repeat(64);
  fs.writeFileSync(path.join(legacyDir, 'bridge-session.json'), JSON.stringify({ host: '127.0.0.1', port: 47821, token: legacyToken }), 'utf8');
  fs.writeFileSync(path.join(legacyDir, 'zau-theme.json'), JSON.stringify({ theme: { preset: 'ember' }, savedCustomThemes: [] }), 'utf8');

  // Seed existing ZAU Console 2.0.0 Photoshop PluginData with Favorites
  const psPluginData = path.join(fakeAppData, 'Adobe', 'UXP', 'PluginsStorage', 'PHSP', '26', 'External', 'com.zau.photoshop.console', 'PluginData');
  fs.mkdirSync(psPluginData, { recursive: true });
  const statePath = path.join(psPluginData, 'zau-console-state.json');
  fs.writeFileSync(statePath, JSON.stringify({ favorites: ['filter.gaussianBlur', 'adjust.curves'], recentCommands: ['tool.brush'], settings: { hotkey: 'Ctrl+Alt+Space' } }), 'utf8');

  try {
    const mig = migrateLegacyZauData({ localAppData: fakeLocal });
    assert.equal(mig.migrated, true);
    assert.ok(mig.backedUp.includes('bridge-session.json'));
    assert.ok(mig.backedUp.includes('zau-theme.json'));

    const targetDir = path.join(fakeLocal, 'VAYRO', 'Quiet Trigger');
    const migratedSession = JSON.parse(fs.readFileSync(path.join(targetDir, 'bridge-session.json'), 'utf8'));
    const migratedTheme = JSON.parse(fs.readFileSync(path.join(targetDir, 'theme.json'), 'utf8'));
    assert.equal(migratedSession.token, legacyToken);
    assert.equal(migratedTheme.theme.preset, 'ember');
    // Legacy directory must remain untouched
    assert.equal(fs.existsSync(path.join(legacyDir, 'bridge-session.json')), true);

    // Pair into Photoshop UXP PluginData without losing Favorites/Recents
    const paired = ensurePhotoshopPluginPairing({ host: '127.0.0.1', port: 47821, token: legacyToken }, { appData: fakeAppData });
    assert.equal(paired.pairedPaths.length, 1);
    const pairedState = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(pairedState.settings.bridgeEnabled, true);
    assert.equal(pairedState.settings.bridgeToken, legacyToken);
    assert.deepEqual(pairedState.favorites, ['filter.gaussianBlur', 'adjust.curves']);
    assert.deepEqual(pairedState.recentCommands, ['tool.brush']);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('BUG-009: Real BridgeClient + StorageManager syncs favorites and custom-theme deletions bidirectionally without invoking full catalog build on contextUpdate', async () => {
  const { BridgeClient } = require('../../photoshop-plugin/src/bridge/bridgeClient');
  const { StorageManager } = require('../../photoshop-plugin/src/storage/storageManager');

  let mem = null;
  const storage = new StorageManager({
    async read() { return mem ? JSON.parse(mem) : null; },
    async write(d) { mem = JSON.stringify(d); },
  });
  await storage.load();
  await storage.saveCustomTheme('To Be Deleted', { accentPrimary: '#FF3D3D', cornerRadius: 24 });
  assert.equal(storage.getSavedCustomThemes().length, 1);

  const bridge = createBridgeServer({ port: 0, themeFilePath: null });
  const info = await bridge.start();

  let fullCatalogCalls = 0;
  let contextSnapshotCalls = 0;
  let connectedResolve;
  const connectedPromise = new Promise((r) => { connectedResolve = r; });

  const client = new BridgeClient({
    onExecuteCommand: async () => ({ ok: true }),
    onFocusSearch: () => {},
    onThemeUpdate: async (nextTheme, nextSavedCustom) => {
      await storage.applyThemeSync(nextTheme, nextSavedCustom);
    },
    onToggleFavorite: async (cmdId) => {
      await storage.toggleFavorite(cmdId);
      return storage.getFavorites();
    },
    onGetContextSnapshot: () => {
      contextSnapshotCalls++;
      return {
        favorites: storage.getFavorites(),
        recentCommands: storage.getRecentCommands(),
        context: { hasDocument: true, documentId: 7 },
      };
    },
    onGetCatalog: () => {
      fullCatalogCalls++;
      return {
        commands: [{ id: 'layer.new', name: 'New Layer', category: 'Layers' }],
        favorites: storage.getFavorites(),
        recentCommands: storage.getRecentCommands(),
        context: { hasDocument: true, documentId: 7 },
        theme: storage.getAuroraTheme(),
        savedCustomThemes: storage.getSavedCustomThemes(),
      };
    },
    onStatusChange: (st) => {
      if (st.status === 'connected') connectedResolve();
    },
  });

  try {
    client.configure({ enabled: true, port: info.port, token: info.token });
    await connectedPromise;
    await new Promise((r) => setTimeout(r, 30));
    const catalogCallsAfterConnect = fullCatalogCalls;
    assert.equal(catalogCallsAfterConnect, 1);

    // Pushing contextUpdate must use lightweight onGetContextSnapshot, NOT full onGetCatalog
    await storage.addFavorite('adjust.curves');
    client.pushContext();
    await new Promise((r) => setTimeout(r, 30));

    assert.equal(contextSnapshotCalls >= 1, true, 'pushContext must call lightweight onGetContextSnapshot');
    assert.equal(fullCatalogCalls, catalogCallsAfterConnect, 'pushContext must not rebuild 98-command catalog');

    const catRes = await httpRequest(info.port, '/catalog', 'GET', { 'X-ZAU-Token': info.token });
    assert.deepEqual(catRes.body.favorites, ['adjust.curves']);

    // Companion deletes all custom themes and POSTs savedCustomThemes: [] -> UXP StorageManager must delete it too
    await httpRequest(
      info.port,
      '/theme',
      'POST',
      { 'X-ZAU-Token': info.token, 'Content-Type': 'application/json' },
      { theme: { preset: 'emerald' }, savedCustomThemes: [] }
    );
    await new Promise((r) => setTimeout(r, 40));

    assert.equal(storage.getAuroraTheme().preset, 'emerald');
    assert.equal(storage.getSavedCustomThemes().length, 0, 'Deleted custom theme must not remain in UXP storage');
  } finally {
    client.disconnect();
    await bridge.stop();
  }
});

test('DATA-004: Bridge server preserves oversized persisted theme.json on load and rejects oversized (>200) POST /theme without losing existing themes', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qt-data004-bridge-'));
  const themeFile = path.join(tmpDir, 'theme.json');
  const persisted202 = Array.from({ length: 202 }, (_, i) => ({
    id: `disk_${i + 1}`,
    name: `Disk ${i + 1}`,
    theme: { preset: 'custom', accentPrimary: '#4EA5FF' },
  }));
  fs.writeFileSync(themeFile, JSON.stringify({ theme: { preset: 'aurora' }, savedCustomThemes: persisted202 }), 'utf8');

  const bridge = createBridgeServer({ port: 0, themeFilePath: themeFile });
  const info = await bridge.start();
  try {
    // 1. Existing oversized persisted theme.json remains recoverable on load
    const getRes = await httpRequest(info.port, '/theme', 'GET', { 'X-ZAU-Token': info.token });
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.savedCustomThemes.length, 202);

    // 2. Replace with 2 valid themes via POST /theme
    const validRes = await httpRequest(
      info.port,
      '/theme',
      'POST',
      { 'X-ZAU-Token': info.token, 'Content-Type': 'application/json' },
      {
        theme: { preset: 'ember' },
        savedCustomThemes: [
          { id: 'keep_1', name: 'Keep 1', theme: { accentPrimary: '#FF3D3D' } },
          { id: 'keep_2', name: 'Keep 2', theme: { accentPrimary: '#18D4E8' } },
        ],
      }
    );
    assert.equal(validRes.status, 200);
    assert.equal(validRes.body.savedCustomThemes.length, 2);

    // 3. Oversized incoming POST /theme (201 themes) MUST be rejected with 400 and keep the 2 existing themes intact
    const over201 = Array.from({ length: 201 }, (_, i) => ({
      id: `over_${i + 1}`,
      name: `Over ${i + 1}`,
      accentPrimary: '#FF0000',
    }));
    const rejectRes = await httpRequest(
      info.port,
      '/theme',
      'POST',
      { 'X-ZAU-Token': info.token, 'Content-Type': 'application/json' },
      { theme: { preset: 'crimson' }, savedCustomThemes: over201 }
    );
    assert.equal(rejectRes.status, 400);
    assert.equal(rejectRes.body.ok, false);
    assert.equal(rejectRes.body.overflowCount, 1);

    const afterReject = await httpRequest(info.port, '/theme', 'GET', { 'X-ZAU-Token': info.token });
    assert.equal(afterReject.body.savedCustomThemes.length, 2, 'Existing valid themes must be preserved after oversized POST /theme rejection');
    assert.equal(afterReject.body.savedCustomThemes[0].id, 'keep_1');
  } finally {
    await bridge.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SEC-001 & SEC-002: Bridge enforces loopback Host, rejects browser Origin, header-only HTTP token, RFC 6455 control frames, payload limits, and session ACLs', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const net = require('net');
  const { decodeWsFrames, saveSessionFile } = require('../../companion/bridge/bridge-server.js');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qt-sec001-'));
  const settingsFile = path.join(tmpDir, 'helper-settings.json');
  const bridge = createBridgeServer({ port: 0, themeFilePath: null, settingsFilePath: settingsFile });
  const info = await bridge.start();
  try {
    // 1. Reject browser Origin header on HTTP (403)
    const originRes = await httpRequest(info.port, '/health', 'GET', {
      'X-ZAU-Token': info.token,
      Origin: 'https://evil.example',
    });
    assert.equal(originRes.status, 403);

    // 2. Reject non-loopback Host header on HTTP (403 DNS rebinding defense)
    const hostRes = await httpRequest(info.port, '/health', 'GET', {
      'X-ZAU-Token': info.token,
      Host: 'evil.example:47821',
    });
    assert.equal(hostRes.status, 403);

    // 3. Reject HTTP ?token= query string auth (401 — header-only on HTTP)
    const queryRes = await httpRequest(info.port, `/health?token=${encodeURIComponent(info.token)}`, 'GET', {});
    assert.equal(queryRes.status, 401);

    // 4. Reject WS upgrade carrying browser Origin header (403)
    const wsOriginStatus = await new Promise((resolve, reject) => {
      const s = net.connect(info.port, '127.0.0.1', () => {
        s.write(
          `GET /?token=${encodeURIComponent(info.token)} HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${info.port}\r\n` +
          'Origin: http://evil.example\r\n' +
          'Upgrade: websocket\r\n' +
          'Connection: Upgrade\r\n' +
          `Sec-WebSocket-Key: ${Buffer.alloc(16, 1).toString('base64')}\r\n` +
          'Sec-WebSocket-Version: 13\r\n\r\n'
        );
      });
      let out = '';
      s.on('data', (d) => { out += d.toString('utf8'); });
      s.on('end', () => resolve(out));
      s.on('close', () => resolve(out));
      s.on('error', reject);
    });
    assert.match(wsOriginStatus, /^HTTP\/1\.1 403 Forbidden/);

    // 5. RFC 6455 §5.5 control frame validation (Ping > 125 bytes and fragmented control frame rejected)
    const oversizedPing = Buffer.concat([Buffer.from([0x89, 126, 0x00, 126]), Buffer.alloc(126, 0x41)]);
    const pingCheck = decodeWsFrames(oversizedPing);
    assert.ok(pingCheck.protocolError);
    assert.equal(pingCheck.closeCode, 1002);

    const fragPing = Buffer.from([0x09, 0x02, 0x68, 0x69]); // fin=false, opcode=0x09
    const fragCheck = decodeWsFrames(fragPing);
    assert.ok(fragCheck.protocolError);
    assert.equal(fragCheck.closeCode, 1002);

    // 6. Oversized WS payload rejected (> 2MB)
    const hugeFrame = Buffer.alloc(10);
    hugeFrame[0] = 0x81;
    hugeFrame[1] = 127;
    hugeFrame.writeBigUInt64BE(BigInt(3 * 1024 * 1024), 2);
    const hugeCheck = decodeWsFrames(hugeFrame);
    assert.ok(hugeCheck.protocolError);
    assert.equal(hugeCheck.closeCode, 1009);

    // 7. SEC-002: saveSessionFile writes session JSON and applies ACL restriction cleanly
    const sessPath = saveSessionFile({ host: '127.0.0.1', port: info.port, token: 't1'.repeat(16) }, tmpDir);
    assert.equal(fs.existsSync(sessPath), true);
  } finally {
    await bridge.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('BUG-007 (Phase 02) & BUG-005: Live token rotation reconnects via onBeforeReconnect and hotkey settings sync over bridge', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { BridgeClient } = require('../../photoshop-plugin/src/bridge/bridgeClient.js');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qt-p02-sync-'));
  const settingsFile = path.join(tmpDir, 'helper-settings.json');
  const tokA = 'a1'.repeat(32);
  const tokB = 'b2'.repeat(32);

  let bridge = createBridgeServer({ port: 0, token: tokA, themeFilePath: null, settingsFilePath: settingsFile });
  let info = await bridge.start();
  let activeToken = tokA;

  const client = new BridgeClient({
    onExecuteCommand: async () => ({ ok: true }),
    onFocusSearch: () => {},
    onGetCatalog: () => ({ commands: [], favorites: [], recentCommands: [], context: null }),
    onThemeUpdate: async () => {},
    onToggleFavorite: async () => [],
    onBeforeReconnect: async () => ({ enabled: true, port: info.port, token: activeToken }),
    reconnectDelayMs: 40,
  });

  try {
    client.configure({ enabled: true, port: info.port, token: tokA });
    for (let i = 0; i < 40 && client.getStatus().status !== 'connected'; i++) {
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.equal(client.getStatus().status, 'connected');

    // BUG-005: Push hotkey setting from UXP -> bridge persists to helper-settings.json
    const pushRes = client.pushSettings({ hotkey: 'Ctrl+Shift+Space' });
    assert.equal(pushRes.dispatched, true);
    await new Promise((r) => setTimeout(r, 50));

    const getSet = await httpRequest(info.port, '/settings', 'GET', { 'X-ZAU-Token': tokA });
    assert.equal(getSet.status, 200);
    assert.equal(getSet.body.settings.hotkey, 'Ctrl+Shift+Space');

    const badSet = await httpRequest(info.port, '/settings', 'POST', { 'X-ZAU-Token': tokA, 'Content-Type': 'application/json' }, { hotkey: 'Alt+F4' });
    assert.equal(badSet.status, 400);

    // BUG-007 Part 2: Rotate bridge token on same port while client stays alive -> client reconciles & reconnects
    const samePort = info.port;
    await bridge.stop();
    activeToken = tokB;
    bridge = createBridgeServer({ port: samePort, token: tokB, themeFilePath: null, settingsFilePath: settingsFile });
    info = await bridge.start();

    for (let i = 0; i < 60 && client.getStatus().status !== 'connected'; i++) {
      await new Promise((r) => setTimeout(r, 30));
    }
    assert.equal(client.getStatus().status, 'connected', 'BridgeClient must reconnect automatically with rotated token');
  } finally {
    client.disconnect();
    await bridge.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('BUG-002, BUG-003 & PERF-001 (Phase 03): Single GET /catalog exposes enriched requirements & settings, and destructive/rename execute cleanly without UXP panel', async () => {
  const { BridgeClient } = require('../../photoshop-plugin/src/bridge/bridgeClient.js');
  const { createDefaultRegistry } = require('../../photoshop-plugin/src/commands/index.js');
  const { CommandExecutor } = require('../../photoshop-plugin/src/core/commandExecutor.js');
  const { setMockEnv } = require('../../photoshop-plugin/src/core/psEnv.js');

  const registry = createDefaultRegistry();
  let renamedTo = null;
  let deletedCalled = false;

  const mockPs = {
    app: {
      version: '26.8.1',
      activeDocument: {
        id: 101,
        title: 'Phase03Doc',
        width: 500,
        height: 400,
        resolution: 72,
        activeLayers: [
          {
            id: 5,
            name: 'OriginalLayer',
            kind: 'pixel',
            locked: false,
            set name(v) { renamedTo = v; },
            get name() { return renamedTo || 'OriginalLayer'; },
            delete: async () => { deletedCalled = true; },
          },
        ],
      },
    },
    core: { executeAsModal: async (fn) => fn({}) },
    action: {
      batchPlay: async (descs) => {
        if (descs[0] && descs[0]._obj === 'delete') deletedCalled = true;
        return [{}];
      },
    },
  };
  setMockEnv({ photoshop: mockPs });

  // Simulate uiState === null (UXP docked panel closed/never opened: confirmDestructive returns false, requestInput returns null)
  const executor = new CommandExecutor({
    getSettings: () => ({ confirmDestructiveActions: true }),
    confirmDestructive: () => Promise.resolve(false),
    requestInput: () => Promise.resolve(null),
  });

  const bridge = createBridgeServer({ port: 0, themeFilePath: null, settingsFilePath: null });
  const info = await bridge.start();

  const client = new BridgeClient({
    onExecuteCommand: async (commandId, opts) => {
      const cmd = registry.getById(commandId);
      return executor.execute(cmd, opts);
    },
    onFocusSearch: () => {},
    onGetCatalog: () => ({
      commands: registry.getAll().map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        destructive: Boolean(c.destructive),
        nonDestructiveTip: c.nonDestructiveTip || null,
        requiresDocument: Boolean(c.requiresDocument),
        requiresLayer: Boolean(c.requiresLayer),
        requiresLayerMask: Boolean(c.requiresLayerMask),
        requiresInput: Boolean(c.requiresInput),
        inputPrompt: c.inputPrompt || null,
      })),
      favorites: [],
      recentCommands: [],
      context: { hasDocument: true, hasActiveLayer: true, layerName: 'OriginalLayer' },
      settings: { confirmDestructiveActions: true, disabledCategories: ['Export'], defaultSearchCategory: 'All' },
    }),
    onThemeUpdate: async () => {},
    onToggleFavorite: async () => [],
  });

  try {
    client.configure({ enabled: true, port: info.port, token: info.token });
    for (let i = 0; i < 40 && client.getStatus().status !== 'connected'; i++) {
      await new Promise((r) => setTimeout(r, 25));
    }
    await new Promise((r) => setTimeout(r, 40));

    // 1. Single GET /catalog includes enriched command metadata + settings
    const cat = await httpRequest(info.port, '/catalog', 'GET', { 'X-ZAU-Token': info.token });
    assert.equal(cat.status, 200);
    assert.equal(cat.body.commands.length, 100);
    assert.equal(cat.body.settings.confirmDestructiveActions, true);
    assert.deepEqual(cat.body.settings.disabledCategories, ['Export']);

    const renameCmd = cat.body.commands.find((c) => c.id === 'layer.rename');
    const deleteCmd = cat.body.commands.find((c) => c.id === 'layer.delete');
    assert.equal(renameCmd.requiresInput, true);
    assert.equal(deleteCmd.destructive, true);

    // 2. BUG-003: Floating palette submits layer.rename with inputValue -> succeeds even when uiState === null
    const renRes = await httpRequest(
      info.port,
      '/execute',
      'POST',
      { 'X-ZAU-Token': info.token, 'Content-Type': 'application/json' },
      { commandId: 'layer.rename', inputValue: 'Hero Renamed', skipConfirmation: true }
    );
    assert.equal(renRes.status, 200);
    assert.equal(renRes.body.response.ok, true);
    assert.equal(renamedTo, 'Hero Renamed');

    // 3. BUG-002: Floating palette confirms destructive command locally & sends skipConfirmation: true -> succeeds even when uiState === null
    const delRes = await httpRequest(
      info.port,
      '/execute',
      'POST',
      { 'X-ZAU-Token': info.token, 'Content-Type': 'application/json' },
      { commandId: 'layer.delete', skipConfirmation: true }
    );
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.response.ok, true);
    assert.equal(deletedCalled, true);
  } finally {
    client.disconnect();
    await bridge.stop();
    setMockEnv(null);
  }
});
