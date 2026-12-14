// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseQuery } = require('../../photoshop-plugin/src/search/queryParser.js');
const { createDefaultRegistry } = require('../../photoshop-plugin/src/commands/index.js');
const { CommandExecutor } = require('../../photoshop-plugin/src/core/commandExecutor.js');
const { TargetIndex } = require('../../photoshop-plugin/src/core/targetIndex.js');
const { DevTimingRecorder } = require('../../photoshop-plugin/src/core/devTiming.js');
const { discoverUserActionCommands } = require('../../photoshop-plugin/src/commands/userActions.js');
const { SearchEngine } = require('../../photoshop-plugin/src/search/searchEngine.js');
const { MASK_STATE } = require('../../photoshop-plugin/src/core/contextDetector.js');
const { StorageManager } = require('../../photoshop-plugin/src/storage/storageManager.js');
const { setMockEnv } = require('../../photoshop-plugin/src/core/psEnv.js');

function createTwoLogoMockPs() {
  const headerLogo = {
    id: 101,
    name: 'Logo',
    kind: 'pixel',
    opacity: 100,
    fillOpacity: 100,
    visible: true,
    locked: false,
    applyGaussianBlurCalls: [],
    async applyGaussianBlur(r) {
      this.applyGaussianBlurCalls.push(r);
    },
  };
  const footerLogo = {
    id: 202,
    name: 'Logo',
    kind: 'pixel',
    opacity: 100,
    fillOpacity: 100,
    visible: true,
    locked: false,
    applyGaussianBlurCalls: [],
    async applyGaussianBlur(r) {
      this.applyGaussianBlurCalls.push(r);
    },
  };
  const persianLogo = {
    id: 303,
    name: 'لوگو',
    kind: 'pixel',
    opacity: 100,
    fillOpacity: 100,
    visible: true,
    locked: false,
  };
  const hiddenText = {
    id: 404,
    name: 'Caption',
    kind: 'text',
    opacity: 80,
    fillOpacity: 80,
    visible: false,
    locked: false,
  };
  const lockedLayer = {
    id: 505,
    name: 'LockedBG',
    kind: 'pixel',
    opacity: 100,
    fillOpacity: 100,
    visible: true,
    locked: true,
  };

  const doc1 = {
    id: 10,
    title: 'Brand.psd',
    width: 1920,
    height: 1080,
    resolution: 72,
    mode: 'RGBColorMode',
    selection: { bounds: { left: 0, top: 0, right: 100, bottom: 100 }, featherCalls: [], async feather(r) { this.featherCalls.push(r); } },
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
          persianLogo,
          hiddenText,
          lockedLayer,
        ],
      },
    ],
  };

  const doc2 = {
    id: 20,
    title: 'Brand.psd', // Intentional duplicate display name!
    width: 800,
    height: 600,
    resolution: 72,
    mode: 'RGBColorMode',
    activeLayers: [],
    layers: [],
  };

  const historyLog = [];
  const batchPlayCalls = [];

  const mockPs = {
    app: {
      version: '26.8.1',
      activeDocument: doc1,
      documents: [doc1, doc2],
    },
    core: {
      async executeAsModal(fn) {
        return fn({
          hostControl: {
            async suspendHistory(opts) {
              const sid = historyLog.length + 1;
              historyLog.push({ id: sid, name: opts.name, documentID: opts.documentID, committed: null });
              return sid;
            },
            async resumeHistory(sid, commit) {
              const entry = historyLog.find((h) => h.id === sid);
              if (entry) entry.committed = Boolean(commit);
            },
          },
        });
      },
    },
    action: {
      async batchPlay(descs) {
        batchPlayCalls.push(descs);
        return [{}];
      },
    },
  };

  return { mockPs, doc1, doc2, headerLogo, footerLogo, persianLogo, hiddenText, lockedLayer, historyLog, batchPlayCalls };
}

