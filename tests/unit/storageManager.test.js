'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { setMockEnv } = require('../../photoshop-plugin/src/core/psEnv');
const { StorageManager } = require('../../photoshop-plugin/src/storage/storageManager');

function createMemoryAdapter() {
  let blob = null;
  return {
    async read() {
      return blob ? JSON.parse(blob) : null;
    },
    async write(data) {
      blob = JSON.stringify(data);
    },
  };
}

test('StorageManager persists favorites, ordering, recent commands, and settings across reloads', async () => {
  const adapter = createMemoryAdapter();
  const s1 = new StorageManager(adapter);
  await s1.load();

  await s1.addFavorite('filter.gaussianBlur');
  await s1.addFavorite('adjust.curves');
  await s1.moveFavorite('adjust.curves', 'up');
  await s1.recordRecent('tool.brush');
  await s1.recordRecent('filter.gaussianBlur');
  await s1.updateSettings({ theme: 'dark', confirmDestructiveActions: false });

  // Simulate Photoshop restart with a fresh StorageManager instance
  const s2 = new StorageManager(adapter);
  await s2.load();

  assert.deepEqual(s2.getFavorites(), ['adjust.curves', 'filter.gaussianBlur']);
  assert.deepEqual(s2.getRecentCommands(), ['filter.gaussianBlur', 'tool.brush']);
  assert.equal(s2.getSettings().theme, 'dark');
  assert.equal(s2.getSettings().confirmDestructiveActions, false);

  await s2.clearRecentHistory();
  assert.deepEqual(s2.getRecentCommands(), []);

  await s2.resetSettings();
  assert.equal(s2.getSettings().theme, 'auto');
  assert.equal(s2.getSettings().confirmDestructiveActions, true);
  assert.equal(s2.getSettings().hotkey, 'Ctrl+Alt+Space');
});

test('StorageManager persists Aurora themes and custom themes across restarts without losing Favorites, Recents, or bridgeToken', async () => {
  const adapter = createMemoryAdapter();
  const s1 = new StorageManager(adapter);
  await s1.load();

  await s1.addFavorite('filter.gaussianBlur');
  await s1.recordRecent('adjust.curves');
  await s1.updateSettings({ bridgeToken: 'tok_keep_me_safe_123456', bridgePort: 47821, bridgeEnabled: true });

  // Apply custom Red/Orange theme & save custom preset
  await s1.setAuroraTheme({
    preset: 'custom',
    customName: 'Studio Fire',
    gradientMode: 'three',
    accentPrimary: '#FF3D3D',
    accentSecondary: '#FF8A32',
    accentTertiary: '#FFB84D',
    windowOpacity: 0.9,
    cornerRadius: 24,
    density: 'spacious',
  });
  const saved = await s1.saveCustomTheme('Studio Fire', s1.getAuroraTheme());
  assert.ok(saved.id);
  assert.equal(s1.getSavedCustomThemes().length, 1);

  // Simulate Photoshop restart
  const s2 = new StorageManager(adapter);
  await s2.load();

  const reloadedTheme = s2.getAuroraTheme();
  assert.equal(reloadedTheme.preset, 'custom');
  assert.equal(reloadedTheme.accentPrimary, '#FF3D3D');
  assert.equal(reloadedTheme.accentSecondary, '#FF8A32');
  assert.equal(reloadedTheme.windowOpacity, 0.9);
  assert.equal(reloadedTheme.cornerRadius, 24);
  assert.equal(reloadedTheme.density, 'spacious');
  assert.equal('bridgeToken' in reloadedTheme, false);

  assert.equal(s2.getSavedCustomThemes().length, 1);
  assert.equal(s2.getSavedCustomThemes()[0].id, saved.id);
  assert.equal(s2.getSavedCustomThemes()[0].name, 'Studio Fire');
  assert.deepEqual(s2.getSavedCustomThemes()[0].theme, {
    version: 1,
    preset: 'custom',
    customName: 'Studio Fire',
    gradientMode: 'three',
    gradientDirection: 'diagonal',
    accentPrimary: '#FF3D3D',
    accentSecondary: '#FF8A32',
    accentTertiary: '#FFB84D',
    background: '#111522',
    surface: '#191E2D',
    selected: '#242C43',
    border: '#2B3552',
    glowColor: '#FF3D3D',
    glowIntensity: 'medium',
    surfaceStyle: 'frosted',
    windowOpacity: 0.9,
    cornerRadius: 24,
    density: 'spacious',
    appearance: 'dark',
  });
  assert.deepEqual(s2.getFavorites(), ['filter.gaussianBlur']);
  assert.deepEqual(s2.getRecentCommands(), ['adjust.curves']);
  assert.equal(s2.getSettings().bridgeToken, 'tok_keep_me_safe_123456');

  // Resetting Aurora theme must NOT wipe Favorites, Recents, savedCustomThemes, or bridgeToken
  await s2.resetAuroraTheme();
  assert.equal(s2.getAuroraTheme().preset, 'aurora');
  assert.equal(s2.getAuroraTheme().accentPrimary, '#4EA5FF');
  assert.equal(s2.getSavedCustomThemes()[0].theme.accentPrimary, '#FF3D3D');
  assert.deepEqual(s2.getFavorites(), ['filter.gaussianBlur']);
  assert.deepEqual(s2.getRecentCommands(), ['adjust.curves']);
  assert.equal(s2.getSettings().bridgeToken, 'tok_keep_me_safe_123456');

  // Delete saved custom theme
  await s2.deleteCustomTheme(saved.id);
  assert.equal(s2.getSavedCustomThemes().length, 0);
});

