'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { setMockEnv } = require('../../photoshop-plugin/src/core/psEnv');
const {
  MASK_STATE,
  getCurrentContext,
  refreshMaskStateAsync,
  invalidateMaskCache,
  evaluateCommandAvailability,
  DEFAULT_CONTEXT,
} = require('../../photoshop-plugin/src/core/contextDetector');
const { CommandExecutor } = require('../../photoshop-plugin/src/core/commandExecutor');
const { createDefaultRegistry } = require('../../photoshop-plugin/src/commands');

const registry = createDefaultRegistry();

function createMockPhotoshop() {
  const calls = { modal: [], batchPlay: [] };
  const mockPs = {
    app: {
      version: '26.8.0',
      activeDocument: {
        title: 'HeroBanner.psd',
        id: 1,
        width: 1920,
        height: 1080,
        resolution: 72,
        mode: 'RGBColorMode',
        activeLayers: [{ name: 'Subject', kind: 'pixel', locked: false }],
        selection: { bounds: { left: 0, top: 0, right: 500, bottom: 500 } },
        createLayer: async () => ({ name: 'Layer' }),
        rotate: async () => {},
      },
    },
    core: {
      executeAsModal: async (fn, opts) => {
        calls.modal.push(opts);
        return fn({});
      },
    },
    action: {
      batchPlay: async (descriptors) => {
        calls.batchPlay.push(descriptors);
        return [{}];
      },
    },
  };
  return { mockPs, calls };
}

test('No open document blocks document-dependent commands but allows Tools & New Document', () => {
  const gBlur = registry.getById('filter.gaussianBlur');
  const moveTool = registry.getById('tool.move');
  const newDoc = registry.getById('doc.new');

  assert.equal(evaluateCommandAvailability(gBlur, DEFAULT_CONTEXT).allowed, false);
  assert.equal(evaluateCommandAvailability(moveTool, DEFAULT_CONTEXT).allowed, true);
  assert.equal(evaluateCommandAvailability(newDoc, DEFAULT_CONTEXT).allowed, true);
});

test('Locked layer blocks destructive/pixel filter commands with clear reason', () => {
  const lockedCtx = {
    ...DEFAULT_CONTEXT,
    hasDocument: true,
    hasActiveLayer: true,
    layerName: 'Background',
    layerKind: 'pixel',
    isPixelLayer: true,
    isLocked: true,
  };
  const gBlur = registry.getById('filter.gaussianBlur');
  const check = evaluateCommandAvailability(gBlur, lockedCtx);
  assert.equal(check.allowed, false);
  assert.match(check.reason, /locked/i);
});

test('Smart Object allows filters; Text layer blocks pixel/SO filters with helpful suggestion', () => {
  const soCtx = {
    ...DEFAULT_CONTEXT,
    hasDocument: true,
    hasActiveLayer: true,
    layerKind: 'smartObject',
    isSmartObject: true,
  };
  const textCtx = {
    ...DEFAULT_CONTEXT,
    hasDocument: true,
    hasActiveLayer: true,
    layerKind: 'text',
    isTextLayer: true,
  };
  const gBlur = registry.getById('filter.gaussianBlur');
  assert.equal(evaluateCommandAvailability(gBlur, soCtx).allowed, true);

  const textCheck = evaluateCommandAvailability(gBlur, textCtx);
  assert.equal(textCheck.allowed, false);
  assert.match(textCheck.suggestion, /Smart Object/i);
});

test('CommandExecutor wraps execution in core.executeAsModal and dispatches batchPlay', async () => {
  const { mockPs, calls } = createMockPhotoshop();
  setMockEnv({ photoshop: mockPs });

  const executor = new CommandExecutor();
  const gBlur = registry.getById('filter.gaussianBlur');
  const res = await executor.execute(gBlur, {
    context: {
      ...DEFAULT_CONTEXT,
      hasDocument: true,
      hasActiveLayer: true,
      isPixelLayer: true,
      layerKind: 'pixel',
    },
  });

  assert.equal(res.ok, true);
  assert.equal(calls.modal.length, 1);
  assert.equal(calls.modal[0].interactive, true);
  assert.equal(calls.batchPlay[0][0]._obj, 'gaussianBlur');
  assert.equal(calls.batchPlay[0][0]._options.dialogOptions, 'display');

  setMockEnv(null);
});

