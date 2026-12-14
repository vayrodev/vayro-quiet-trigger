// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createDefaultRegistry } = require('../../photoshop-plugin/src/commands/index.js');
const { createDefaultRuntimeRunner } = require('../../photoshop-plugin/src/dev-tests/devTestPanelUI.js');
const { formatReportAsMarkdown } = require('../../photoshop-plugin/src/dev-tests/testReportExporter.js');
const { TEST_STATUS } = require('../../photoshop-plugin/src/dev-tests/runtimeTestRunner.js');
const { setMockEnv } = require('../../photoshop-plugin/src/core/psEnv.js');
const { buildCcx, collectEntries } = require('../../scripts/build/build-ccx.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function createInteractiveMockPhotoshop() {
  let nextDocId = 100;
  let nextLayerId = 1000;
  const documents = [];
  let activeDocument = null;
  const preExistingUserDoc = {
    id: 1,
    title: 'UserPersonalWork.psd',
    width: 1920,
    height: 1080,
    resolution: 72,
    mode: 'RGBColorMode',
    activeLayers: [],
    layers: [],
    closed: false,
    async closeWithoutSaving() { this.closed = true; },
  };
  documents.push(preExistingUserDoc);
  activeDocument = preExistingUserDoc;

  function makeLayer(opts = {}, kind = 'pixel') {
    const lyr = {
      id: nextLayerId++,
      name: opts.name || 'Layer',
      kind,
      opacity: typeof opts.opacity === 'number' ? opts.opacity : 100,
      fillOpacity: 100,
      visible: true,
      locked: false,
      allLocked: false,
      layers: kind === 'group' ? [] : undefined,
      async applyGaussianBlur() { return true; },
      move(targetGroup) {
        if (targetGroup && Array.isArray(targetGroup.layers)) {
          // Remove from root doc layers if present
          if (activeDocument) {
            const idx = activeDocument.layers.indexOf(lyr);
            if (idx >= 0) activeDocument.layers.splice(idx, 1);
          }
          targetGroup.layers.push(lyr);
        }
      },
    };
    return lyr;
  }

  function snapshotDoc(doc) {
    const snapLayer = (l) => ({
      ref: l,
      name: l.name,
      opacity: l.opacity,
      fillOpacity: l.fillOpacity,
      children: Array.isArray(l.layers) ? l.layers.map(snapLayer) : null,
    });
    return doc.layers.map(snapLayer);
  }

  function restoreDoc(snaps) {
    for (const s of snaps) {
      s.ref.name = s.name;
      s.ref.opacity = s.opacity;
      s.ref.fillOpacity = s.fillOpacity;
      if (s.children) restoreDoc(s.children);
    }
  }

  const app = {
    version: '26.8.1-mock',
    get activeDocument() { return activeDocument; },
    set activeDocument(d) { activeDocument = d; },
    documents,
    async createDocument(opts = {}) {
      const doc = {
        id: nextDocId++,
        title: opts.name || 'Untitled',
        width: opts.width || 960,
        height: opts.height || 640,
        resolution: opts.resolution || 72,
        mode: 'RGBColorMode',
        layers: [],
        activeLayers: [],
        _history: [],
        _hasSelection: false,
        selection: {
          get bounds() {
            return doc._hasSelection ? { left: 0, top: 0, right: 100, bottom: 100 } : null;
          },
          async selectAll() { doc._hasSelection = true; },
          async deselect() { doc._hasSelection = false; },
          async feather() {
            if (!doc._hasSelection) throw new Error('No selection');
            return true;
          },
        },
        async createLayer(lOpts = {}) {
          const l = makeLayer(lOpts, 'pixel');
          doc.layers.push(l);
          doc.activeLayers = [l];
          return l;
        },
        async createLayerGroup(gOpts = {}) {
          const g = makeLayer(gOpts, 'group');
          doc.layers.push(g);
          doc.activeLayers = [g];
          return g;
        },
        async closeWithoutSaving() {
          const i = documents.indexOf(doc);
          if (i >= 0) documents.splice(i, 1);
          if (activeDocument === doc) activeDocument = documents[0] || null;
        },
      };
      documents.push(doc);
      activeDocument = doc;
      return doc;
    },
  };

  const mockPs = {
    app,
    core: {
      async executeAsModal(fn) {
        return fn({
          hostControl: {
            async suspendHistory(opts) {
              const targetDoc = documents.find((d) => d.id === opts.documentID) || activeDocument;
              if (targetDoc) {
                targetDoc._history.push(snapshotDoc(targetDoc));
              }
              return 1;
            },
            async resumeHistory() {},
          },
        });
      },
    },
    action: {
      async batchPlay(descs) {
        for (const d of descs || []) {
          if (d && d._obj === 'select' && d._target && d._target[0] && d._target[0]._ref === 'historyState') {
            if (activeDocument && activeDocument._history.length > 0) {
              const prev = activeDocument._history.pop();
              restoreDoc(prev);
            }
          } else if (d && d._obj === 'select' && d._target && d._target[0] && d._target[0]._ref === 'layer' && typeof d._target[0]._id === 'number') {
            const { TargetIndex } = require('../../photoshop-plugin/src/core/targetIndex.js');
            const found = activeDocument ? TargetIndex.findLiveLayerById(activeDocument.layers, d._target[0]._id) : null;
            if (found) activeDocument.activeLayers = [found];
          } else if (d && d._obj === 'get' && d._target && d._target[0] && d._target[0]._property === 'hasUserMask') {
            return [{ hasUserMask: Boolean(activeDocument && activeDocument._maskAdded) }];
          } else if (d && d._obj === 'make' && d.at && d.at._value === 'mask') {
            if (activeDocument) activeDocument._maskAdded = true;
          }
        }
        return [{}];
      },
    },
  };

  return { mockPs, preExistingUserDoc };
}