test('BUG-001: StorageManager preserves multiple custom themes (wrapped, flat legacy, optional text/font tokens, Unicode names) and handles malformed entries safely', async () => {
  let diskState = {
    favorites: ['tool.move'],
    recentCommands: [],
    settings: { hotkey: 'Ctrl+Alt+Space' },
    auroraTheme: { preset: 'ember' },
    savedCustomThemes: [
      {
        id: 'custom_crimson_night',
        name: 'Crimson Night',
        theme: {
          preset: 'custom',
          customName: 'Crimson Night',
          gradientMode: 'two',
          gradientDirection: 'horizontal',
          accentPrimary: '#E11D48',
          accentSecondary: '#FB7185',
          accentTertiary: '#FDA4AF',
          background: '#0F0A0E',
          surface: '#1C1118',
          selected: '#2E1A26',
          border: '#4C283D',
          glowColor: '#F43F5E',
          glowIntensity: 'high',
          surfaceStyle: 'translucent',
          windowOpacity: 0.86,
          cornerRadius: 16,
          density: 'compact',
          appearance: 'dark',
          textColor: '#FFF1F2',
          textMuted: '#FECDD3',
          textDim: '#FDA4AF',
          fontFamily: 'Segoe UI Semibold',
          fontScale: 1.1,
          bridgeToken: 'MUST_BE_STRIPPED',
        },
      },
      // Legacy flat format (no nested .theme wrapper)
      {
        id: 'legacy_flat_arctic',
        name: 'Legacy Flat Arctic',
        accentPrimary: '#06B6D4',
        accentSecondary: '#3B82F6',
        gradientMode: 'solid',
        windowOpacity: 0.82,
        cornerRadius: 12,
        density: 'comfortable',
        appearance: 'light',
      },
      // Malformed entries that must be safely ignored without corrupting neighbors
      null,
      'corrupt-string-entry',
      ['array-not-theme'],
    ],
  };

  const adapter = {
    async read() {
      return JSON.parse(JSON.stringify(diskState));
    },
    async write(next) {
      diskState = JSON.parse(JSON.stringify(next));
    },
  };

  const sm = new StorageManager(adapter);
  await sm.load();

  const loaded = sm.getSavedCustomThemes();
  assert.equal(loaded.length, 2);

  assert.equal(loaded[0].id, 'custom_crimson_night');
  assert.equal(loaded[0].name, 'Crimson Night');
  assert.equal(loaded[0].theme.accentPrimary, '#E11D48');
  assert.equal(loaded[0].theme.accentSecondary, '#FB7185');
  assert.equal(loaded[0].theme.background, '#0F0A0E');
  assert.equal(loaded[0].theme.glowColor, '#F43F5E');
  assert.equal(loaded[0].theme.glowIntensity, 'high');
  assert.equal(loaded[0].theme.surfaceStyle, 'translucent');
  assert.equal(loaded[0].theme.windowOpacity, 0.86);
  assert.equal(loaded[0].theme.cornerRadius, 16);
  assert.equal(loaded[0].theme.density, 'compact');
  assert.equal(loaded[0].theme.textColor, '#FFF1F2');
  assert.equal(loaded[0].theme.textMuted, '#FECDD3');
  assert.equal(loaded[0].theme.textDim, '#FDA4AF');
  assert.equal(loaded[0].theme.fontFamily, 'Segoe UI Semibold');
  assert.equal(loaded[0].theme.fontScale, 1.1);
  assert.equal('bridgeToken' in loaded[0].theme, false);

  assert.equal(loaded[1].id, 'legacy_flat_arctic');
  assert.equal(loaded[1].theme.accentPrimary, '#06B6D4');
  assert.equal(loaded[1].theme.gradientMode, 'solid');
  assert.equal(loaded[1].theme.windowOpacity, 0.82);
  assert.equal(loaded[1].theme.cornerRadius, 12);
  assert.equal(loaded[1].theme.appearance, 'light');

  // Unicode/Persian custom theme names must not collide on empty slug
  await sm.saveCustomTheme('آتش', { accentPrimary: '#FF5500' });
  await sm.saveCustomTheme('شب', { accentPrimary: '#2244AA' });
  const afterFa = sm.getSavedCustomThemes();
  assert.equal(afterFa.length, 4);
  assert.notEqual(afterFa[0].id, afterFa[1].id);
});