test('Destructive command prompts confirmation and cancels cleanly when declined', async () => {
  const { mockPs, calls } = createMockPhotoshop();
  setMockEnv({ photoshop: mockPs });

  let prompted = false;
  const executor = new CommandExecutor({
    getSettings: () => ({ confirmDestructiveActions: true }),
    confirmDestructive: async () => {
      prompted = true;
      return false;
    },
  });

  const delCmd = registry.getById('layer.delete');
  const res = await executor.execute(delCmd, {
    context: {
      ...DEFAULT_CONTEXT,
      hasDocument: true,
      hasActiveLayer: true,
      isPixelLayer: true,
      isLocked: false,
    },
  });

  assert.equal(prompted, true);
  assert.equal(res.ok, false);
  assert.equal(res.cancelled, true);
  assert.equal(calls.modal.length, 0);

  setMockEnv(null);
});

test('DOM-001: Flip Canvas Horizontal & Vertical target intended document _id (never ordinal:first) and abort if active document switched or closed', async () => {
  const { mockPs, calls } = createMockPhotoshop();
  mockPs.app.activeDocument.id = 42;
  setMockEnv({ photoshop: mockPs });

  const executor = new CommandExecutor();
  const flipH = registry.getById('doc.flipHorizontal');
  const flipV = registry.getById('doc.flipVertical');

  const ctxDoc42 = {
    ...DEFAULT_CONTEXT,
    hasDocument: true,
    documentId: 42,
    documentName: 'TargetDoc.psd',
  };

  const resH = await executor.execute(flipH, { context: ctxDoc42 });
  assert.equal(resH.ok, true);
  assert.deepEqual(calls.batchPlay[0][0]._target, [{ _ref: 'document', _id: 42 }]);
  assert.equal(calls.batchPlay[0][0].axis._value, 'horizontal');

  const resV = await executor.execute(flipV, { context: ctxDoc42 });
  assert.equal(resV.ok, true);
  assert.deepEqual(calls.batchPlay[1][0]._target, [{ _ref: 'document', _id: 42 }]);
  assert.equal(calls.batchPlay[1][0].axis._value, 'vertical');

  // Simulate user switching active document from id=42 to id=99 before execution
  mockPs.app.activeDocument.id = 99;
  const switchedRes = await executor.execute(flipH, { context: ctxDoc42 });
  assert.equal(switchedRes.ok, false);
  assert.match(switchedRes.error, /document/i);
  assert.equal(calls.batchPlay.length, 2, 'Must not dispatch batchPlay to wrong document');

  // Simulate active document closing before execution
  mockPs.app.activeDocument = null;
  const closedRes = await executor.execute(flipH, { context: ctxDoc42 });
  assert.equal(closedRes.ok, false);
  assert.match(closedRes.error, /closed|document/i);

  setMockEnv(null);
});

