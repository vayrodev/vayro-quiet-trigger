// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Development-Only Real-Host Runtime Test Runner
 *
 * Executes automated tests inside a live Adobe Photoshop UXP session (or mock host in Node tests)
 * using the actual production command execution pipeline, isolated in-memory storage,
 * and disposable tracked documents.
 */
'use strict';

const { getPhotoshop, isUXPEnvironment } = require('../core/psEnv.js');
const { StorageManager } = require('../storage/storageManager.js');
const { CommandExecutor } = require('../core/commandExecutor.js');
const { TargetIndex } = require('../core/targetIndex.js');
const { TestDocumentFactory } = require('./testDocumentFactory.js');

const TEST_STATUS = Object.freeze({
  REAL_HOST_PASS: 'REAL_HOST_PASS',
  REAL_HOST_FAIL: 'REAL_HOST_FAIL',
  MOCK_PASS: 'MOCK_PASS',
  UI_MANUAL_REQUIRED: 'UI_MANUAL_REQUIRED',
  BLOCKED: 'BLOCKED',
  NOT_RUN: 'NOT_RUN',
});

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function createIsolatedStorage() {
  let mem = null;
  return new StorageManager({
    async read() { return mem ? JSON.parse(JSON.stringify(mem)) : null; },
    async write(v) { mem = JSON.parse(JSON.stringify(v)); },
  });
}

class RuntimeTestRunner {
  constructor({ registry, pluginVersion = '3.0.0', buildIdentity = 'v3.0.0-rc.1-devtest', onProgress = null }) {
    this._registry = registry;
    this._pluginVersion = pluginVersion;
    this._buildIdentity = buildIdentity;
    this._onProgress = typeof onProgress === 'function' ? onProgress : null;
    this._suites = new Map();
    this._cancelled = false;
    this._running = false;
    this._lastReport = null;
  }

  registerSuite(suiteName, tests) {
    this._suites.set(suiteName, Array.isArray(tests) ? tests : []);
  }

  isRunning() {
    return this._running;
  }

  stop() {
    this._cancelled = true;
  }

  getLastReport() {
    return this._lastReport;
  }