test('BUG-007 & BUG-009 & DEBT-004: StorageManager preserves external pairing writes while Photoshop is open, serializes concurrent saves, and syncs custom theme deletions authoritatively', async () => {
  let diskBlob = JSON.stringify({
    favorites: ['adjust.curves'],
    recentCommands: [],
    settings: { bridgeEnabled: false, bridgePort: 47821, bridgeToken: '' },
  });
  let writeOverlapDetected = false;
  let activeWrites = 0;

  const adapter = {
    async read() {
      return diskBlob ? JSON.parse(diskBlob) : null;
    },
    async write(next) {
      activeWrites++;
      if (activeWrites > 1) writeOverlapDetected = true;
      await new Promise((r) => setTimeout(r, 5));
      diskBlob = JSON.stringify(next);
      activeWrites--;
    },
  };

  let detectedExternalPairing = null;
  const sm = new StorageManager(adapter, {
    onExternalPairingChanged: (settings) => {
      detectedExternalPairing = settings;
    },
  });
  await sm.load();
  assert.equal(sm.getSettings().bridgeEnabled, false);
  assert.equal(sm.getSettings().bridgeToken, '');

  // Simulate companion bridge-server.js pairing into zau-console-state.json while Photoshop is running
  const externalDisk = JSON.parse(diskBlob);
  externalDisk.settings.bridgeEnabled = true;
  externalDisk.settings.bridgeToken = 'paired_while_ps_open_hex_0123456789abcdef';
  diskBlob = JSON.stringify(externalDisk);

  // Trigger concurrent UXP writes (recordRecent + addFavorite)
  await Promise.all([
    sm.recordRecent('layer.new'),
    sm.addFavorite('filter.gaussianBlur'),
  ]);

  assert.equal(writeOverlapDetected, false, 'Concurrent saves must be serialized without overlap');

  const persisted = JSON.parse(diskBlob);
  assert.equal(persisted.settings.bridgeEnabled, true);
  assert.equal(persisted.settings.bridgeToken, 'paired_while_ps_open_hex_0123456789abcdef');
  assert.deepEqual(persisted.favorites, ['adjust.curves', 'filter.gaussianBlur']);
  assert.deepEqual(persisted.recentCommands, ['layer.new']);
  assert.ok(detectedExternalPairing);
  assert.equal(detectedExternalPairing.bridgeEnabled, true);

  // Authoritative applyThemeSync replaces savedCustomThemes cleanly (including deletions) in 1 save
  await sm.applyThemeSync(
    { preset: 'arctic', cornerRadius: 16 },
    [{ id: 'ct_1', name: 'Only One', theme: { accentPrimary: '#18D4E8', cornerRadius: 16 } }]
  );
  assert.equal(sm.getSavedCustomThemes().length, 1);
  assert.equal(sm.getSavedCustomThemes()[0].id, 'ct_1');

  await sm.applyThemeSync({ preset: 'aurora' }, []);
  assert.equal(sm.getSavedCustomThemes().length, 0);
});