test('Execution integrity: awaits async onExecuted hook, blocks concurrent modal contention, guards layer.applyMask without mask, and handles -128 cancel & empty activeLayers truthfully', async () => {
  const { mockPs } = createMockPhotoshop();
  setMockEnv({ photoshop: mockPs });

  // 1. layer.applyMask blocked when hasLayerMask is false
  const applyMask = registry.getById('layer.applyMask');
  const noMaskCheck = evaluateCommandAvailability(applyMask, {
    ...DEFAULT_CONTEXT,
    hasDocument: true,
    hasActiveLayer: true,
    isPixelLayer: true,
    isLocked: false,
    hasLayerMask: false,
  });
  assert.equal(noMaskCheck.allowed, false);
  assert.match(noMaskCheck.reason, /mask/i);

  // 2. Async onExecuted hook is awaited before execute() resolves
  let hookFinished = false;
  const executor = new CommandExecutor({
    getSettings: () => ({ confirmDestructiveActions: false }),
    onExecuted: async () => {
      await new Promise((r) => setTimeout(r, 15));
      hookFinished = true;
    },
  });

  const newLayer = registry.getById('layer.new');
  const runRes = await executor.execute(newLayer, {
    context: { ...DEFAULT_CONTEXT, hasDocument: true, documentId: 1 },
  });
  assert.equal(runRes.ok, true);
  assert.equal(hookFinished, true, 'CommandExecutor must await async onExecuted hook');

  // 3. Concurrent execution is blocked cleanly (modal contention prevention)
  let releaseModal;
  mockPs.core.executeAsModal = () => new Promise((r) => { releaseModal = r; });
  const p1 = executor.execute(newLayer, { context: { ...DEFAULT_CONTEXT, hasDocument: true, documentId: 1 } });
  const p2 = await executor.execute(newLayer, { context: { ...DEFAULT_CONTEXT, hasDocument: true, documentId: 1 } });
  assert.equal(p2.ok, false);
  assert.equal(p2.busy, true);
  releaseModal({});
  await p1;

  // 4. Localized Photoshop user-cancel code (-128) treated as cancelled, not crash
  mockPs.core.executeAsModal = async (fn) => fn({});
  mockPs.action.batchPlay = async () => [{ _obj: 'error', result: -128, message: 'Der Vorgang wurde abgebrochen.' }];
  const gBlur = registry.getById('filter.gaussianBlur');
  const cancelRes = await executor.execute(gBlur, {
    context: { ...DEFAULT_CONTEXT, hasDocument: true, documentId: 1, hasActiveLayer: true, isPixelLayer: true, layerKind: 'pixel' },
  });
  assert.equal(cancelRes.ok, false);
  assert.equal(cancelRes.cancelled, true);

  // 5. Silent batchPlay error object without message must NOT report ok:true
  mockPs.action.batchPlay = async () => [{ _obj: 'error', result: -25920 }];
  const errRes = await executor.execute(gBlur, {
    context: { ...DEFAULT_CONTEXT, hasDocument: true, documentId: 1, hasActiveLayer: true, isPixelLayer: true, layerKind: 'pixel' },
  });
  assert.equal(errRes.ok, false);
  assert.equal(Boolean(errRes.cancelled), false);

  // 6. Delete Layer with stale empty activeLayers inside modal must fail truthfully
  mockPs.app.activeDocument.activeLayers = [];
  const delCmd = registry.getById('layer.delete');
  const emptyDelRes = await executor.execute(delCmd, {
    context: { ...DEFAULT_CONTEXT, hasDocument: true, documentId: 1, hasActiveLayer: true, isPixelLayer: true },
    skipConfirmation: true,
  });
  assert.equal(emptyDelRes.ok, false);
  assert.match(emptyDelRes.error, /layer/i);

  // 7. CTX-001: numeric layerMaskDensity alone MUST NOT be treated as conclusive proof of mask existence
  invalidateMaskCache();
  mockPs.app.activeDocument.activeLayers = [{ id: 88, name: 'AmbiguousDensity', kind: 'pixel', locked: false, layerMaskDensity: 100 }];
  assert.equal(getCurrentContext().hasLayerMask, false);
  assert.equal(getCurrentContext().layerMaskState, MASK_STATE.UNKNOWN);

  // Explicit mock boolean hasMask continues to work cleanly in isolated unit tests
  mockPs.app.activeDocument.activeLayers = [{ name: 'MockMasked', kind: 'pixel', locked: false, hasMask: true }];
  assert.equal(getCurrentContext().hasLayerMask, true);
  assert.equal(getCurrentContext().layerMaskState, MASK_STATE.PRESENT);

  // 8. Post-prompt revalidation aborts if active document switches while confirmation dialog is open
  mockPs.app.activeDocument.id = 10;
  mockPs.app.activeDocument.activeLayers = [{ name: 'Subject', kind: 'pixel', locked: false, delete: async () => {} }];
  const promptSwitchExecutor = new CommandExecutor({
    getSettings: () => ({ confirmDestructiveActions: true }),
    confirmDestructive: async () => {
      mockPs.app.activeDocument.id = 77;
      return true;
    },
  });
  const switchedDuringPrompt = await promptSwitchExecutor.execute(delCmd);
  assert.equal(switchedDuringPrompt.ok, false);
  assert.match(switchedDuringPrompt.error, /document/i);

  setMockEnv(null);
});

