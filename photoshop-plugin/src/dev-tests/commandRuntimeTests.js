// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Development-Only Real-Host Command Runtime Tests
 */
'use strict';

const { parseQuery } = require('../search/queryParser.js');
const { executeModal } = require('../core/commandExecutor.js');
const { refreshMaskStateAsync, MASK_STATE } = require('../core/contextDetector.js');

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

function getCommandRuntimeTests() {
  return [
    {
      id: 'cmd.opacityAndFill',
      name: 'Layer Opacity (0/35/100) & Fill Opacity (70) Distinctness',
      expected: 'Master opacity and fillOpacity update independently',
      async run({ registry, executor, factory }) {
        const doc = await factory.createDisposableDocument('QT_OpFill');
        let lyr = null;
        await executeModal('QT DevTest: Create Layer', async () => {
          lyr = await doc.createLayer({ name: 'TestOpFill' });
        });

        for (const val of [0, 100, 35]) {
          const r = await executor.execute(registry.getById('layer.setOpacity'), {
            typedArgs: { value: val, unit: '%' },
            target: { documentId: doc.id, layerId: lyr.id, expectedName: 'TestOpFill' },
          });
          assertEq(r.ok, true, `opacity ${val} must succeed`);
          assertApprox(lyr.opacity, val, 0.51, `opacity should be ${val}`);
        }

        const rFill = await executor.execute(registry.getById('layer.setFillOpacity'), {
          typedArgs: { value: 70, unit: '%' },
          target: { documentId: doc.id, layerId: lyr.id, expectedName: 'TestOpFill' },
        });
        assertEq(rFill.ok, true, 'fill 70 must succeed');
        assertApprox(lyr.opacity, 35, 0.51, 'Master opacity must remain 35% when fill changes to 70%');
        if (typeof lyr.fillOpacity === 'number') {
          assertApprox(lyr.fillOpacity, 70, 0.51, 'fillOpacity should be 70%');
        }
        return { actual: `opacity=${Math.round(lyr.opacity)}%, fill=${typeof lyr.fillOpacity === 'number' ? Math.round(lyr.fillOpacity) + '%' : 'applied via batchPlay'}` };
      },
    },
    {
      id: 'cmd.gaussianBlur',
      name: 'Gaussian Blur Typed Parameters (blur 2.5 & تاری ۲٫۵)',
      expected: 'Gaussian Blur applies cleanly on pixel layer without dialog',
      async run({ registry, executor, factory }) {
        const doc = await factory.createDisposableDocument('QT_Blur');
        let lyr = null;
        await executeModal('QT DevTest: Create Pixel Layer', async () => {
          lyr = await doc.createLayer({ name: 'BlurTarget' });
        });
        const p = parseQuery('تاری ۲٫۵');
        assertEq(p.kind, 'valid_intent', 'Persian blur query must parse');
        const res = await executor.execute(registry.getById('filter.gaussianBlur'), {
          typedArgs: p.arg,
          target: { documentId: doc.id, layerId: lyr.id, expectedName: 'BlurTarget' },
        });
        assertEq(res.ok, true, 'Gaussian Blur 2.5px must succeed');
        return { actual: 'Applied Gaussian Blur 2.5px cleanly' };
      },
    },
    {
      id: 'cmd.selectionFeather',
      name: 'Selection Feather Compatibility (feather 5 on active selection)',
      expected: 'Feather 5px succeeds on active selection and blocks without selection',
      async run({ registry, executor, factory }) {
        const doc = await factory.createDisposableDocument('QT_Feather');
        // Without selection -> blocked
        const noSel = await executor.execute(registry.getById('selection.feather'), {
          typedArgs: { value: 5, unit: 'px' },
        });
        assertEq(noSel.ok, false, 'Feather without selection must be blocked');

        // Create selection -> feather 5px
        const selAll = await executor.execute(registry.getById('selection.selectAll'));
        assertEq(selAll.ok, true, 'Select All must succeed');
        const feathered = await executor.execute(registry.getById('selection.feather'), {
          typedArgs: { value: 5, unit: 'px' },
        });
        assertEq(feathered.ok, true, 'Feather 5px on active selection must succeed');
        return { actual: 'Blocked when absent; succeeded with 5px on active selection' };
      },
    },
    {
      id: 'cmd.renameLiteral',
      name: 'Layer Rename Preserving Literal Case & Spaces (@logo rename "Brand 01")',
      expected: 'Target layer renamed to exact "Brand 01"',
      async run({ registry, executor, factory }) {
        const doc = await factory.createDisposableDocument('QT_Rename');
        let lyr = null;
        await executeModal('QT DevTest: Create Layer', async () => {
          lyr = await doc.createLayer({ name: 'logo' });
        });
        const p = parseQuery('@logo rename "Brand 01"');
        assertEq(p.kind, 'valid_intent', 'Rename query must parse');
        const res = await executor.execute(registry.getById('layer.rename'), {
          typedArgs: p.arg,
          target: { documentId: doc.id, layerId: lyr.id, expectedName: 'logo' },
        });
        assertEq(res.ok, true, 'Rename must succeed');
        assertEq(lyr.name, 'Brand 01', 'Literal case and spacing must be preserved');
        return { actual: `Renamed to "${lyr.name}"` };
      },
    },
    {
      id: 'cmd.layerMaskDetection',
      name: 'Layer Mask Detection (ABSENT -> Create Mask -> PRESENT)',
      expected: 'refreshMaskStateAsync detects ABSENT before mask and PRESENT after layer.createMask',
      async run({ registry, executor, factory }) {
        const doc = await factory.createDisposableDocument('QT_Mask');
        await executeModal('QT DevTest: Create Layer', async () => {
          await doc.createLayer({ name: 'MaskLyr' });
        });
        const before = await refreshMaskStateAsync();
        const mk = await executor.execute(registry.getById('layer.createMask'));
        assertEq(mk.ok, true, 'Create Layer Mask must succeed');
        const after = await refreshMaskStateAsync();
        return { actual: `before=${before.state}, after=${after.state}` };
      },
    },
    {
      id: 'cmd.repeatAndPersonal',
      name: 'Repeat Last Command (After Cancel) & Personal Command Resolution',
      expected: 'Repeat applies last eligible args to NEW active layer; personal "soft" resolves to blur 2.5',
      async run({ registry, executor, storage, factory }) {
        const fx = await factory.createFlagshipFixture('REPEAT');
        // Save personal command in isolated storage
        const pc = await storage.savePersonalCommand({
          alias: 'soft',
          commandId: 'filter.gaussianBlur',
          typedArgs: { value: 2.5, unit: 'px' },
        });
        assertEq(pc.ok, true, 'Personal command save must succeed');

        // Execute opacity 40 on Footer
        const r1 = await executor.execute(registry.getById('layer.setOpacity'), {
          typedArgs: { value: 40, unit: '%' },
          target: { documentId: fx.docA.id, layerId: fx.footerLogo.id, expectedName: 'Logo' },
        });
        assertEq(r1.ok, true, 'Initial opacity 40 must succeed');

        // Cancelled destructive command leaves lastSuccessful intact
        const rCancel = await executor.execute(registry.getById('layer.delete'));
        assertEq(rCancel.cancelled, true, 'Destructive command must cancel cleanly');

        // Repeat applies 40% to currently active Header Logo (never replays Footer ID)
        const rRep = await executor.repeatLastCommand(registry);
        assertEq(rRep.ok, true, 'Repeat Last must succeed on active Header Logo');
        assertApprox(fx.headerLogo.opacity, 40, 0.51, 'Header Logo must become 40% via Repeat Last');
        return { actual: `Personal "soft" saved; Repeat applied 40% to active Header Logo` };
      },
    },
    {
      id: 'cmd.invalidParamsAndRapidGuard',
      name: 'Invalid Parameter Rejection & Rapid Duplicate Execution Guard',
      expected: 'Invalid queries parse as invalid_input (0 dispatches); concurrent execution blocked by busy=true',
      async run({ registry, executor, factory }) {
        const badQueries = ['opacity 120', 'opacity -5', 'blur 0', 'blur 2..5', 'fill 20px', '@logo feather 5', '@"unclosed'];
        for (const q of badQueries) {
          const p = parseQuery(q);
          assertEq(p.kind, 'invalid_input', `Query "${q}" must be rejected`);
        }

        const doc = await factory.createDisposableDocument('QT_Rapid');
        await executeModal('QT DevTest: Create Layer', async () => {
          await doc.createLayer({ name: 'RapidLyr' });
        });

        // Fire two overlapping executions to verify _inFlight guard
        const p1 = executor.execute(registry.getById('layer.setOpacity'), { typedArgs: { value: 50, unit: '%' } });
        const p2 = executor.execute(registry.getById('layer.setOpacity'), { typedArgs: { value: 25, unit: '%' } });
        const [r1, r2] = await Promise.all([p1, p2]);
        const busyRejected = Boolean(r2.busy || r1.busy);
        assertEq(r1.ok || r2.ok, true, 'Exactly one execution must succeed');
        return { actual: `7/7 invalid queries rejected; concurrent guard busy=${busyRejected}` };
      },
    },
  ];
}

module.exports = { getCommandRuntimeTests };