test('BUG-001 (Phase 01 Recovery): Repeated reloads and JSON export/import preserve full custom theme fidelity, optional savedAt/typography, and default Aurora intact', async () => {
  const adapter = createMemoryAdapter();
  const s1 = new StorageManager(adapter);
  await s1.load();

  await s1.applyThemeSync(
    {
      preset: 'custom',
      customName: 'Studio Obsidian',
      gradientMode: 'two',
      gradientDirection: 'horizontal',
      accentPrimary: '#FF3D3D',
      accentSecondary: '#FF8A32',
      accentTertiary: '#FFB84D',
      background: '#10121C',
      surface: '#1A1E2E',
      selected: '#262C42',
      border: '#343D5C',
      glowColor: '#FF454F',
      glowIntensity: 'high',
      surfaceStyle: 'translucent',
      windowOpacity: 0.88,
      cornerRadius: 16,
      density: 'spacious',
      appearance: 'dark',
      textColor: '#F5F7FF',
      textMuted: '#B2BCD4',
      textDim: '#7E8BA8',
      fontFamily: 'Inter, Segoe UI, sans-serif',
      fontScale: 1.15,
    },
    [
      {
        id: 'custom_obsidian_1',
        name: 'Studio Obsidian',
        savedAt: '2026-11-26T10:00:00.000Z',
        theme: {
          preset: 'custom',
          customName: 'Studio Obsidian',
          gradientMode: 'two',
          gradientDirection: 'horizontal',
          accentPrimary: '#FF3D3D',
          accentSecondary: '#FF8A32',
          accentTertiary: '#FFB84D',
          background: '#10121C',
          surface: '#1A1E2E',
          selected: '#262C42',
          border: '#343D5C',
          glowColor: '#FF454F',
          glowIntensity: 'high',
          surfaceStyle: 'translucent',
          windowOpacity: 0.88,
          cornerRadius: 16,
          density: 'spacious',
          appearance: 'dark',
          textColor: '#F5F7FF',
          textMuted: '#B2BCD4',
          textDim: '#7E8BA8',
          fontFamily: 'Inter, Segoe UI, sans-serif',
          fontScale: 1.15,
        },
      },
    ]
  );

  // Repeated reloads (3 consecutive restarts with intermediate non-theme writes)
  const expectedActive = s1.getAuroraTheme();
  const expectedSaved = s1.getSavedCustomThemes();
  for (let cycle = 0; cycle < 3; cycle++) {
    const sn = new StorageManager(adapter);
    await sn.load();
    assert.deepEqual(sn.getAuroraTheme(), expectedActive, `Active theme drifted on reload #${cycle + 1}`);
    assert.deepEqual(sn.getSavedCustomThemes(), expectedSaved, `Saved custom themes drifted on reload #${cycle + 1}`);
    assert.equal(sn.getSavedCustomThemes()[0].savedAt, '2026-11-26T10:00:00.000Z');
    await sn.recordRecent('tool.move');
  }

  // Export/Import round-trip into a brand-new isolated storage instance
  const exportedJson = JSON.stringify({
    theme: expectedActive,
    savedCustomThemes: expectedSaved,
  });
  const importedPayload = JSON.parse(exportedJson);
  const sImported = new StorageManager(createMemoryAdapter());
  await sImported.load();
  await sImported.applyThemeSync(importedPayload.theme, importedPayload.savedCustomThemes);

  const sReloadedImport = new StorageManager(sImported._adapter);
  await sReloadedImport.load();
  assert.deepEqual(sReloadedImport.getAuroraTheme(), expectedActive);
  assert.deepEqual(sReloadedImport.getSavedCustomThemes(), expectedSaved);

  // Default theme reset preserves saved custom themes untouched
  await sReloadedImport.resetAuroraTheme();
  assert.equal(sReloadedImport.getAuroraTheme().preset, 'aurora');
  assert.equal(sReloadedImport.getAuroraTheme().accentPrimary, '#4EA5FF');
  assert.deepEqual(sReloadedImport.getSavedCustomThemes(), expectedSaved);
});