test('CTX-001 (Phase 01-V): Layer mask detection via async hasUserMask descriptor and layer.applyMask guards across all layer types', async () => {
  const { mockPs } = createMockPhotoshop();
  setMockEnv({ photoshop: mockPs });
  invalidateMaskCache();

  const applyMask = registry.getById('layer.applyMask');
  assert.equal(applyMask.requiresLayerMask, true);
  assert.equal(applyMask.requiresPixelLayer, true);
  assert.equal(applyMask.requiresSingleLayer, true);

  // 1. Asynchronous batchPlay hasUserMask resolves PRESENT/ABSENT without synchronousExecution
  let fakeHasUserMask = false;
  mockPs.action.batchPlay = async (descriptors, opts) => {
    assert.notEqual(opts && opts.synchronousExecution, true, 'Must never use synchronousExecution: true');
    if (descriptors[0]._obj === 'get') {
      return [{ hasUserMask: fakeHasUserMask }];
    }
    return [{}];
  };

  // Vector-mask-only or unmasked pixel layer returning numeric default density=100 must NOT false-positive when hasUserMask=false
  mockPs.app.activeDocument.activeLayers = [{ id: 101, name: 'PixelNoMask', kind: 'pixel', locked: false, layerMaskDensity: 100 }];
  fakeHasUserMask = false;
  await refreshMaskStateAsync();
  assert.equal(getCurrentContext().layerMaskState, MASK_STATE.ABSENT);
  assert.equal(getCurrentContext().hasLayerMask, false);
  assert.equal(evaluateCommandAvailability(applyMask, getCurrentContext()).allowed, false);

  // Pixel layer WITH raster mask (enabled/disabled/linked/unlinked -> hasUserMask=true) is allowed
  fakeHasUserMask = true;
  await refreshMaskStateAsync();
  const maskedPixelCtx = getCurrentContext();
  assert.equal(maskedPixelCtx.layerMaskState, MASK_STATE.PRESENT);
  assert.equal(maskedPixelCtx.hasLayerMask, true);
  assert.equal(evaluateCommandAvailability(applyMask, maskedPixelCtx).allowed, true);

  // Smart Object, Text, Group, Background, Locked, and Multi-layer selections MUST block Apply Layer Mask even with hasUserMask=true
  const blockedLayerCases = [
    [{ id: 102, name: 'SO', kind: 'smartObject', locked: false }],
    [{ id: 103, name: 'Title', kind: 'text', locked: false }],
    [{ id: 104, name: 'Folder', kind: 'group', locked: false }],
    [{ id: 105, name: 'Background', kind: 'pixel', locked: true, isBackgroundLayer: true }],
    [{ id: 106, name: 'LockedPixel', kind: 'pixel', allLocked: true }],
    [
      { id: 107, name: 'Layer 1', kind: 'pixel', locked: false },
      { id: 108, name: 'Layer 2', kind: 'pixel', locked: false },
    ],
  ];
  for (const activeLayers of blockedLayerCases) {
    mockPs.app.activeDocument.activeLayers = activeLayers;
    await refreshMaskStateAsync();
    const check = evaluateCommandAvailability(applyMask, getCurrentContext());
    assert.equal(check.allowed, false, `Expected Apply Layer Mask blocked for ${activeLayers[0].name}`);
  }

  // Modal safety net: if mask disappears before modal execution, async hasUserMask check rejects truthfully
  mockPs.app.activeDocument.activeLayers = [{ id: 109, name: 'Pixel', kind: 'pixel', locked: false }];
  fakeHasUserMask = false;
  const executor = new CommandExecutor({ getSettings: () => ({ confirmDestructiveActions: false }) });
  const staleMaskRes = await executor.execute(applyMask, {
    context: {
      ...DEFAULT_CONTEXT,
      hasDocument: true,
      documentId: 1,
      hasActiveLayer: true,
      selectedLayerCount: 1,
      isPixelLayer: true,
      layerKind: 'pixel',
      isLocked: false,
      hasLayerMask: true,
      layerMaskState: MASK_STATE.PRESENT,
    },
    skipConfirmation: true,
  });
  assert.equal(staleMaskRes.ok, false);
  assert.match(staleMaskRes.error, /mask/i);

  // When mask exists inside modal, Apply Layer Mask dispatches delete channel:mask apply:true
  fakeHasUserMask = true;
  await refreshMaskStateAsync();
  const okMaskRes = await executor.execute(applyMask, { skipConfirmation: true });
  assert.equal(okMaskRes.ok, true);

  invalidateMaskCache();
  setMockEnv(null);
});

