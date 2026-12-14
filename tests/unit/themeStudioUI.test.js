// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { setMockEnv } = require('../../photoshop-plugin/src/core/psEnv');
const { StorageManager } = require('../../photoshop-plugin/src/storage/storageManager');
const { ThemeStudioUI } = require('../../photoshop-plugin/src/ui/themeStudioUI');

test('DATA-005 & DATA-003: ThemeStudioUI reports honest persistence/sync status across success, failure, degraded fallback, soft/hard limits, and recovery without losing draft', async () => {
  let failWrite = false;
  let diskBlob = null;
  const adapter = {
    async read() { return diskBlob ? JSON.parse(diskBlob) : null; },
    async write(d) {
      if (failWrite) throw new Error('EACCES disk read-only');
      diskBlob = JSON.stringify(d);
    },
  };

  const storage = new StorageManager(adapter);
  await storage.load();

  let bridgeDispatched = false;
  const studio = new ThemeStudioUI({
    storage,
    onPreviewTheme: () => {},
    onCommitTheme: async () => ({ bridgeDispatched }),
  });

  // 1. Durable local save when companion bridge is disconnected MUST NOT claim "synchronized"
  studio.beginEdit();
  studio._draft.accentPrimary = '#FF3D3D';
  studio._customNameInput = 'A-B';
  const saveRes1 = await studio.commitSaveCustom();
  assert.equal(saveRes1.ok, true);
  assert.match(studio._statusMsg, /saved/i);
  assert.equal(/synchronized/i.test(studio._statusMsg), false, 'Must not claim synchronized when bridge is disconnected');

  // 2. Saving distinct colliding name 'A B' creates a second theme rather than overwriting 'A-B'
  studio._draft.accentPrimary = '#00FF00';
  studio._customNameInput = 'A B';
  await studio.commitSaveCustom();
  assert.equal(storage.getSavedCustomThemes().length, 2);

  // 3. Apply Theme when bridge IS dispatched distinguishes dispatched update from false "synchronized"
  bridgeDispatched = true;
  await studio.commitApplyTheme();
  assert.match(studio._statusMsg, /saved locally/i);
  assert.equal(/synchronized/i.test(studio._statusMsg), false, 'Must not claim confirmed synchronization on fire-and-forget pushTheme');

  // 4. Total persistence failure MUST NOT claim saved to disk AND must preserve unsaved draft for retry
  failWrite = true;
  studio._draft.accentPrimary = '#AA55FF';
  studio._customNameInput = 'Unsaved Draft';
  const failSave = await studio.commitSaveCustom();
  assert.equal(failSave.ok, false);
  assert.match(studio._statusMsg, /in memory only|could not save/i);
  assert.equal(/Saved & applied/i.test(studio._statusMsg), false);
  assert.equal(studio._draft.accentPrimary, '#AA55FF', 'Draft must be preserved on persistence failure');
  assert.equal(studio._customNameInput, 'Unsaved Draft');

  // Apply failure & Delete failure also report in-memory-only truthfully
  const failApply = await studio.commitApplyTheme();
  assert.equal(failApply.ok, false);
  assert.match(studio._statusMsg, /in memory only|could not save/i);

  const firstId = storage.getSavedCustomThemes()[0].id;
  const failDel = await studio.commitDeleteCustom(firstId);
  assert.equal(failDel.ok, false);
  assert.match(studio._statusMsg, /in memory only|could not save/i);

  // 5. Recovery: subsequent save after disk recovers succeeds cleanly
  failWrite = false;
  const recovered = await studio.commitSaveCustom();
  assert.equal(recovered.ok, true);
  assert.match(studio._statusMsg, /saved/i);

  // 6. Soft-limit warning (>12 themes) is surfaced cleanly in Theme Studio status
  for (let i = 0; i < 12; i++) {
    studio._customNameInput = `Palette ${i + 1}`;
    await studio.commitSaveCustom();
  }
  assert.match(studio._statusMsg, /12|limit|preserved/i);

  // 7. Hard-limit error (>=200 themes) is handled cleanly without unhandled rejection and preserves draft
  const twoHundred = Array.from({ length: 200 }, (_, i) => ({
    id: `cap_${i + 1}`,
    name: `Cap ${i + 1}`,
    theme: { preset: 'custom', accentPrimary: '#4EA5FF' },
  }));
  await storage.applyThemeSync({ preset: 'aurora' }, twoHundred);
  studio._draft.accentPrimary = '#FF9900';
  studio._customNameInput = 'Theme 201';
  const hardLimitRes = await studio.commitSaveCustom();
  assert.equal(hardLimitRes.ok, false);
  assert.match(studio._statusMsg, /200|maximum|limit/i);
  assert.equal(studio._draft.accentPrimary, '#FF9900');

  // 8. Degraded fallback persistence (UXP primary fails, localStorage succeeds) reports fallback clearly
  const prevLS = global.localStorage;
  try {
    const lsMap = new Map();
    global.localStorage = {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => lsMap.set(k, String(v)),
    };
    setMockEnv({
      uxp: {
        storage: {
          localFileSystem: {
            async getDataFolder() {
              return {
                async getEntry() { throw new Error('ENOENT'); },
                async createFile() { throw new Error('EPERM read-only'); },
              };
            },
          },
        },
      },
    });
    const dualStorage = new StorageManager(null);
    await dualStorage.load();
    const dualStudio = new ThemeStudioUI({ storage: dualStorage });
    dualStudio.beginEdit();
    dualStudio._draft.accentPrimary = '#FF3D3D';
    const degRes = await dualStudio.commitApplyTheme();
    assert.equal(degRes.ok, true);
    assert.equal(degRes.degraded, true);
    assert.match(dualStudio._statusMsg, /fallback/i);
  } finally {
    setMockEnv(null);
    if (prevLS === undefined) delete global.localStorage;
    else global.localStorage = prevLS;
  }
});