test('V3 Parser: Boundary values, bilingual EN/FA/AR digits, quoted targets, and strict invalid rejections', () => {
  // Valid boundary & bilingual forms
  const casesValid = [
    ['opacity 0', 'layer.setOpacity', 0, '%'],
    ['opacity 100', 'layer.setOpacity', 100, '%'],
    ['op 35%', 'layer.setOpacity', 35, '%'],
    ['شفافیت ۳۵٪', 'layer.setOpacity', 35, '%'],
    ['fill 70', 'layer.setFillOpacity', 70, '%'],
    ['فیل ۷۰', 'layer.setFillOpacity', 70, '%'],
    ['blur 0.1', 'filter.gaussianBlur', 0.1, 'px'],
    ['blur 250', 'filter.gaussianBlur', 250, 'px'],
    ['gb 2.5px', 'filter.gaussianBlur', 2.5, 'px'],
    ['تاری ۲٫۵', 'filter.gaussianBlur', 2.5, 'px'],
    ['بلور ٢٫٥', 'filter.gaussianBlur', 2.5, 'px'],
    ['feather 1', 'selection.feather', 1, 'px'],
    ['feather 1000', 'selection.feather', 1000, 'px'],
    ['فدر ۵', 'selection.feather', 5, 'px'],
  ];
  for (const [q, expectedId, expectedVal, expectedUnit] of casesValid) {
    const p = parseQuery(q);
    assert.equal(p.kind, 'valid_intent', `Expected valid_intent for "${q}", got ${p.kind}`);
    assert.equal(p.commandSpec.id, expectedId);
    assert.equal(p.arg.value, expectedVal);
    assert.equal(p.arg.unit, expectedUnit);
  }

  // Quoted targets preserve spaces, numbers, escaped quotes, and literal command words
  const q1 = parseQuery('@"Logo 35"');
  assert.equal(q1.kind, 'layer_search');
  assert.equal(q1.target.raw, 'Logo 35');
  assert.equal(q1.target.quoted, true);

  const q2 = parseQuery('@"Main Logo" blur 2.5');
  assert.equal(q2.kind, 'valid_intent');
  assert.equal(q2.target.raw, 'Main Logo');
  assert.equal(q2.commandSpec.id, 'filter.gaussianBlur');
  assert.equal(q2.arg.value, 2.5);

  const q3 = parseQuery('@logo rename "Brand 01"');
  assert.equal(q3.kind, 'valid_intent');
  assert.equal(q3.commandSpec.id, 'layer.rename');
  assert.equal(q3.arg.value, 'Brand 01'); // Literal case & space preserved

  // Plain search preserved when no argument is given to dialog commands
  assert.equal(parseQuery('gb').kind, 'plain_search');
  assert.equal(parseQuery('gblr').kind, 'plain_search');
  assert.equal(parseQuery('blur').kind, 'plain_search');

  // Strict invalid rejections (zero dispatches, never clamps, never falls back)
  const casesInvalid = [
    'opacity 120',
    'opacity -5',
    'opacity NaN',
    'opacity Infinity',
    'opacity 35 extra',
    'blur 0',
    'blur 250.5',
    'blur 2..5',
    'fill 20px',
    'feather 0',
    'feather 2.5',
    'feather 1001',
    '@"Main Logo',
    '@logo rename "Unclosed',
    '@logo feather 5',
    '#poster opacity 50',
  ];
  for (const bad of casesInvalid) {
    const p = parseQuery(bad);
    assert.equal(p.kind, 'invalid_input', `Expected invalid_input for "${bad}", got ${p.kind}`);
    assert.ok(p.error && p.error.code, `Expected structured error for "${bad}"`);
  }
});