test('DOM-001 (Phase 01-V2): Strict document identity rejects missing/invalid IDs (no targetEnum fallback), mid-modal doc switches, and batchPlay errors', async () => {
  const { mockPs, calls } = createMockPhotoshop();
  setMockEnv({ photoshop: mockPs });

  const executor = new CommandExecutor();
  const flipH = registry.getById('doc.flipHorizontal');

  // 1. Missing document ID (null/undefined) must NOT silently fall back to ordinal:targetEnum
  mockPs.app.activeDocument.id = null;
  const missingIdRes = await executor.execute(flipH, {
    context: { ...DEFAULT_CONTEXT, hasDocument: true, documentId: null },
  });
  assert.equal(missingIdRes.ok, false);
  assert.match(missingIdRes.error, /document/i);
  assert.equal(calls.batchPlay.length, 0);

  // 2. Invalid document ID (-5, 0, NaN, string) rejected cleanly
  for (const badId of [0, -5, Number.NaN, 'doc_abc']) {
    mockPs.app.activeDocument.id = badId;
    const badRes = await executor.execute(flipH, {
      context: { ...DEFAULT_CONTEXT, hasDocument: true, documentId: badId },
    });
    assert.equal(badRes.ok, false);
    assert.equal(calls.batchPlay.length, 0);
  }

  // 3. Document switches DURING modal acquisition (between execute() preflight and executeAsModal callback)
  mockPs.app.activeDocument.id = 42;
  mockPs.core.executeAsModal = async (fn, opts) => {
    calls.modal.push(opts);
    mockPs.app.activeDocument.id = 99; // Switched right as modal starts!
    return fn({});
  };
  const modalSwitchRes = await executor.execute(flipH, {
    context: { ...DEFAULT_CONTEXT, hasDocument: true, documentId: 42 },
  });
  assert.equal(modalSwitchRes.ok, false);
  assert.match(modalSwitchRes.error, /document/i);
  assert.equal(calls.batchPlay.length, 0);

  // 4. Photoshop batchPlay error response propagates truthfully on flip
  mockPs.app.activeDocument.id = 42;
  mockPs.core.executeAsModal = async (fn, opts) => {
    calls.modal.push(opts);
    return fn({});
  };
  mockPs.action.batchPlay = async (descriptors) => {
    calls.batchPlay.push(descriptors);
    return [{ _obj: 'error', result: -25920, message: 'Canvas flip unavailable.' }];
  };
  const bpErrRes = await executor.execute(flipH, {
    context: { ...DEFAULT_CONTEXT, hasDocument: true, documentId: 42 },
  });
  assert.equal(bpErrRes.ok, false);
  assert.match(bpErrRes.error, /Canvas flip unavailable/i);

  setMockEnv(null);
});

