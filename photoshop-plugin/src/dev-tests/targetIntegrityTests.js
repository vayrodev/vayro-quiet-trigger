// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Development-Only Real-Host Target Integrity & Flagship Tests
 */
'use strict';

const { parseQuery } = require('../search/queryParser.js');
const { executeModal } = require('../core/commandExecutor.js');
const { TargetIndex } = require('../core/targetIndex.js');

function assertEq(actual, expected, msg) {
  if (actual !== expected) {
    const err = new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    err.expected = expected;
    err.actual = actual;
    throw err;
  }
}

function assertApprox(actual, expected, tol, msg) {
  if (typeof actual !== 'number' || Math.abs(actual - expected) > tol) {
    const err = new Error(`${msg}: expected ~${expected} (±${tol}), got ${actual}`);
    err.expected = expected;
    err.actual = actual;
    throw err;
  }
}

function getTargetIntegrityTests() {
  return [
    {
      id: 'flagship.en.twoLogo',
      name: 'Flagship EN: @logo opacity 35 (Header 82% / Footer 64% / Control 91% + 1 Undo)',
      expected: 'Ambiguous rejected -> Footer=35%, Header=82%, Control=91% -> 1 Undo restores Footer=64%',
      async run({ ps, registry, executor, targetIndex, factory }) {
        const fx = await factory.createFlagshipFixture('EN');
        await targetIndex.ensureLayerIndex({ force: true });

        const parsed = parseQuery('@logo opacity 35');
        assertEq(parsed.kind, 'valid_intent', 'Query must parse as valid_intent');

        // 1. Ambiguity must reject without explicit selection
        const amb = targetIndex.resolveLayerTarget(parsed.target, null);
        assertEq(amb.status, 'ambiguous', 'Two Logo layers must resolve as ambiguous');
        assertApprox(fx.headerLogo.opacity, 82, 0.51, 'Header unchanged on ambiguity');
        assertApprox(fx.footerLogo.opacity, 64, 0.51, 'Footer unchanged on ambiguity');

        // 2. Explicit Footer selection
        const resolved = targetIndex.resolveLayerTarget(parsed.target, fx.footerLogo.id);
        assertEq(resolved.status, 'unique', 'Explicit Footer ID must resolve uniquely');

        const res = await executor.execute(registry.getById('layer.setOpacity'), {
          typedArgs: parsed.arg,
          target: { documentId: fx.docA.id, layerId: fx.footerLogo.id, expectedName: 'Logo' },
        });
        assertEq(res.ok, true, 'Footer opacity execution must succeed');

        const liveFooter = TargetIndex.findLiveLayerById(fx.docA.layers, fx.footerLogo.id);
        const liveHeader = TargetIndex.findLiveLayerById(fx.docA.layers, fx.headerLogo.id);
        const liveControl = TargetIndex.findLiveLayerById(fx.docB.layers, fx.controlLogo.id);
        assertApprox(liveFooter.opacity, 35, 0.51, 'Footer opacity after execute');
        assertApprox(liveHeader.opacity, 82, 0.51, 'Header opacity must remain 82%');
        assertApprox(liveControl.opacity, 91, 0.51, 'Control doc Logo must remain 91%');

        // 3. Single Photoshop Undo restores Footer to 64%
        await factory.undoOnce();
        const afterUndoFooter = TargetIndex.findLiveLayerById(fx.docA.layers, fx.footerLogo.id);
        assertApprox(afterUndoFooter.opacity, 64, 0.51, 'Single Undo must restore Footer to 64%');
        assertApprox(liveHeader.opacity, 82, 0.51, 'Header must stay 82% after Undo');

        return {
          actual: `Footer: 64% -> 35% -> ${Math.round(afterUndoFooter.opacity)}% (Header=${Math.round(liveHeader.opacity)}%, Control=${Math.round(liveControl.opacity)}%)`,
        };
      },
    },
    {
      id: 'flagship.fa.twoLogo',
      name: 'Flagship FA: @لوگو شفافیت ۳۵ (Header 82% / Footer 64% + 1 Undo)',
      expected: 'Persian Footer=35%, Persian Header=82%, English pair & Control unchanged -> 1 Undo restores 64%',
      async run({ registry, executor, targetIndex, factory }) {
        const fx = await factory.createFlagshipFixture('FA');
        await targetIndex.ensureLayerIndex({ force: true });

        const parsed = parseQuery('@لوگو شفافیت ۳۵');
        assertEq(parsed.kind, 'valid_intent', 'Persian query must parse as valid_intent');
        assertEq(parsed.arg.value, 35, 'Persian digits ۳۵ must normalize to 35');

        const amb = targetIndex.resolveLayerTarget(parsed.target, null);
        assertEq(amb.status, 'ambiguous', 'Two Persian لوگو layers must be ambiguous');

        const res = await executor.execute(registry.getById('layer.setOpacity'), {
          typedArgs: parsed.arg,
          target: { documentId: fx.docA.id, layerId: fx.footerFaLogo.id, expectedName: 'لوگو' },
        });
        assertEq(res.ok, true, 'Persian Footer opacity execution must succeed');

        const liveFaFooter = TargetIndex.findLiveLayerById(fx.docA.layers, fx.footerFaLogo.id);
        const liveFaHeader = TargetIndex.findLiveLayerById(fx.docA.layers, fx.headerFaLogo.id);
        const liveEnFooter = TargetIndex.findLiveLayerById(fx.docA.layers, fx.footerLogo.id);
        assertApprox(liveFaFooter.opacity, 35, 0.51, 'Persian Footer must become 35%');
        assertApprox(liveFaHeader.opacity, 82, 0.51, 'Persian Header must remain 82%');
        assertApprox(liveEnFooter.opacity, 64, 0.51, 'English Footer must remain 64%');

        await factory.undoOnce();
        const afterUndo = TargetIndex.findLiveLayerById(fx.docA.layers, fx.footerFaLogo.id);
        assertApprox(afterUndo.opacity, 64, 0.51, 'Single Undo must restore Persian Footer to 64%');

        return { actual: `لوگو Footer: 64% -> 35% -> ${Math.round(afterUndo.opacity)}%` };
      },
    },
    {
      id: 'target.docSwitch',
      name: 'Document Creation & #doc Switching',
      expected: 'activateDocument switches activeDocument cleanly by ID',
      async run({ ps, executor, targetIndex, factory }) {
        const doc1 = await factory.createDisposableDocument('QT_Switch_A');
        const doc2 = await factory.createDisposableDocument('QT_Switch_B');
        const docs = targetIndex.searchDocuments(parseQuery('#QT_Switch_A').target);
        assertEq(docs.length >= 1, true, 'Must find QT_Switch_A in open documents');
        const sw = await executor.activateDocument(doc1.id);
        assertEq(sw.ok, true, 'activateDocument must succeed');
        assertEq(ps.app.activeDocument.id, doc1.id, 'Active document must match doc1.id');
        const sw2 = await executor.activateDocument(doc2.id);
        assertEq(sw2.ok, true, 'Switch to doc2 must succeed');
        assertEq(ps.app.activeDocument.id, doc2.id, 'Active document must match doc2.id');
        return { actual: `Switched doc1(${doc1.id}) <-> doc2(${doc2.id})` };
      },
    },
    {
      id: 'target.staleRejection',
      name: 'Stale Target Rejection (Renamed / Document Switched)',
      expected: 'Stale target aborts with stale=true and zero mutation',
      async run({ ps, registry, executor, factory }) {
        const fx = await factory.createFlagshipFixture('STALE');
        // Rename Footer externally before execution
        await executeModal('QT DevTest: Rename Externally', async () => {
          fx.footerLogo.name = 'Logo_Moved_Or_Renamed';
        });
        const staleRename = await executor.execute(registry.getById('layer.setOpacity'), {
          typedArgs: { value: 20, unit: '%' },
          target: { documentId: fx.docA.id, layerId: fx.footerLogo.id, expectedName: 'Logo' },
        });
        assertEq(staleRename.ok, false, 'Stale renamed target must be rejected');
        assertEq(staleRename.stale, true, 'Must report stale=true');
        assertApprox(fx.footerLogo.opacity, 64, 0.51, 'Stale layer opacity must remain 64%');

        // Switch document before execution
        await executor.activateDocument(fx.docB.id);
        const staleDoc = await executor.execute(registry.getById('layer.setOpacity'), {
          typedArgs: { value: 20, unit: '%' },
          target: { documentId: fx.docA.id, layerId: fx.headerLogo.id, expectedName: 'Logo' },
        });
        assertEq(staleDoc.ok, false, 'Document switch must abort stale target');
        assertEq(staleDoc.stale, true, 'Must report stale=true on doc mismatch');
        assertApprox(fx.controlLogo.opacity, 91, 0.51, 'Control doc must NEVER receive fallback edit');
        return { actual: 'Both renamed-target and switched-doc stale intents aborted cleanly' };
      },
    },
    {
      id: 'target.lockedHiddenProtection',
      name: 'Locked & Hidden Layer Protection (No Auto-Unlock / No Auto-Unhide)',
      expected: 'Gaussian Blur blocked on locked layer; selecting hidden layer keeps visible=false',
      async run({ registry, executor, factory }) {
        const doc = await factory.createDisposableDocument('QT_Protect');
        let lockedLyr = null;
        let hiddenLyr = null;
        await executeModal('QT DevTest: Setup Locked & Hidden', async () => {
          lockedLyr = await doc.createLayer({ name: 'LockedLyr' });
          if ('allLocked' in lockedLyr) lockedLyr.allLocked = true;
          else lockedLyr.locked = true;
          hiddenLyr = await doc.createLayer({ name: 'HiddenLyr' });
          hiddenLyr.visible = false;
        });

        const blurLocked = await executor.execute(registry.getById('filter.gaussianBlur'), {
          typedArgs: { value: 2.5, unit: 'px' },
          target: { documentId: doc.id, layerId: lockedLyr.id, expectedName: 'LockedLyr' },
        });
        assertEq(blurLocked.ok, false, 'Blur on locked layer must be blocked');

        const selHidden = await executor.selectLayer(doc.id, hiddenLyr.id);
        assertEq(selHidden.ok, true, 'Selecting hidden layer must succeed');
        assertEq(hiddenLyr.visible, false, 'Hidden layer must remain hidden (visible=false)');
        return { actual: 'Locked blur blocked; hidden layer stayed visible=false' };
      },
    },
    {
      id: 'target.cacheInvalidation',
      name: 'Context & TargetIndex Cache Invalidation',
      expected: 'Invalidation reflects newly created layer immediately on next ensureLayerIndex',
      async run({ targetIndex, factory }) {
        const doc = await factory.createDisposableDocument('QT_CacheInv');
        const idx1 = await targetIndex.ensureLayerIndex({ force: true });
        const beforeCount = idx1.layers.length;
        await executeModal('QT DevTest: Add Layer', async () => {
          await doc.createLayer({ name: 'FreshLayer_V3' });
        });
        targetIndex.invalidate();
        const idx2 = await targetIndex.ensureLayerIndex();
        assertEq(idx2.layers.length, beforeCount + 1, 'Index must reflect newly added layer after invalidation');
        return { actual: `Layers: ${beforeCount} -> ${idx2.layers.length}` };
      },
    },
    {
      id: 'ui.manual.imeAndHotkey',
      name: 'Manual UI Check: Persian IME Composition & OS Hotkey Activation',
      expected: 'IME Enter commits composition without premature dispatch; Ctrl+Alt+Space activates only in Photoshop',
      manualOnly: true,
    },
  ];
}

module.exports = { getTargetIntegrityTests };