test('V3 Flagship Two-Logo & Persian Flows: Explicit Footer Logo changes to 35%, Header untouched, 1 Undo history entry', async () => {
  const { mockPs, doc1, headerLogo, footerLogo, persianLogo, historyLog } = createTwoLogoMockPs();
  setMockEnv({ photoshop: mockPs });
  try {
    const registry = createDefaultRegistry();
    const targetIndex = new TargetIndex();
    const executor = new CommandExecutor();

    // 1. Parse "@logo opacity 35"
    const parsed = parseQuery('@logo opacity 35');
    assert.equal(parsed.kind, 'valid_intent');
    assert.equal(parsed.commandSpec.id, 'layer.setOpacity');

    // 2. Lazy layer index finds both Logo layers with full breadcrumbs
    const idxRes = await targetIndex.ensureLayerIndex();
    assert.equal(idxRes.ok, true);
    const unresolved = targetIndex.resolveLayerTarget(parsed.target, null);
    assert.equal(unresolved.status, 'ambiguous', 'Two Logo layers must require explicit selection');
    assert.equal(unresolved.matches.length, 2);
    assert.equal(unresolved.matches[0].pathDisplay, 'Brand / Header / Logo');
    assert.equal(unresolved.matches[1].pathDisplay, 'Brand / Footer / Logo');

    // 3. User explicitly selects Footer Logo (id 202)
    const resolved = targetIndex.resolveLayerTarget(parsed.target, footerLogo.id);
    assert.equal(resolved.status, 'unique');
    assert.equal(resolved.resolved.id, footerLogo.id);

    const cmd = registry.getById(parsed.commandSpec.id);
    const res = await executor.execute(cmd, {
      typedArgs: parsed.arg,
      target: {
        documentId: doc1.id,
        layerId: resolved.resolved.id,
        expectedName: resolved.resolved.name,
        expectedPath: resolved.resolved.pathDisplay,
      },
    });
    assert.equal(res.ok, true);
    assert.equal(footerLogo.opacity, 35, 'Footer Logo opacity must become 35');
    assert.equal(headerLogo.opacity, 100, 'Header Logo opacity must stay unchanged at 100');
    assert.equal(historyLog.length, 1, 'Must create exactly 1 document-scoped history entry');
    assert.equal(historyLog[0].committed, true);

    // 4. Persian flow: "@لوگو شفافیت ۳۵"
    const faParsed = parseQuery('@لوگو شفافیت ۳۵');
    assert.equal(faParsed.kind, 'valid_intent');
    const faResolved = targetIndex.resolveLayerTarget(faParsed.target, null);
    assert.equal(faResolved.status, 'unique');
    assert.equal(faResolved.resolved.id, persianLogo.id);
    const faRes = await executor.execute(cmd, {
      typedArgs: faParsed.arg,
      target: { documentId: doc1.id, layerId: persianLogo.id, expectedName: 'لوگو' },
    });
    assert.equal(faRes.ok, true);
    assert.equal(persianLogo.opacity, 35);
  } finally {
    setMockEnv(null);
  }
});

