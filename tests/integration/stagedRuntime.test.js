// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const { BridgeClient } = require('../../photoshop-plugin/src/bridge/bridgeClient.js');
const { createDefaultRegistry } = require('../../photoshop-plugin/src/commands/index.js');
const { CommandExecutor } = require('../../photoshop-plugin/src/core/commandExecutor.js');
const { TargetIndex } = require('../../photoshop-plugin/src/core/targetIndex.js');
const { setMockEnv } = require('../../photoshop-plugin/src/core/psEnv.js');
const { buildCcx, collectEntries } = require('../../scripts/build/build-ccx.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function httpRequest({ port, method, reqPath, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: reqPath, headers }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch (_) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body !== null) req.write(JSON.stringify(body));
    req.end();
  });
}

test('RC1 §1: Staged installed runtime (outside repo, spaces + Persian path) resolves /parse & /execute with zero source-tree fallback', async () => {
  // 1. Verify installer/quiet-trigger.iss explicitly stages all transitive bridge runtime dependencies
  const issText = fs.readFileSync(path.join(REPO_ROOT, 'installer', 'quiet-trigger.iss'), 'utf8');
  const requiredIssFiles = [
    'companion\\bridge\\bridge-server.js',
    'photoshop-plugin\\src\\theme\\themeSystem.js',
    'photoshop-plugin\\src\\search\\queryParser.js',
    'photoshop-plugin\\src\\search\\persianAliases.js',
    'photoshop-plugin\\src\\commands\\typedCommandSchema.js',
  ];
  for (const rel of requiredIssFiles) {
    assert.ok(issText.includes(rel), `installer/quiet-trigger.iss must stage ${rel}`);
  }

  // 2. Stage ONLY the exact installed layout into an isolated temp dir with spaces & Persian characters
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'QT Staged تست '));
  const stagedApp = path.join(tmpBase, 'Quiet Trigger');
  const isolatedLocalAppData = path.join(tmpBase, 'LocalAppData');
  const isolatedAppData = path.join(tmpBase, 'AppData');
  fs.mkdirSync(isolatedLocalAppData, { recursive: true });
  fs.mkdirSync(isolatedAppData, { recursive: true });

  const copyPairs = [
    ['companion/bridge/bridge-server.js', 'bridge/bridge-server.js'],
    ['photoshop-plugin/src/theme/themeSystem.js', 'src/theme/themeSystem.js'],
    ['photoshop-plugin/src/search/queryParser.js', 'src/search/queryParser.js'],
    ['photoshop-plugin/src/search/persianAliases.js', 'src/search/persianAliases.js'],
    ['photoshop-plugin/src/commands/typedCommandSchema.js', 'src/commands/typedCommandSchema.js'],
  ];
  for (const [srcRel, dstRel] of copyPairs) {
    const dst = path.join(stagedApp, dstRel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(REPO_ROOT, srcRel), dst);
  }

  // Pick a random free port so we never collide with any live bridge on 47821
  const probeSrv = http.createServer();
  await new Promise((r) => probeSrv.listen(0, '127.0.0.1', r));
  const testPort = probeSrv.address().port;
  await new Promise((r) => probeSrv.close(r));

  const child = spawn(
    process.execPath,
    [path.join(stagedApp, 'bridge', 'bridge-server.js'), '--port', String(testPort), '--silent'],
    {
      cwd: stagedApp,
      env: {
        ...process.env,
        NODE_PATH: '',
        LOCALAPPDATA: isolatedLocalAppData,
        APPDATA: isolatedAppData,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  let stderrBuf = '';
  child.stderr.on('data', (d) => (stderrBuf += d.toString()));

  // Wait for bridge-session.json in isolatedLocalAppData
  const sessionPath = path.join(isolatedLocalAppData, 'VAYRO', 'Quiet Trigger', 'bridge-session.json');
  let session = null;
  for (let i = 0; i < 60; i++) {
    if (fs.existsSync(sessionPath)) {
      try {
        session = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
        if (session && session.token) break;
      } catch (_) {}
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(session && session.token, `Staged bridge failed to write session file. stderr=${stderrBuf}`);

  const headers = { 'x-zau-token': session.token, 'content-type': 'application/json' };

  // Mock Photoshop with Section 2 Two-Logo doc (Header 82%, Footer 64%) + control doc
  const headerLogo = { id: 101, name: 'Logo', kind: 'pixel', opacity: 82, fillOpacity: 100, visible: true, locked: false };
  const footerLogo = { id: 202, name: 'Logo', kind: 'pixel', opacity: 64, fillOpacity: 100, visible: true, locked: false };
  const controlLogo = { id: 303, name: 'Logo', kind: 'pixel', opacity: 90, fillOpacity: 100, visible: true, locked: false };
  const doc1 = {
    id: 10,
    title: 'Main.psd',
    width: 1920,
    height: 1080,
    resolution: 72,
    mode: 'RGBColorMode',
    activeLayers: [headerLogo],
    layers: [
      {
        id: 1,
        name: 'Brand',
        kind: 'group',
        visible: true,
        locked: false,
        layers: [
          { id: 100, name: 'Header', kind: 'group', visible: true, locked: false, layers: [headerLogo] },
          { id: 200, name: 'Footer', kind: 'group', visible: true, locked: false, layers: [footerLogo] },
        ],
      },
    ],
  };
  const doc2 = {
    id: 20,
    title: 'Control.psd',
    width: 1000,
    height: 1000,
    resolution: 72,
    mode: 'RGBColorMode',
    activeLayers: [controlLogo],
    layers: [controlLogo],
  };

  setMockEnv({
    photoshop: {
      app: { version: '26.8.1', activeDocument: doc1, documents: [doc1, doc2] },
      core: { executeAsModal: async (fn) => fn({}) },
      action: { batchPlay: async () => [{}] },
    },
  });

  const registry = createDefaultRegistry();
  const targetIndex = new TargetIndex();
  const executor = new CommandExecutor();
  const client = new BridgeClient({
    onGetCatalog: () => ({
      commands: registry.getAll().map((c) => ({ id: c.id, name: c.name, category: c.category })),
      favorites: [],
      recentCommands: [],
      context: { hasDocument: true, documentId: doc1.id, documentName: doc1.title, hasActiveLayer: true, layerName: 'Logo' },
    }),
    onGetTargets: async ({ kind, query, limit }) => {
      if (kind === 'document') {
        return { ok: true, kind: 'document', documents: targetIndex.searchDocuments({ normalized: query }, { limit }) };
      }
      const idx = await targetIndex.ensureLayerIndex();
      return { ok: idx.ok, kind: 'layer', revision: idx.revision, layers: targetIndex.searchLayers({ normalized: query }, { limit }) };
    },
    onExecuteCommand: async (commandId, opts) => executor.execute(registry.getById(commandId), opts),
    reconnectDelayMs: 50,
  });

  try {
    // Health & protocolVersion check
    const health = await httpRequest({ port: testPort, method: 'GET', reqPath: '/health', headers });
    assert.equal(health.status, 200);
    assert.equal(health.body.protocolVersion, 3);

    // /parse must resolve from staged src/ (NO 501!)
    const pEn = await httpRequest({ port: testPort, method: 'POST', reqPath: '/parse', headers, body: { query: '@logo opacity 35' } });
    assert.equal(pEn.status, 200);
    assert.equal(pEn.body.parsed.kind, 'valid_intent');
    assert.equal(pEn.body.parsed.arg.value, 35);

    const pFa = await httpRequest({ port: testPort, method: 'POST', reqPath: '/parse', headers, body: { query: '@لوگو شفافیت ۳۵' } });
    assert.equal(pFa.status, 200);
    assert.equal(pFa.body.parsed.kind, 'valid_intent');
    assert.equal(pFa.body.parsed.arg.value, 35);

    const pBad = await httpRequest({ port: testPort, method: 'POST', reqPath: '/parse', headers, body: { query: 'opacity 120' } });
    assert.equal(pBad.status, 200);
    assert.equal(pBad.body.parsed.kind, 'invalid_input');

    // Connect simulated UXP client (panel closed)
    client.configure({ enabled: true, port: testPort, token: session.token });
    await new Promise((r) => setTimeout(r, 120));

    // Targeted execution on Footer Logo (64% -> 35%), Header (82%) & Control doc (90%) untouched
    const execRes = await httpRequest({
      port: testPort,
      method: 'POST',
      reqPath: '/execute',
      headers,
      body: {
        commandId: 'layer.setOpacity',
        typedArgs: { value: 35, unit: '%' },
        target: { documentId: doc1.id, layerId: footerLogo.id, expectedName: 'Logo' },
      },
    });
    assert.equal(execRes.status, 200);
    assert.equal(execRes.body.response.ok, true);
    assert.equal(footerLogo.opacity, 35);
    assert.equal(headerLogo.opacity, 82);
    assert.equal(controlLogo.opacity, 90);

    // Stale v2 companion protocol rejection test directly on BridgeClient._handleMessage
    let sentBack = null;
    const origSend = client._send.bind(client);
    client._send = (obj) => { sentBack = obj; };
    await client._handleMessage({
      type: 'execute',
      protocolVersion: 2,
      requestId: 'stale-v2-req',
      commandId: 'layer.setOpacity',
      typedArgs: { value: 10, unit: '%' },
      target: { documentId: doc1.id, layerId: headerLogo.id },
    });
    client._send = origSend;
    assert.ok(sentBack && sentBack.result && sentBack.result.incompatibleVersion === true);
    assert.equal(headerLogo.opacity, 82, 'Stale v2 companion must never mutate active layer');
  } finally {
    client.disconnect();
    child.kill();
    setMockEnv(null);
    await new Promise((r) => setTimeout(r, 80));
    try { fs.rmSync(tmpBase, { recursive: true, force: true }); } catch (_) {}
  }
});

test('RC1 §1.5: Built CCX archive inventory contains manifest, entrypoint, icons, and all v3 JS modules', () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'qt-ccx-verify-'));
  try {
    const info = buildCcx({ outDir: tmpOut });
    assert.ok(fs.existsSync(info.outPath));
    assert.ok(info.bytes > 50000);
    const entries = collectEntries(path.join(REPO_ROOT, 'photoshop-plugin'), [
      'manifest.json', 'index.html', 'index.js', 'styles.css', 'src', 'assets/icons',
    ]).map((e) => e.rel);

    const requiredEntries = [
      'manifest.json',
      'index.html',
      'index.js',
      'styles.css',
      'assets/icons/icon-48.png',
      'assets/icons/icon-dark-23.png',
      'assets/icons/icon-light-23.png',
      'src/commands/typedCommandSchema.js',
      'src/search/queryParser.js',
      'src/core/targetIndex.js',
      'src/core/targetOperations.js',
      'src/core/devTiming.js',
      'src/commands/userActions.js',
    ];
    for (const req of requiredEntries) {
      assert.ok(entries.includes(req), `CCX missing required entry: ${req}`);
    }
  } finally {
    try { fs.rmSync(tmpOut, { recursive: true, force: true }); } catch (_) {}
  }
});
