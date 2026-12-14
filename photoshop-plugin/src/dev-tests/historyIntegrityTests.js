// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Development-Only Real-Host History & Undo Integrity Tests
 */
'use strict';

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

function getHistoryIntegrityTests() {
  return [
    {
      id: 'history.singleUndoRename',
      name: 'Single-Step Undo for Targeted Layer Rename',
      expected: 'Rename "BeforeName" -> "AfterName", 1 Undo restores "BeforeName"',
      async run({ registry, executor, factory }) {
        const doc = await factory.createDisposableDocument('QT_UndoRename');
        let lyr = null;
        await executeModal('QT DevTest: Create Layer', async () => {
          lyr = await doc.createLayer({ name: 'BeforeName' });
        });
        const r = await executor.execute(registry.getById('layer.rename'), {
          typedArgs: { value: 'AfterName' },
          target: { documentId: doc.id, layerId: lyr.id, expectedName: 'BeforeName' },
        });
        assertEq(r.ok, true, 'Rename must succeed');
        assertEq(lyr.name, 'AfterName', 'Layer name should be AfterName');
        await factory.undoOnce();
        const afterUndo = TargetIndex.findLiveLayerById(doc.layers, lyr.id);
        assertEq(afterUndo.name, 'BeforeName', 'Single Undo must restore BeforeName');
        return { actual: `BeforeName -> AfterName -> ${afterUndo.name}` };
      },
    },
    {
      id: 'history.cancelLeavesNoMutation',
      name: 'Cancelled Destructive Action Leaves Zero Mutation',
      expected: 'Declined layer.delete leaves layer intact',
      async run({ registry, executor, factory }) {
        const doc = await factory.createDisposableDocument('QT_CancelClean');
        let lyr = null;
        await executeModal('QT DevTest: Create Layer', async () => {
          lyr = await doc.createLayer({ name: 'KeepMe' });
        });
        const res = await executor.execute(registry.getById('layer.delete'));
        assertEq(res.cancelled, true, 'Declined destructive command must cancel');
        const stillThere = TargetIndex.findLiveLayerById(doc.layers, lyr.id);
        assertEq(Boolean(stillThere), true, 'Layer must still exist after cancellation');
        return { actual: 'Declined delete cancelled cleanly; layer preserved' };
      },
    },
  ];
}

module.exports = { getHistoryIntegrityTests };