test('V3 Safety: Stale target (renamed/deleted/doc switched), duplicate doc names, filters, locked/text/hidden guards', async () => {
  const { mockPs, doc1, doc2, footerLogo, hiddenText, lockedLayer, batchPlayCalls } = createTwoLogoMockPs();
  setMockEnv({ photoshop: mockPs });
  try {
    const registry = createDefaultRegistry();
    const targetIndex = new TargetIndex();
    const executor = new CommandExecutor();
    await targetIndex.ensureLayerIndex();

    // Filters: @type:text, @is:hidden, @is:locked
    assert.equal(targetIndex.searchLayers(parseQuery('@type:text').target).length, 1);
    assert.equal(targetIndex.searchLayers(parseQuery('@is:hidden').target)[0].id, hiddenText.id);
    assert.equal(targetIndex.searchLayers(parseQuery('@is:locked').target)[0].id, lockedLayer.id);

    // Duplicate open document names distinguished by sessionIndex & switched by ID
    const docs = targetIndex.searchDocuments(parseQuery('#brand').target);
    assert.equal(docs.length, 2);
    assert.equal(docs[0].hasDuplicateName, true);
    assert.equal(docs[1].sessionIndex, 2);
    const swRes = await executor.activateDocument(doc2.id);
    assert.equal(swRes.ok, true);
    assert.equal(mockPs.app.activeDocument.id, doc2.id);

    // Switch back to doc1; now test stale target when renamed before Enter
    mockPs.app.activeDocument = doc1;
    footerLogo.name = 'Logo_Renamed_Externally';
    const staleRename = await executor.execute(registry.getById('layer.setOpacity'), {
      typedArgs: { value: 20, unit: '%' },
      target: { documentId: doc1.id, layerId: footerLogo.id, expectedName: 'Logo' },
    });
    assert.equal(staleRename.ok, false);
    assert.equal(staleRename.stale, true);
    assert.equal(footerLogo.opacity, 100, 'Stale renamed target must NOT be mutated');

    // Locked layer blocked for Gaussian Blur (no auto-unlock!)
    const lockedBlur = await executor.execute(registry.getById('filter.gaussianBlur'), {
      typedArgs: { value: 2.5, unit: 'px' },
      target: { documentId: doc1.id, layerId: lockedLayer.id, expectedName: 'LockedBG' },
    });
    assert.equal(lockedBlur.ok, false);
    assert.equal(lockedLayer.locked, true);

    // Text layer blocked for Gaussian Blur (no auto-rasterize!)
    const textBlur = await executor.execute(registry.getById('filter.gaussianBlur'), {
      typedArgs: { value: 2.5, unit: 'px' },
      target: { documentId: doc1.id, layerId: hiddenText.id, expectedName: 'Caption' },
    });
    assert.equal(textBlur.ok, false);
    assert.equal(hiddenText.visible, false, 'Hidden layer must remain hidden');

    // Selecting a hidden layer uses makeVisible: false
    const selHidden = await executor.selectLayer(doc1.id, hiddenText.id);
    assert.equal(selHidden.ok, true);
    assert.equal(batchPlayCalls[batchPlayCalls.length - 1][0].makeVisible, false);
  } finally {
    setMockEnv(null);
  }
});

test('V3 Repeat Last Successful Command & Personal Commands validation + Portable Profile rollback', async () => {
  const { mockPs, doc1, headerLogo, footerLogo } = createTwoLogoMockPs();
  setMockEnv({ photoshop: mockPs });
  try {
    const registry = createDefaultRegistry();
    const executor = new CommandExecutor({
      confirmDestructive: async () => false, // decline destructive
    });

    // 1. Run opacity 40 on Footer Logo
    const r1 = await executor.execute(registry.getById('layer.setOpacity'), {
      typedArgs: { value: 40, unit: '%' },
      target: { documentId: doc1.id, layerId: footerLogo.id, expectedName: 'Logo' },
    });
    assert.equal(r1.ok, true);
    assert.equal(footerLogo.opacity, 40);

    // 2. Cancelled destructive command leaves prior successful entry unchanged
    const rCancel = await executor.execute(registry.getById('layer.delete'));
    assert.equal(rCancel.cancelled, true);

    // 3. Repeat on DIFFERENT active layer (Header Logo is active!) -> applies 40% to Header, NEVER replays Footer ID
    const rRepeat = await executor.repeatLastCommand(registry);
    assert.equal(rRepeat.ok, true);
    assert.equal(headerLogo.opacity, 40);
  } finally {
    setMockEnv(null);
  }

  // Personal commands & Portable Profile v2 preview + rollback on write failure
  let raw = null;
  let failWrite = false;
  const adapter = {
    async read() { return raw; },
    async write(v) {
      if (failWrite) throw new Error('EPERM: disk full');
      raw = v;
    },
  };
  const sm = new StorageManager(adapter);
  await sm.load();

  const savedSoft = await sm.savePersonalCommand({
    alias: 'soft',
    commandId: 'filter.gaussianBlur',
    typedArgs: { value: 2.5, unit: 'px' },
  });
  assert.equal(savedSoft.ok, true);

  // Reject shadowing built-in, reserved prefix, duplicate, destructive, script
  assert.equal((await sm.savePersonalCommand({ alias: 'blur', commandId: 'filter.gaussianBlur', typedArgs: { value: 2 } })).ok, false);
  assert.equal((await sm.savePersonalCommand({ alias: '@soft', commandId: 'filter.gaussianBlur', typedArgs: { value: 2 } })).ok, false);
  assert.equal((await sm.savePersonalCommand({ alias: 'SOFT', commandId: 'filter.gaussianBlur', typedArgs: { value: 3 } })).ok, false);
  assert.equal((await sm.savePersonalCommand({ alias: 'del', commandId: 'layer.delete', typedArgs: { value: 1 } })).ok, false);
  assert.equal((await sm.savePersonalCommand({ alias: 'bad;js', commandId: 'filter.gaussianBlur', typedArgs: { value: 2 } })).ok, false);

  // Export portable profile & preview with unbound action ref
  await sm.addFavorite('action.studio.retouch');
  const exported = sm.exportPortableProfile();
  assert.equal(exported.schemaVersion, 2);
  assert.equal(exported.personalCommands.length, 1);

  const preview = sm.previewPortableProfileImport(exported, {
    mode: 'merge',
    availableActionIds: new Set(),
  });
  assert.equal(preview.ok, true);
  assert.deepEqual(preview.unboundActionRefs, ['action.studio.retouch']);

  // Persistence failure during import must roll back prior state!
  await sm.addFavorite('filter.gaussianBlur');
  failWrite = true;
  const failImp = await sm.importPortableProfile({ favorites: ['doc.new'], savedCustomThemes: [] }, { mode: 'replace' });
  assert.equal(failImp.ok, false);
  assert.equal(failImp.rolledBack, true);
  assert.ok(sm.getFavorites().includes('filter.gaussianBlur'), 'Rollback must restore prior favorites');
});