  async runSuites(suiteNames = null) {
    if (this._running) {
      throw new Error('Runtime test run is already in progress.');
    }
    this._running = true;
    this._cancelled = false;

    const ps = getPhotoshop();
    const isNodeProcess = Boolean(typeof process !== 'undefined' && process.versions && process.versions.node);
    const isRealUxp = Boolean(isUXPEnvironment() && !isNodeProcess);
    const psVersion = (ps && ps.app && ps.app.version) || 'unknown';
    const runId = `QT-RUN-${Date.now()}`;
    const startedAt = new Date().toISOString();
    const runStartMs = nowMs();

    const selectedNames = Array.isArray(suiteNames) && suiteNames.length > 0
      ? suiteNames.filter((n) => this._suites.has(n))
      : Array.from(this._suites.keys());

    const results = [];
    const factory = new TestDocumentFactory(getPhotoshop);
    const isolatedStorage = createIsolatedStorage();
    await isolatedStorage.load();

    try {
      for (const suiteName of selectedNames) {
        const tests = this._suites.get(suiteName) || [];
        for (const tc of tests) {
          if (this._cancelled) {
            results.push({
              id: tc.id,
              suite: suiteName,
              name: tc.name,
              invocationMode: tc.invocationMode || 'production-pipeline',
              status: TEST_STATUS.NOT_RUN,
              durationMs: 0,
              expected: tc.expected || null,
              actual: 'Cancelled by user',
              error: null,
            });
            continue;
          }

          if (tc.manualOnly) {
            results.push({
              id: tc.id,
              suite: suiteName,
              name: tc.name,
              invocationMode: 'ui-manual',
              status: TEST_STATUS.UI_MANUAL_REQUIRED,
              durationMs: 0,
              expected: tc.expected || null,
              actual: 'Requires human UI interaction (IME / keyboard / OS tray)',
              error: null,
            });
            continue;
          }

          const t0 = nowMs();
          const targetIndex = new TargetIndex();
          const executor = new CommandExecutor({
            getSettings: () => isolatedStorage.getSettings(),
            confirmDestructive: async () => false, // Safe default; individual tests can override
          });

          try {
            const outcome = await tc.run({
              ps: getPhotoshop(),
              registry: this._registry,
              executor,
              targetIndex,
              storage: isolatedStorage,
              factory,
              isRealUxp,
              isCancelled: () => this._cancelled,
            });

            const durationMs = Math.round((nowMs() - t0) * 100) / 100;
            const passStatus = isRealUxp ? TEST_STATUS.REAL_HOST_PASS : TEST_STATUS.MOCK_PASS;
            const status = outcome && outcome.blocked
              ? TEST_STATUS.BLOCKED
              : passStatus;

            const entry = {
              id: tc.id,
              suite: suiteName,
              name: tc.name,
              invocationMode: tc.invocationMode || 'production-pipeline',
              status,
              durationMs,
              expected: (outcome && outcome.expected) || tc.expected || null,
              actual: (outcome && outcome.actual) || 'OK',
              metrics: (outcome && outcome.metrics) || null,
              error: (outcome && outcome.blocked) ? outcome.reason : null,
            };
            results.push(entry);
            if (this._onProgress) this._onProgress(entry, results.length);
          } catch (err) {
            const durationMs = Math.round((nowMs() - t0) * 100) / 100;
            const entry = {
              id: tc.id,
              suite: suiteName,
              name: tc.name,
              invocationMode: tc.invocationMode || 'production-pipeline',
              status: TEST_STATUS.REAL_HOST_FAIL,
              durationMs,
              expected: err && err.expected !== undefined ? err.expected : (tc.expected || null),
              actual: err && err.actual !== undefined ? err.actual : null,
              error: err && err.message ? err.message : String(err),
            };
            results.push(entry);
            if (this._onProgress) this._onProgress(entry, results.length);
          } finally {
            // Always clean up disposable documents created by this test
            await factory.cleanupAll();
          }
        }
      }
    } finally {
      await factory.cleanupAll();
      this._running = false;
    }

    const totalDurationMs = Math.round((nowMs() - runStartMs) * 100) / 100;
    const summary = {
      total: results.length,
      passed: results.filter((r) => r.status === TEST_STATUS.REAL_HOST_PASS || r.status === TEST_STATUS.MOCK_PASS).length,
      failed: results.filter((r) => r.status === TEST_STATUS.REAL_HOST_FAIL).length,
      skipped: results.filter((r) => r.status === TEST_STATUS.NOT_RUN || r.status === TEST_STATUS.UI_MANUAL_REQUIRED || r.status === TEST_STATUS.BLOCKED).length,
      byStatus: {
        REAL_HOST_PASS: results.filter((r) => r.status === TEST_STATUS.REAL_HOST_PASS).length,
        REAL_HOST_FAIL: results.filter((r) => r.status === TEST_STATUS.REAL_HOST_FAIL).length,
        MOCK_PASS: results.filter((r) => r.status === TEST_STATUS.MOCK_PASS).length,
        UI_MANUAL_REQUIRED: results.filter((r) => r.status === TEST_STATUS.UI_MANUAL_REQUIRED).length,
        BLOCKED: results.filter((r) => r.status === TEST_STATUS.BLOCKED).length,
        NOT_RUN: results.filter((r) => r.status === TEST_STATUS.NOT_RUN).length,
      },
      durationMs: totalDurationMs,
    };

    this._lastReport = {
      runId,
      startedAt,
      finishedAt: new Date().toISOString(),
      buildIdentity: this._buildIdentity,
      environment: {
        pluginVersion: this._pluginVersion,
        photoshopVersion: psVersion,
        isRealUXPHost: isRealUxp,
      },
      suitesExecuted: selectedNames,
      summary,
      results,
    };

    return this._lastReport;
  }
}

module.exports = {
  RuntimeTestRunner,
  TEST_STATUS,
};