test('CTX-001 (Phase 01-V2): Asynchronous event-driven mask cache avoids synchronousExecution, fails closed on UNKNOWN, rejects stale/delayed/rejected responses, and invalidates on doc/layer switch', async () => {
  const { mockPs } = createMockPhotoshop();
  let syncCallsDetected = 0;
  let pendingResolvers = [];

  mockPs.app.activeDocument.id = 10;
  mockPs.app.activeDocument.activeLayers = [
    { id: 501, name: 'PixelLayer', kind: 'pixel', locked: false, layerMaskDensity: 100 },
  ];
  mockPs.action.batchPlay = (descriptors, opts) => {
    if (opts && opts.synchronousExecution === true) {
      syncCallsDetected++;
    }
    return new Promise((resolve, reject) => {
      pendingResolvers.push({ descriptors, resolve, reject });
    });
  };
  setMockEnv({ photoshop: mockPs });
  invalidateMaskCache();

  // 1. Synchronous getCurrentContext MUST NOT call synchronousExecution and MUST NOT treat numeric layerMaskDensity as conclusive proof
  const ctxInitial = getCurrentContext();
  assert.equal(syncCallsDetected, 0, 'getCurrentContext must never block with synchronousExecution: true');
  assert.equal(ctxInitial.layerMaskState, MASK_STATE.UNKNOWN);
  assert.equal(ctxInitial.hasLayerMask, false, 'Must fail-closed when mask state is UNKNOWN');

  const applyMask = registry.getById('layer.applyMask');
  assert.equal(evaluateCommandAvailability(applyMask, ctxInitial).allowed, false);

  // 2. Delayed stale response discarded if layer switches while async query is in-flight
  const pSlow = refreshMaskStateAsync();
  assert.equal(pendingResolvers.length, 1);
  // Switch active layer from 501 -> 502 before pSlow resolves
  mockPs.app.activeDocument.activeLayers = [{ id: 502, name: 'OtherLayer', kind: 'pixel', locked: false }];
  invalidateMaskCache();
  pendingResolvers[0].resolve([{ hasUserMask: true }]);
  const slowResult = await pSlow;
  assert.equal(slowResult.stale, true, 'Stale async mask response must be discarded');
  assert.equal(getCurrentContext().layerMaskState, MASK_STATE.UNKNOWN);

  // 3. Fresh async response populates PRESENT cleanly for layer 502
  const pFresh = refreshMaskStateAsync();
  pendingResolvers[1].resolve([{ hasUserMask: true }]);
  const freshResult = await pFresh;
  assert.equal(freshResult.stale, false);
  assert.equal(freshResult.state, MASK_STATE.PRESENT);
  const ctxCached = getCurrentContext();
  assert.equal(ctxCached.layerMaskState, MASK_STATE.PRESENT);
  assert.equal(ctxCached.hasLayerMask, true);
  assert.equal(evaluateCommandAvailability(applyMask, ctxCached).allowed, true);

  // 4. Document switch invalidates cache (different docId:layerId key -> UNKNOWN fail-closed)
  mockPs.app.activeDocument.id = 20;
  assert.equal(getCurrentContext().layerMaskState, MASK_STATE.UNKNOWN);
  assert.equal(getCurrentContext().hasLayerMask, false);

  // 5. Rejected batchPlay promise is safely caught (no unhandled rejection) and remains UNKNOWN/fail-closed
  const pReject = refreshMaskStateAsync();
  pendingResolvers[2].reject(new Error('Host busy'));
  const rejectResult = await pReject;
  assert.equal(rejectResult.state, MASK_STATE.UNKNOWN);
  assert.equal(getCurrentContext().hasLayerMask, false);
  assert.equal(syncCallsDetected, 0);

  invalidateMaskCache();
  setMockEnv(null);
});

