// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const rootDir = path.resolve(__dirname, '..', '..');
const { createBridgeServer } = require(path.join(rootDir, 'companion', 'bridge', 'bridge-server.js'));
const { createDefaultRegistry } = require(path.join(rootDir, 'photoshop-plugin', 'src', 'commands', 'index.js'));
const { SearchEngine } = require(path.join(rootDir, 'photoshop-plugin', 'src', 'search', 'searchEngine.js'));
const { parseQuery } = require(path.join(rootDir, 'photoshop-plugin', 'src', 'search', 'queryParser.js'));

function httpJson(port, token, method, route, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: route,
        method,
        headers: {
          'x-zau-token': token,
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('RC4-AUD-09: bridge POST /settings preserves paletteMode and paused in helper-settings.json', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qt-rc4-settings-'));
  const settingsPath = path.join(tmpDir, 'helper-settings.json');
  fs.writeFileSync(
    settingsPath,
    JSON.stringify({ hotkey: 'Ctrl+Alt+Space', paused: true, paletteMode: 'powershell' }, null, 2),
    'utf8'
  );

  const bridge = createBridgeServer({ port: 0, themeFilePath: null, settingsFilePath: settingsPath });
  const info = await bridge.start();
  try {
    const resp = await httpJson(info.port, info.token, 'POST', '/settings', { hotkey: 'Ctrl+Shift+Space' });
    assert.equal(resp.status, 200);
    assert.equal(resp.json.ok, true);
    assert.equal(resp.json.settings.hotkey, 'Ctrl+Shift+Space');
    assert.equal(resp.json.settings.paused, true);
    assert.equal(resp.json.settings.paletteMode, 'powershell');

    const persisted = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.equal(persisted.hotkey, 'Ctrl+Shift+Space');
    assert.equal(persisted.paused, true);
    assert.equal(persisted.paletteMode, 'powershell');
  } finally {
    await bridge.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('RC4 Phase G: Persian, Arabic, ZWNJ, mixed RTL/LTR and numeric query resolution', () => {
  const engine = new SearchEngine(createDefaultRegistry().getAll());

  // Built-in command search (Persian + English)
  const expectedSearchCases = [
    ['لایه جدید', 'layer.new'],
    ['تغییر نام', 'layer.rename'],
    ['حذف لایه', 'layer.delete'],
    ['کپی لایه', 'layer.duplicate'],
    ['كپي لايه', 'layer.duplicate'], // Arabic Kaf + Arabic Yeh normalization
    ['opacity', 'layer.setOpacity'],
    ['rename', 'layer.rename'],
    ['duplicate layer', 'layer.duplicate'],
  ];

  for (const [query, expectedId] of expectedSearchCases) {
    const results = engine.search(query, { limit: 10 });
    assert.ok(results.length > 0, `Expected search results for "${query}"`);
    const ids = results.slice(0, 5).map((r) => r.command.id);
    assert.ok(ids.includes(expectedId), `Expected "${expectedId}" in top 5 for "${query}", got ${JSON.stringify(ids)}`);
  }

  // Typed command & target parser cases
  const p1 = parseQuery('شفافیت ۵۰');
  assert.equal(p1.kind, 'valid_intent');
  assert.equal(p1.commandSpec.id, 'layer.setOpacity');
  assert.equal(p1.arg.value, 50);

  const p2 = parseQuery('شفافیت 50');
  assert.equal(p2.kind, 'valid_intent');
  assert.equal(p2.arg.value, 50);

  const p3 = parseQuery('opacity 50');
  assert.equal(p3.kind, 'valid_intent');
  assert.equal(p3.arg.value, 50);

  const p4 = parseQuery('@لوگو');
  assert.equal(p4.kind, 'layer_search');
  assert.equal(p4.target.prefix, '@');

  const p5 = parseQuery('@"گروه اصلی"');
  assert.equal(p5.kind, 'layer_search');
  assert.equal(parseQuery('@گروه اصلی').kind, 'incomplete'); // Unquoted multi-word trailing token is strictly incomplete

  const p6 = parseQuery('#پروژه');
  assert.equal(p6.kind, 'document_search');
  assert.equal(p6.target.prefix, '#');

  const p7 = parseQuery('@"Brand / لوگو"');
  assert.equal(p7.kind, 'layer_search');
  assert.ok(p7.target.normalized.includes('brand'));

  // Arabic-Indic digits
  const p8 = parseQuery('شفافیت ٣٥');
  assert.equal(p8.kind, 'valid_intent');
  assert.equal(p8.arg.value, 35);
});

test('RC4 Phase I: Offline Photoshop returns structured 502 error without hanging or crashing', async () => {
  const bridge = createBridgeServer({ port: 0, themeFilePath: null, settingsFilePath: null });
  const info = await bridge.start();
  try {
    const health = await httpJson(info.port, info.token, 'GET', '/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.photoshopConnected, false);

    const execRes = await httpJson(info.port, info.token, 'POST', '/execute', {
      commandId: 'layer.new',
      operationId: 'rc4-op-offline-1',
    });
    assert.equal(execRes.status, 502);
    assert.equal(execRes.json.ok, false);
    assert.match(execRes.json.error, /not connected/i);
  } finally {
    await bridge.stop();
  }
});

test('RC4 Phase I/A: Helper preserves reversible PowerShell fallback and Resident has single-instance Mutex', () => {
  const helperSrc = fs.readFileSync(path.join(rootDir, 'companion', 'tray', 'QuietTriggerHelper.cs'), 'utf8');
  assert.match(helperSrc, /StartResidentSupervisor/);
  assert.match(helperSrc, /_config\.PaletteMode == "resident" && File\.Exists\(residentExe\)/);
  assert.match(helperSrc, /Reversible PowerShell -Once fallback/);

  const residentSrc = fs.readFileSync(path.join(rootDir, 'companion', 'tray', 'ResidentPalette.cs'), 'utf8');
  assert.match(residentSrc, /VAYRO_QuietTrigger_ResidentMutex_v3/);
  assert.match(residentSrc, /VirtualizationMode\.Recycling/);
  assert.match(residentSrc, /req\.Proxy = null/);
  assert.match(residentSrc, /"operationId", opId/);
});