test('DATA-002: StorageManager distinguishes durable, degraded fallback, and total persistence failure, prevents stale primary override, redacts tokens, and keeps queue healthy', async () => {
  const prevLocalStorage = global.localStorage;
  const syntheticHexValue = '01'.repeat(32);

  try {
    // 1. Adapter rejection returns ok:false/inMemoryOnly:true, redacts token, and does NOT break subsequent saves
    let failAdapter = true;
    let savedBlob = null;
    let errorEvents = [];
    const smAdapter = new StorageManager(
      {
        async read() { return savedBlob ? JSON.parse(savedBlob) : null; },
        async write(data) {
          if (failAdapter) {
            throw new Error(`EACCES permission denied writing ${syntheticHexValue}`);
          }
          savedBlob = JSON.stringify(data);
        },
      },
      { onPersistenceError: (res) => errorEvents.push(res) }
    );
    await smAdapter.load();
    await smAdapter.updateSettings({ bridgeToken: syntheticHexValue });
    const failedRes = smAdapter.getLastSaveResult();
    assert.equal(failedRes.ok, false);
    assert.equal(failedRes.durable, false);
    assert.equal(failedRes.inMemoryOnly, true);
    assert.equal(failedRes.error.includes(syntheticHexValue), false, 'Credentials must never leak in persistence error messages');
    assert.equal(errorEvents.length, 1);

    // Subsequent save after recovery succeeds cleanly
    failAdapter = false;
    await smAdapter.addFavorite('adjust.curves');
    const recoveredRes = smAdapter.getLastSaveResult();
    assert.equal(recoveredRes.ok, true);
    assert.equal(recoveredRes.durable, true);
    assert.equal(recoveredRes.inMemoryOnly, false);
    assert.ok(savedBlob && JSON.parse(savedBlob).favorites.includes('adjust.curves'));

    // 2. UXP dataFolder failure + localStorage success -> degraded durable save, AND newer fallback beats stale primary on reload
    let uxpDiskText = null;
    let uxpWriteShouldFail = false;
    let lsStore = new Map();
    let lsWriteShouldFail = false;

    global.localStorage = {
      getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
      setItem: (k, v) => {
        if (lsWriteShouldFail) throw new Error('QuotaExceededError: localStorage full');
        lsStore.set(k, String(v));
      },
    };
    setMockEnv({
      uxp: {
        storage: {
          localFileSystem: {
            async getDataFolder() {
              return {
                async getEntry() {
                  if (uxpDiskText === null) throw new Error('ENOENT');
                  return { async read() { return uxpDiskText; } };
                },
                async createFile() {
                  if (uxpWriteShouldFail) throw new Error('EPERM: UXP dataFolder locked');
                  return {
                    async write(text) { uxpDiskText = text; },
                  };
                },
              };
            },
          },
        },
      },
    });

    // Save v1 to BOTH UXP primary and localStorage fallback
    const smDual1 = new StorageManager(null);
    await smDual1.load();
    await smDual1.addFavorite('tool.move');
    assert.equal(smDual1.getLastSaveResult().ok, true);
    assert.equal(smDual1.getLastSaveResult().degraded, false);

    // Save v2 when UXP fails (permission error) but localStorage succeeds (degraded durable)
    uxpWriteShouldFail = true;
    await smDual1.saveCustomTheme('Fallback Survived', { accentPrimary: '#FF3D3D' });
    const degradedRes = smDual1.getLastSaveResult();
    assert.equal(degradedRes.ok, true);
    assert.equal(degradedRes.durable, true);
    assert.equal(degradedRes.degraded, true);
    assert.equal(degradedRes.backends.uxp, 'failed');
    assert.equal(degradedRes.backends.localStorage, 'ok');

    // Reload: stale UXP primary (v1) must NOT override newer localStorage fallback (v2)
    const smDual2 = new StorageManager(null);
    await smDual2.load();
    assert.equal(smDual2.getSavedCustomThemes().length, 1);
    assert.equal(smDual2.getSavedCustomThemes()[0].theme.accentPrimary, '#FF3D3D');

    // 3. Corrupted primary JSON falls back cleanly to valid localStorage
    uxpDiskText = '{broken json truncated mid-write';
    const smCorrupt = new StorageManager(null);
    await smCorrupt.load();
    assert.equal(smCorrupt.getSavedCustomThemes().length, 1);
    assert.equal(smCorrupt.getSavedCustomThemes()[0].theme.accentPrimary, '#FF3D3D');

    // 4. LocalStorage quota failure + UXP success -> durable save succeeds
    uxpWriteShouldFail = false;
    lsWriteShouldFail = true;
    await smCorrupt.addFavorite('layer.new');
    const uxpOnlyRes = smCorrupt.getLastSaveResult();
    assert.equal(uxpOnlyRes.ok, true);
    assert.equal(uxpOnlyRes.durable, true);
    assert.equal(uxpOnlyRes.backends.uxp, 'ok');
    assert.equal(uxpOnlyRes.backends.localStorage, 'failed');

    // 5. BOTH UXP and localStorage fail -> MUST NOT report durable success
    uxpWriteShouldFail = true;
    lsWriteShouldFail = true;
    const bothFailedRes = await smCorrupt.save();
    assert.equal(bothFailedRes.ok, false);
    assert.equal(bothFailedRes.durable, false);
    assert.equal(bothFailedRes.inMemoryOnly, true);
    assert.equal(bothFailedRes.backends.uxp, 'failed');
    assert.equal(bothFailedRes.backends.localStorage, 'failed');
  } finally {
    setMockEnv(null);
    if (prevLocalStorage === undefined) {
      delete global.localStorage;
    } else {
      global.localStorage = prevLocalStorage;
    }
  }
});