test('CTX-001 (Live Host Regression): hasUserMask batchPlay includes _ref:property and document _id, and execute() resolves UNKNOWN mask state', async () => {
  invalidateMaskCache();
  const capturedTargets = [];
  let hasMask = true;

  const mockPs = {
    app: {
      version: '26.8.1',
      activeDocument: {
        id: 67,
        title: 'Doc_B_Target',
        width: 400,
        height: 300,
        resolution: 72,
        activeLayers: [{ id: 2, name: 'MarkerLayer', kind: 'pixel', locked: false }],
      },
    },
    core: {
      executeAsModal: async (fn) => fn({}),
    },
    action: {
      batchPlay: async (descs, opts) => {
        assert.equal(opts && opts.synchronousExecution, false);
        const d = descs[0];
        if (d && d._obj === 'get') {
          capturedTargets.push(d._target);
          return [{ hasUserMask: hasMask }];
        }
        return [{}];
      },
    },
  };

  setMockEnv({ photoshop: mockPs });
  const registry = createDefaultRegistry();
  const executor = new CommandExecutor();
  const applyMask = registry.getById('layer.applyMask');

  // Before execute, cache is empty -> UNKNOWN
  assert.equal(getCurrentContext().layerMaskState, MASK_STATE.UNKNOWN);

  // execute() should resolve UNKNOWN mask state via documented _target and succeed when hasMask === true
  const resAllow = await executor.execute(applyMask, { skipConfirmation: true });
  assert.equal(resAllow.ok, true);
  assert.ok(capturedTargets.length >= 2, 'Expected both contextDetector and modal hasUserMask queries');
  for (const target of capturedTargets) {
    assert.deepEqual(target, [
      { _ref: 'property', _property: 'hasUserMask' },
      { _ref: 'layer', _id: 2 },
      { _ref: 'document', _id: 67 },
    ]);
  }

  // When mask is absent, execute() must block cleanly
  invalidateMaskCache();
  hasMask = false;
  const resBlock = await executor.execute(applyMask, { skipConfirmation: true });
  assert.equal(resBlock.ok, false);
  assert.equal(resBlock.blocked, true);

  invalidateMaskCache();
  setMockEnv(null);
});

test('BUG-010 & DEBT-004 (Phase 06): Two-way clipping mask toggle, locale-independent Reduce Noise, distinct JPEG export, and 98 command IDs preserved', async () => {
  const fs = require('fs');
  const path = require('path');
  assert.equal(
    fs.existsSync(path.join(__dirname, '..', '..', 'photoshop-plugin', 'src', 'core', 'eventBus.js')),
    false,
    'Unused eventBus.js must be removed (DEBT-004)'
  );

  const played = [];
  let isGrouped = false;
  const mockPs = {
    app: {
      version: '26.8.1',
      activeDocument: {
        id: 77,
        title: 'Phase06Doc',
        width: 400,
        height: 300,
        resolution: 72,
        activeLayers: [
          {
            id: 9,
            name: 'TopLayer',
            kind: 'pixel',
            locked: false,
            get grouped() { return isGrouped; },
          },
        ],
      },
    },
    core: {
      executeAsModal: async (fn) => fn({}),
      performMenuCommand: async (arg) => {
        played.push({ menuCommand: arg });
        return true;
      },
    },
    action: {
      batchPlay: async (descs) => {
        played.push(descs[0]);
        return [{}];
      },
    },
  };

  setMockEnv({ photoshop: mockPs });
  const registry = createDefaultRegistry();
  assert.equal(registry.size(), 100, 'All 98 baseline command IDs plus 2 v3 typed layer commands must be preserved');
  const executor = new CommandExecutor();

  // 1. Two-way Clipping Mask: unclipped -> groupEvent; clipped -> ungroup
  const clipCmd = registry.getById('layer.createClippingMask');
  isGrouped = false;
  const clipRes = await executor.execute(clipCmd);
  assert.equal(clipRes.ok, true);
  assert.equal(played[played.length - 1]._obj, 'groupEvent');

  isGrouped = true;
  const unclipRes = await executor.execute(clipCmd);
  assert.equal(unclipRes.ok, true);
  assert.equal(played[played.length - 1]._obj, 'ungroup');

  // 2. Locale-independent Reduce Noise: plays _obj:'denoise' directly instead of English menuTitle
  const denoiseCmd = registry.getById('filter.reduceNoise');
  const dnRes = await executor.execute(denoiseCmd);
  assert.equal(dnRes.ok, true);
  assert.equal(played[played.length - 1]._obj, 'denoise');

  // 3. Distinct export.quickJpeg handler (JPEG copy save dialog, not duplicate of export.exportAs 3443)
  const jpegCmd = registry.getById('export.quickJpeg');
  const jpegRes = await executor.execute(jpegCmd);
  assert.equal(jpegRes.ok, true);
  assert.equal(played[played.length - 1]._obj, 'save');
  assert.equal(played[played.length - 1].as._obj, 'JPEG');
  assert.equal(played[played.length - 1].copy, true);

  setMockEnv(null);
});