test('DATA-006: Retrying a failed custom theme creation updates in place without creating duplicate entries', async () => {
  let failWrite = true;
  let storedRaw = null;
  const flakyAdapter = {
    async read() { return storedRaw; },
    async write(v) {
      if (failWrite) throw new Error('EPERM temporary lock');
      storedRaw = v;
    },
  };

  const storage = new StorageManager(flakyAdapter);
  await storage.load();
  const studio = new ThemeStudioUI({ storage });
  studio.beginEdit();
  studio._customNameInput = 'Retry';
  studio._draft.accentPrimary = '#FF3D3D';

  // 1. First attempt fails durable persistence (in-memory only)
  const first = await studio.commitSaveCustom();
  assert.equal(first.ok, false);
  assert.equal(first.inMemoryOnly, true);
  assert.equal(storage.getSavedCustomThemes().length, 1);
  assert.equal(storage.getSavedCustomThemes()[0].id, 'custom_retry');

  // 2. Restore persistence and retry saving the exact same draft
  failWrite = false;
  const retry = await studio.commitSaveCustom();
  assert.equal(retry.ok, true);
  assert.equal(retry.inMemoryOnly, false);

  // Must still have ONLY 1 entry (custom_retry), NOT custom_retry + custom_retry_2
  const saved = storage.getSavedCustomThemes();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, 'custom_retry');
  assert.equal(saved[0].name, 'Retry');
  assert.equal(saved[0].theme.accentPrimary, '#FF3D3D');
});

test('SYNC-001 & BUG-006: SettingsUI propagates bridgeDispatched metadata to ThemeStudioUI and locks Loopback Port to 47821', async () => {
  const { SettingsUI } = require('../../photoshop-plugin/src/ui/settingsUI.js');
  const mem = { data: null, async read() { return this.data; }, async write(v) { this.data = v; } };
  const storage = new StorageManager(mem);
  await storage.load();

  let renderedHtml = '';
  const fakeBodyEl = {
    set innerHTML(v) { renderedHtml = v; },
    get innerHTML() { return renderedHtml; },
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  const fakeContainer = {
    classList: { add() {}, remove() {} },
    set innerHTML(_) {},
    querySelector: (sel) => (sel === '#zauSettingsBody' ? fakeBodyEl : null),
    querySelectorAll: () => [],
  };

  const settingsUI = new SettingsUI({
    container: fakeContainer,
    storage,
    registry: { size: () => 98, getById: () => null },
    bridgeClient: { getStatus: () => ({ status: 'connected' }), pushSettings: () => ({ dispatched: true }) },
    onClose: () => {},
    onStateChanged: () => {},
    onPreviewTheme: () => {},
    onCommitTheme: async () => ({ bridgeDispatched: true }),
  });

  // SYNC-001: ThemeStudioUI mounted inside SettingsUI receives { bridgeDispatched: true }
  settingsUI._themeStudio.beginEdit();
  settingsUI._themeStudio._customNameInput = 'SyncCheck';
  const res = await settingsUI._themeStudio.commitSaveCustom();
  assert.equal(res.ok, true);
  assert.match(settingsUI._themeStudio._statusMsg, /update sent to companion/i);

  // BUG-006: General settings renders read-only 127.0.0.1:47821 (no editable <input id="zauBridgePort">)
  settingsUI.show('general');
  assert.match(renderedHtml, /127\.0\.0\.1:47821/);
  assert.equal(/<input[^>]+id="zauBridgePort"/i.test(renderedHtml), false);
});