test('DATA-003: saveCustomTheme never overwrites distinct themes on slug/case/Unicode/name collisions and supports intentional update by explicit ID', async () => {
  const adapter = createMemoryAdapter();
  const s1 = new StorageManager(adapter);
  await s1.load();

  // 1. Exact reviewer repro: 'A-B' vs 'A B'
  const tAB1 = await s1.saveCustomTheme('A-B', { accentPrimary: '#FF0000' });
  const tAB2 = await s1.saveCustomTheme('A B', { accentPrimary: '#00FF00' });
  assert.notEqual(tAB1.id, tAB2.id, 'A-B and A B must not overwrite each other');
  assert.equal(s1.getSavedCustomThemes().length, 2);

  // 2. Case normalization collision ('Neon' vs 'NEON')
  const tCase1 = await s1.saveCustomTheme('Neon', { accentPrimary: '#112233' });
  const tCase2 = await s1.saveCustomTheme('NEON', { accentPrimary: '#445566' });
  assert.notEqual(tCase1.id, tCase2.id);

  // 3. Unicode / Persian slug collision ('آتش-۱' vs 'آتش ۱')
  const tFa1 = await s1.saveCustomTheme('آتش-۱', { accentPrimary: '#AA1100' });
  const tFa2 = await s1.saveCustomTheme('آتش ۱', { accentPrimary: '#BB2200' });
  assert.notEqual(tFa1.id, tFa2.id);

  // 4. Identical display names without explicitId create separate themes
  const tDup1 = await s1.saveCustomTheme('Studio Fire', { accentPrimary: '#FF3D3D' });
  const tDup2 = await s1.saveCustomTheme('Studio Fire', { accentPrimary: '#FF8A32' });
  assert.notEqual(tDup1.id, tDup2.id);
  assert.equal(s1.getSavedCustomThemes().length, 8);

  // 5. Intentional update by explicit existing ID updates in place without creating duplicate
  const updated = await s1.saveCustomTheme('A-B Renamed', { accentPrimary: '#9900FF' }, tAB1.id);
  assert.equal(updated.id, tAB1.id);
  assert.equal(s1.getSavedCustomThemes().length, 8);
  const foundUpdated = s1.getSavedCustomThemes().find((t) => t.id === tAB1.id);
  assert.equal(foundUpdated.name, 'A-B Renamed');
  assert.equal(foundUpdated.theme.accentPrimary, '#9900FF');

  // 6. Save/load stability across restart preserves all 8 themes with exact IDs and colors
  const s2 = new StorageManager(adapter);
  await s2.load();
  assert.deepEqual(s2.getSavedCustomThemes(), s1.getSavedCustomThemes());
});