test('Phase 1-6: RuntimeTestRunner executes all suites, protects user documents, cleans up disposable docs, and exports JSON/MD reports', async () => {
  const { mockPs, preExistingUserDoc } = createInteractiveMockPhotoshop();
  setMockEnv({ photoshop: mockPs });
  try {
    const registry = createDefaultRegistry();
    const runner = createDefaultRuntimeRunner({ registry });
    const report = await runner.runSuites(null);

    assert.equal(report.summary.failed, 0, `Expected 0 failures, got: ${JSON.stringify(report.results.filter((r) => r.status === TEST_STATUS.REAL_HOST_FAIL))}`);
    assert.ok(report.summary.byStatus.MOCK_PASS >= 15, `Expected >= 15 passing tests, got ${report.summary.byStatus.MOCK_PASS}`);
    assert.equal(report.summary.byStatus.UI_MANUAL_REQUIRED, 1, 'Manual IME/hotkey test must remain UI_MANUAL_REQUIRED');

    // User's pre-existing document MUST remain untouched and open, and ALL disposable docs closed!
    assert.equal(preExistingUserDoc.closed, false, 'Pre-existing user document must NEVER be closed');
    assert.equal(mockPs.app.documents.length, 1, 'All disposable test documents must be cleaned up');
    assert.equal(mockPs.app.documents[0].id, preExistingUserDoc.id);

    // Markdown report formatting
    const md = formatReportAsMarkdown(report);
    assert.ok(md.includes(report.runId));
    assert.ok(md.includes('flagship.en.twoLogo'));
    assert.ok(md.includes('flagship.fa.twoLogo'));
    assert.ok(md.includes('UI_MANUAL_REQUIRED'));
  } finally {
    setMockEnv(null);
  }
});

test('Phase 7: Production CCX strictly excludes src/dev-tests/, while DEVTEST CCX includes all dev-test modules', () => {
  const pluginDir = path.join(REPO_ROOT, 'photoshop-plugin');
  const prodEntries = collectEntries(pluginDir, ['manifest.json', 'index.html', 'index.js', 'styles.css', 'src', 'assets/icons'], { includeDevTests: false }).map((e) => e.rel);
  const devEntries = collectEntries(pluginDir, ['manifest.json', 'index.html', 'index.js', 'styles.css', 'src', 'assets/icons'], { includeDevTests: true }).map((e) => e.rel);

  assert.equal(prodEntries.some((p) => p.includes('dev-tests')), false, 'Production CCX MUST contain ZERO dev-tests files');
  assert.ok(devEntries.includes('src/dev-tests/runtimeTestRunner.js'), 'DEVTEST CCX must include runtimeTestRunner.js');
  assert.ok(devEntries.includes('src/dev-tests/devTestPanelUI.js'), 'DEVTEST CCX must include devTestPanelUI.js');
  assert.ok(devEntries.includes('src/dev-tests/testDocumentFactory.js'), 'DEVTEST CCX must include testDocumentFactory.js');
  assert.ok(devEntries.includes('src/dev-tests/targetIntegrityTests.js'), 'DEVTEST CCX must include targetIntegrityTests.js');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qt-ccx-split-'));
  try {
    const prod = buildCcx({ outDir: tmpDir, includeDevTests: false });
    const dev = buildCcx({ outDir: tmpDir, includeDevTests: true });
    assert.ok(prod.outPath.endsWith('VAYRO-Quiet-Trigger-Photoshop-3.0.0.ccx'));
    assert.ok(dev.outPath.endsWith('VAYRO-Quiet-Trigger-Photoshop-3.0.0-DEVTEST.ccx'));
    assert.ok(dev.entryCount > prod.entryCount);
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});
