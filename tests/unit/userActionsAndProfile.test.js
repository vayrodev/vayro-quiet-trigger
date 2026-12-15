// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { discoverUserActionCommands } = require('../../photoshop-plugin/src/commands/userActions.js');
const { CommandExecutor } = require('../../photoshop-plugin/src/core/commandExecutor.js');
const { setMockEnv } = require('../../photoshop-plugin/src/core/psEnv.js');
const { StorageManager } = require('../../photoshop-plugin/src/storage/storageManager.js');

function createMemAdapter() {
  let raw = null;
  return {
    async read() { return raw; },
    async write(v) { raw = v; },
  };
}

test('Phase 08: discoverUserActionCommands maps app.actionTree into unique modal-safe commands and plays live action', async () => {
  const playedActions = [];
  let modalWrapped = false;

  const mockPs = {
    app: {
      version: '26.8.1',
      activeDocument: { id: 10, title: 'Doc', width: 100, height: 100, resolution: 72, activeLayers: [] },
      actionTree: [
        {
          id: 1,
          name: 'Studio Retouch',
          actions: [
            { id: 101, name: 'Frequency Separation', play: async () => { playedActions.push('freq-sep'); return true; } },
            { id: 102, name: 'Frequency Separation', play: async () => { playedActions.push('freq-sep-2'); return true; } },
          ],
        },
        {
          id: 2,
          name: 'اکشن فارسی',
          actions: [
            { id: 201, name: 'روتوش سریع', play: async () => { playedActions.push('fa-retouch'); return true; } },
          ],
        },
      ],
    },
    core: {
      executeAsModal: async (fn) => {
        modalWrapped = true;
        return fn({});
      },
    },
    action: { batchPlay: async () => [{}] },
  };

  setMockEnv({ photoshop: mockPs });
  try {
    const cmds = discoverUserActionCommands();
    assert.equal(cmds.length, 3);
    assert.equal(new Set(cmds.map((c) => c.id)).size, 3, 'Duplicate action names must receive unique IDs');
    assert.equal(cmds[0].category, 'Actions');
    assert.equal(cmds[0].isUserAction, true);

    const executor = new CommandExecutor();
    const res1 = await executor.execute(cmds[1]);
    assert.equal(res1.ok, true);
    assert.equal(modalWrapped, true, 'Action.play() must execute inside core.executeAsModal');
    assert.deepEqual(playedActions, ['freq-sep-2']);

    const resFa = await executor.execute(cmds[2]);
    assert.equal(resFa.ok, true);
    assert.deepEqual(playedActions, ['freq-sep-2', 'fa-retouch']);

    // If action is removed from Photoshop Actions panel before execution, fail cleanly
    mockPs.app.actionTree = [];
    const resMissing = await executor.execute(cmds[0]);
    assert.equal(resMissing.ok, false);
    assert.match(resMissing.error, /not found/i);
  } finally {
    setMockEnv(null);
  }
});

test('Phase 09: Portable profile export omits credentials and import merges/replaces safely while rejecting oversized imports', async () => {
  const adapter1 = createMemAdapter();
  const s1 = new StorageManager(adapter1);
  await s1.load();
  const fakeToken = 'c3'.repeat(32);
  await s1.updateSettings({ bridgeToken: fakeToken, bridgeEnabled: true, hotkey: 'Ctrl+Shift+Space' });
  await s1.addFavorite('filter.gaussianBlur');
  await s1.saveCustomTheme('Studio Fire', { accentPrimary: '#FF3D3D', cornerRadius: 24 });

  const exported = s1.exportPortableProfile();
  const exportedJson = JSON.stringify(exported);
  assert.equal(exportedJson.includes(fakeToken), false, 'Exported profile MUST NEVER contain bridgeToken');
  assert.equal('bridgeToken' in exported.settings, false);
  assert.deepEqual(exported.favorites, ['filter.gaussianBlur']);
  assert.equal(exported.savedCustomThemes.length, 1);
  assert.equal(exported.savedCustomThemes[0].theme.accentPrimary, '#FF3D3D');

  // Import into a second StorageManager that already has its own bridgeToken & custom theme (merge mode)
  const adapter2 = createMemAdapter();
  const s2 = new StorageManager(adapter2);
  await s2.load();
  const localToken2 = 'd4'.repeat(32);
  await s2.updateSettings({ bridgeToken: localToken2, bridgeEnabled: true });
  await s2.addFavorite('adjust.curves');
  await s2.saveCustomTheme('Studio Fire', { accentPrimary: '#00FF00' }); // same name/id collision!

  const mergeRes = await s2.importPortableProfile(exportedJson, { mode: 'merge' });
  assert.equal(mergeRes.ok, true);
  assert.equal(s2.getSettings().bridgeToken, localToken2, 'Import must preserve local bridgeToken');
  assert.deepEqual(s2.getFavorites(), ['adjust.curves', 'filter.gaussianBlur']);
  assert.equal(s2.getSavedCustomThemes().length, 2, 'Merge mode must preserve both local and imported themes without overwrite');
  assert.equal(s2.getSavedCustomThemes()[0].theme.accentPrimary, '#00FF00');
  assert.equal(s2.getSavedCustomThemes()[1].theme.accentPrimary, '#FF3D3D');

  // Oversized import (>200 themes) must reject cleanly without mutating existing themes
  const oversized = {
    savedCustomThemes: Array.from({ length: 201 }, (_, i) => ({ id: `ov_${i}`, name: `Ov ${i}`, accentPrimary: '#FF0000' })),
  };
  const badRes = await s2.importPortableProfile(oversized, { mode: 'replace' });
  assert.equal(badRes.ok, false);
  assert.equal(s2.getSavedCustomThemes().length, 2, 'Existing themes must remain intact after rejected import');
});