test('DATA-004: StorageManager recovers oversized (>200) persisted custom themes intact and rejects oversized sync without losing existing valid themes', async () => {
  const oversized205 = Array.from({ length: 205 }, (_, i) => ({
    id: `persisted_${i + 1}`,
    name: `Persisted ${i + 1}`,
    theme: { preset: 'custom', accentPrimary: '#FF3D3D' },
  }));

  let blob = JSON.stringify({
    favorites: ['layer.new'],
    recentCommands: [],
    settings: {},
    auroraTheme: { preset: 'aurora' },
    savedCustomThemes: oversized205,
  });
  const adapter = {
    async read() { return JSON.parse(blob); },
    async write(d) { blob = JSON.stringify(d); },
  };

  // Existing oversized persisted data on disk MUST load intact (never silently truncated to 200)
  const sm = new StorageManager(adapter);
  await sm.load();
  assert.equal(sm.getSavedCustomThemes().length, 205, 'Existing oversized persisted themes must remain recoverable');

  // Now set 2 valid themes, then send an oversized 201-theme sync payload -> MUST reject and keep the 2 valid themes!
  const sm2 = new StorageManager(createMemoryAdapter());
  await sm2.load();
  await sm2.saveCustomTheme('Keep One', { accentPrimary: '#11AA22' });
  await sm2.saveCustomTheme('Keep Two', { accentPrimary: '#22BB33' });
  assert.equal(sm2.getSavedCustomThemes().length, 2);

  const incoming201 = Array.from({ length: 201 }, (_, i) => ({
    id: `sync_${i + 1}`,
    name: `Sync ${i + 1}`,
    accentPrimary: '#FF0000',
  }));
  await sm2.applyThemeSync({ preset: 'ember' }, incoming201);
  assert.equal(sm2.getSavedCustomThemes().length, 2, 'Oversized sync must not overwrite or truncate existing valid themes');
  assert.equal(sm2.getSavedCustomThemes()[0].name, 'Keep Two');
  assert.equal(sm2.getSavedCustomThemes()[1].name, 'Keep One');
  assert.ok(sm2.getLastThemeSyncWarning(), 'Oversized sync rejection must expose an actionable warning');
});
