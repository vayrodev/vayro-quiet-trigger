// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

const { createBridgeServer } = require('../../companion/bridge/bridge-server.js');
const { BridgeClient } = require('../../photoshop-plugin/src/bridge/bridgeClient.js');
const { createDefaultRegistry } = require('../../photoshop-plugin/src/commands/index.js');
const { CommandExecutor } = require('../../photoshop-plugin/src/core/commandExecutor.js');
const { TargetIndex } = require('../../photoshop-plugin/src/core/targetIndex.js');
const { setMockEnv } = require('../../photoshop-plugin/src/core/psEnv.js');

function httpRequest({ port, method, path, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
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

test('V3 Bridge Protocol: /health capabilities, /parse, /targets, and panel-closed targeted /execute (Two-Logo flow)', async () => {
  const headerLogo = { id: 101, name: 'Logo', kind: 'pixel', opacity: 100, fillOpacity: 100, visible: true, locked: false };
  const footerLogo = { id: 202, name: 'Logo', kind: 'pixel', opacity: 100, fillOpacity: 100, visible: true, locked: false };
  const doc1 = {
    id: 10,
    title: 'Campaign.psd',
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

  setMockEnv({
    photoshop: {
      app: { version: '26.8.1', activeDocument: doc1, documents: [doc1] },
      core: { executeAsModal: async (fn) => fn({}) },
      action: { batchPlay: async () => [{}] },
    },
  });

  const bridge = createBridgeServer({ port: 0, themeFilePath: null, settingsFilePath: null });
  const info = await bridge.start();
  const headers = { 'x-zau-token': info.token, 'content-type': 'application/json' };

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
      return {
        ok: idx.ok,
        kind: 'layer',
        revision: idx.revision,
        layers: targetIndex.searchLayers({ normalized: query }, { limit }),
      };
    },
    onExecuteCommand: async (commandId, opts) => {
      const cmd = registry.getById(commandId);
      return executor.execute(cmd, opts);
    },
    onRepeatLast: async () => executor.repeatLastCommand(registry),
    reconnectDelayMs: 50,
  });

  try {
    client.configure({ enabled: true, port: info.port, token: info.token });
    await new Promise((r) => setTimeout(r, 100));

    // 1. /health reports protocolVersion 3 & capabilities
    const health = await httpRequest({ port: info.port, method: 'GET', path: '/health', headers });
    assert.equal(health.status, 200);
    assert.equal(health.body.protocolVersion, 3);
    assert.ok(health.body.capabilities.includes('typedCommands'));
    assert.ok(health.body.capabilities.includes('targetIndex'));

    // 2. /parse uses single authoritative parser
    const parsedOk = await httpRequest({
      port: info.port,
      method: 'POST',
      path: '/parse',
      headers,
      body: { query: '@logo opacity 35' },
    });
    assert.equal(parsedOk.status, 200);
    assert.equal(parsedOk.body.parsed.kind, 'valid_intent');
    assert.equal(parsedOk.body.parsed.arg.value, 35);

    const parsedBad = await httpRequest({
      port: info.port,
      method: 'POST',
      path: '/parse',
      headers,
      body: { query: 'opacity 120' },
    });
    assert.equal(parsedBad.body.parsed.kind, 'invalid_input');

    // 3. /targets lazily indexes and returns both Logo layers
    const targets = await httpRequest({
      port: info.port,
      method: 'GET',
      path: '/targets?kind=layer&q=logo',
      headers,
    });
    assert.equal(targets.status, 200);
    assert.equal(targets.body.layers.length, 2);
    assert.equal(targets.body.layers[1].pathDisplay, 'Brand / Footer / Logo');

    // 4. /execute with explicit Footer target (simulating docked panel closed!)
    const execRes = await httpRequest({
      port: info.port,
      method: 'POST',
      path: '/execute',
      headers,
      body: {
        commandId: 'layer.setOpacity',
        typedArgs: { value: 35, unit: '%' },
        target: { documentId: doc1.id, layerId: footerLogo.id, expectedName: 'Logo' },
      },
    });
    assert.equal(execRes.status, 200);
    assert.equal(execRes.body.response.ok, true);
    assert.equal(footerLogo.opacity, 35, 'Footer Logo must change to 35% even when panel is closed');
    assert.equal(headerLogo.opacity, 100, 'Header Logo must remain untouched');

    // 5. /repeat-last applies 35% to active layer (Header Logo) without replaying Footer ID
    const repRes = await httpRequest({
      port: info.port,
      method: 'POST',
      path: '/repeat-last',
      headers,
      body: {},
    });
    assert.equal(repRes.status, 200);
    assert.equal(repRes.body.response.ok, true);
    assert.equal(headerLogo.opacity, 35);
  } finally {
    client.disconnect();
    await bridge.stop();
    setMockEnv(null);
  }
});
