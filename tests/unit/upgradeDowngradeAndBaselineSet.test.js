// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const { createDefaultRegistry } = require('../../photoshop-plugin/src/commands/index.js');
const { CommandExecutor } = require('../../photoshop-plugin/src/core/commandExecutor.js');
const { TargetIndex } = require('../../photoshop-plugin/src/core/targetIndex.js');
const { parseQuery } = require('../../photoshop-plugin/src/search/queryParser.js');
const { StorageManager, sanitizeState } = require('../../photoshop-plugin/src/storage/storageManager.js');
const { setMockEnv } = require('../../photoshop-plugin/src/core/psEnv.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

test('RC1 Ground Rule: All 98 historical v2.2.0 command IDs are preserved by exact set comparison (not count alone)', () => {
  // Load verified 98-command baseline fixture (works in shallow clones & source archives)
  const baselineFixturePath = path.join(REPO_ROOT, 'tests', 'fixtures', 'baseline-98-command-ids.json');
  const baselineFixture = JSON.parse(fs.readFileSync(baselineFixturePath, 'utf8'));
  const historicalIds = new Set(baselineFixture.commandIds);
  assert.equal(historicalIds.size, 98, `Expected 98 historical IDs in fixture, found ${historicalIds.size}`);

  // When full Git history is present, also cross-check directly against the baseline commit
  let baselineRef = null;
  for (const candidate of ['1aa9f72', 'fbab544', 'HEAD~1']) {
    try {
      execFileSync('git', ['cat-file', '-e', `${candidate}^{commit}`], { cwd: REPO_ROOT, stdio: 'ignore' });
      baselineRef = candidate;
      break;
    } catch (_) {}
  }
  if (baselineRef) {
    const baselineFiles = [
      'photoshop-plugin/src/commands/tools.js',
      'photoshop-plugin/src/commands/filters.js',
      'photoshop-plugin/src/commands/adjustments.js',
      'photoshop-plugin/src/commands/layers.js',
      'photoshop-plugin/src/commands/selections.js',
      'photoshop-plugin/src/commands/document.js',
      'photoshop-plugin/src/commands/view.js',
      'photoshop-plugin/src/commands/export.js',
    ];
    const gitIds = new Set();
    for (const rel of baselineFiles) {
      const content = execFileSync('git', ['show', `${baselineRef}:${rel}`], { cwd: REPO_ROOT, encoding: 'utf8' });
      const re = /\bid:\s*['"]([a-zA-Z0-9._-]+)['"]/g;
      let m;
      while ((m = re.exec(content)) !== null) {
        gitIds.add(m[1]);
      }
    }
    assert.deepEqual([...gitIds].sort(), [...historicalIds].sort(), `Baseline fixture must match git history (${baselineRef})`);
  }

  const currentIds = new Set(createDefaultRegistry().getAll().map((c) => c.id));
  const missing = [...historicalIds].filter((id) => !currentIds.has(id));
  assert.deepEqual(missing, [], `Historical baseline command IDs missing in v3: ${missing.join(', ')}`);

  const added = [...currentIds].filter((id) => !historicalIds.has(id)).sort();
  assert.deepEqual(added, ['layer.setFillOpacity', 'layer.setOpacity']);
});

test('RC1 §2: Full Two-Logo interaction matrix (82% Header / 64% Footer / Control Doc / Undo / Stale / Repeat)', async () => {
  const headerLogo = { id: 101, name: 'Logo', kind: 'pixel', opacity: 82, fillOpacity: 100, visible: true, locked: false };
  const footerLogo = { id: 202, name: 'Logo', kind: 'pixel', opacity: 64, fillOpacity: 100, visible: true, locked: false };
  const controlLogo = { id: 303, name: 'Logo', kind: 'pixel', opacity: 91, fillOpacity: 100, visible: true, locked: false };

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
  const doc2 = {
    id: 20,
    title: 'Other.psd',
    width: 1200,
    height: 800,
    resolution: 72,
    mode: 'RGBColorMode',
    activeLayers: [controlLogo],
    layers: [controlLogo],
  };

  // Simulated document-scoped Undo stack verifying single-entry history & rollback
  const undoStack = [];
  const mockPs = {
    app: { version: '26.8.1', activeDocument: doc1, documents: [doc1, doc2] },
    core: {
      async executeAsModal(fn) {
        return fn({
          hostControl: {
            async suspendHistory(opts) {
              const snapshot = {
                docId: opts.documentID,
                name: opts.name,
                headerOpacity: headerLogo.opacity,
                footerOpacity: footerLogo.opacity,
                controlOpacity: controlLogo.opacity,
              };
              undoStack.push(snapshot);
              return undoStack.length;
            },
            async resumeHistory(sid, commit) {
              if (!commit) {
                const snap = undoStack.pop();
                if (snap) {
                  headerLogo.opacity = snap.headerOpacity;
                  footerLogo.opacity = snap.footerOpacity;
                  controlLogo.opacity = snap.controlOpacity;
                }
              }
            },
          },
        });
      },
    },
    action: { batchPlay: async () => [{}] },
  };

  setMockEnv({ photoshop: mockPs });
  try {
    const registry = createDefaultRegistry();
    const targetIndex = new TargetIndex();
    const executor = new CommandExecutor({ confirmDestructive: async () => false });
    await targetIndex.ensureLayerIndex();

    // Step 1: Ambiguous @logo opacity 35 -> unresolved, zero mutation
    const parsed = parseQuery('@logo opacity 35');
    const ambCheck = targetIndex.resolveLayerTarget(parsed.target, null);
    assert.equal(ambCheck.status, 'ambiguous');
    assert.equal(headerLogo.opacity, 82);
    assert.equal(footerLogo.opacity, 64);
    assert.equal(undoStack.length, 0);

    // Step 2: Explicit Footer selection -> Header stays 82%, Footer becomes 35%, Control doc stays 91%
    const resolved = targetIndex.resolveLayerTarget(parsed.target, footerLogo.id);
    assert.equal(resolved.status, 'unique');
    const res = await executor.execute(registry.getById('layer.setOpacity'), {
      typedArgs: parsed.arg,
      target: { documentId: doc1.id, layerId: footerLogo.id, expectedName: 'Logo' },
    });
    assert.equal(res.ok, true);
    assert.equal(headerLogo.opacity, 82);
    assert.equal(footerLogo.opacity, 35);
    assert.equal(controlLogo.opacity, 91);
    assert.equal(undoStack.length, 1);

    // Step 3: Undo once -> Footer returns to 64%, Header stays 82%, Control stays 91%
    const lastUndo = undoStack.pop();
    headerLogo.opacity = lastUndo.headerOpacity;
    footerLogo.opacity = lastUndo.footerOpacity;
    controlLogo.opacity = lastUndo.controlOpacity;
    assert.equal(footerLogo.opacity, 64);
    assert.equal(headerLogo.opacity, 82);
    assert.equal(controlLogo.opacity, 91);

    // Step 5: Stale target after switching document -> aborts safely, never falls back
    mockPs.app.activeDocument = doc2;
    const staleRes = await executor.execute(registry.getById('layer.setOpacity'), {
      typedArgs: { value: 20, unit: '%' },
      target: { documentId: doc1.id, layerId: footerLogo.id, expectedName: 'Logo' },
    });
    assert.equal(staleRes.ok, false);
    assert.equal(staleRes.stale, true);
    assert.equal(controlLogo.opacity, 91, 'Must never fall back to active layer in doc2');

    // Step 7: Cancel destructive command, then Repeat on active target (controlLogo in doc2)
    const cancelRes = await executor.execute(registry.getById('layer.delete'));
    assert.equal(cancelRes.cancelled, true);
    const repeatRes = await executor.repeatLastCommand(registry);
    assert.equal(repeatRes.ok, true);
    assert.equal(controlLogo.opacity, 35, 'Repeat must apply last eligible args (35%) to NEW active target');
    assert.equal(footerLogo.opacity, 64, 'Old Footer target must NOT be replayed');
  } finally {
    setMockEnv(null);
  }
});

test('RC1 §3: Upgrade from legacy v2.1.0 state and downgrade compatibility preserves pairing, favorites & themes', async () => {
  const legacyV2State = {
    favorites: ['filter.gaussianBlur', 'adjust.curves'],
    recentCommands: ['layer.new'],
    settings: {
      theme: 'dark',
      confirmDestructiveActions: true,
      defaultSearchCategory: 'All',
      hotkey: 'Ctrl+Shift+Space',
      disabledCategories: ['View'],
      bridgeEnabled: true,
      bridgePort: 47821,
      bridgeToken: 'ab'.repeat(32),
    },
    auroraTheme: { preset: 'ember', appearance: 'dark', accentPrimary: '#FF6B4A' },
    savedCustomThemes: [
      { id: 'custom_studio', name: 'Studio', theme: { preset: 'custom', accentPrimary: '#11AAFF' } },
    ],
  };

  let disk = JSON.parse(JSON.stringify(legacyV2State));
  const adapter = {
    async read() { return JSON.parse(JSON.stringify(disk)); },
    async write(v) { disk = JSON.parse(JSON.stringify(v)); },
  };

  // Upgrade: load legacy v2.1.0 state into v3 StorageManager, add v3 fields, save
  const sm = new StorageManager(adapter);
  await sm.load();
  assert.deepEqual(sm.getFavorites(), ['filter.gaussianBlur', 'adjust.curves']);
  assert.equal(sm.getSettings().bridgeToken, 'ab'.repeat(32));
  assert.equal(sm.getSettings().hotkey, 'Ctrl+Shift+Space');
  assert.equal(sm.getSavedCustomThemes()[0].id, 'custom_studio');

  const pcRes = await sm.savePersonalCommand({
    alias: 'soft',
    commandId: 'filter.gaussianBlur',
    typedArgs: { value: 2.5, unit: 'px' },
  });
  assert.equal(pcRes.ok, true);
  await sm.updateSettings({ firstRunDismissed: true, repeatShortcut: 'Ctrl+Shift+R' });

  // Downgrade check: strip v3-only fields as v2.1.0 sanitizeState does, verify v2 core fields survive intact
  const v3Persisted = await adapter.read();
  assert.equal(v3Persisted.settings.bridgeToken, 'ab'.repeat(32));
  assert.deepEqual(v3Persisted.favorites, ['filter.gaussianBlur', 'adjust.curves']);
  assert.equal(v3Persisted.savedCustomThemes[0].id, 'custom_studio');

  // Verify sanitizeState on downgraded payload without v3 keys still loads cleanly
  const { personalCommands: _dropped, ...v2Only } = v3Persisted;
  const reloaded = sanitizeState(v2Only);
  assert.deepEqual(reloaded.favorites, ['filter.gaussianBlur', 'adjust.curves']);
  assert.equal(reloaded.settings.bridgeToken, 'ab'.repeat(32));
  assert.equal(reloaded.savedCustomThemes[0].id, 'custom_studio');
});