test('V3 Search Smart Suggestions (UNKNOWN != ABSENT), Actions ambiguity guard, and Opt-in DevTiming', async () => {
  const registry = createDefaultRegistry();
  const engine = new SearchEngine(registry.getAll());

  // UNKNOWN mask state must NOT suggest layer.applyMask
  const unknownSuggestions = engine.getSmartSuggestions({
    hasDocument: true,
    hasActiveLayer: true,
    isPixelLayer: true,
    hasLayerMask: false,
    layerMaskState: MASK_STATE.UNKNOWN,
    hasSelection: false,
  });
  assert.ok(unknownSuggestions.length <= 3);
  assert.equal(unknownSuggestions.some((s) => s.command.id === 'layer.applyMask'), false);

  // Opt-in DevTiming: disabled by default, monotonic when enabled
  const timing = new DevTimingRecorder();
  assert.equal(timing.isEnabled(), false);
  assert.equal(timing.beginInvocation(), null);
  timing.setEnabled(true);
  timing.beginInvocation('cold');
  timing.mark('windowVisible');
  timing.mark('fieldFocusedReady');
  timing.mark('firstValidResultPainted');
  const rec = timing.finishInvocation();
  assert.equal(rec.sessionKind, 'cold');
  assert.equal(typeof rec.marks.fieldFocusedReady, 'number');

  // Duplicate Action names when ID changes must NOT guess silently
  const mockPs = {
    app: {
      actionTree: [
        { id: 1, name: 'SetA', actions: [{ id: 10, name: 'Dup', play: async () => 'A' }] },
      ],
    },
    core: { executeAsModal: async (fn) => fn({ app: mockPs.app }) },
  };
  setMockEnv({ photoshop: mockPs });
  try {
    const acts = discoverUserActionCommands();
    // Now mutate actionTree so ID 10 is gone and TWO actions share name "Dup"
    mockPs.app.actionTree = [
      { id: 1, name: 'SetA', actions: [{ id: 11, name: 'Dup', play: async () => 'B' }, { id: 12, name: 'Dup', play: async () => 'C' }] },
    ];
    const ex = new CommandExecutor();
    const res = await ex.execute(acts[0]);
    assert.equal(res.ok, false);
    assert.match(res.error, /Multiple Photoshop Actions/i);
  } finally {
    setMockEnv(null);
  }
});
