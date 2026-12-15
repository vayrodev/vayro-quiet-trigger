// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Development-Only Real-Host Testing UI Panel
 *
 * Strictly excluded from production .ccx packages by scripts/build/build-ccx.js.
 * Renders a small [DEV QA] toggle button in the header and a full one-click
 * test runner drawer (Run All, Target, Commands, Undo, Performance, Stop, Export).
 */
'use strict';

const { RuntimeTestRunner } = require('./runtimeTestRunner.js');
const { getTargetIntegrityTests } = require('./targetIntegrityTests.js');
const { getCommandRuntimeTests } = require('./commandRuntimeTests.js');
const { getHistoryIntegrityTests } = require('./historyIntegrityTests.js');
const { getPerformanceProfilerTests } = require('./performanceProfiler.js');
const { exportReportFiles } = require('./testReportExporter.js');

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createDefaultRuntimeRunner({ registry, onProgress }) {
  const runner = new RuntimeTestRunner({
    registry,
    pluginVersion: '3.0.0',
    buildIdentity: 'v3.0.0-rc.5-devtest',
    onProgress,
  });
  runner.registerSuite('target', getTargetIntegrityTests());
  runner.registerSuite('commands', getCommandRuntimeTests());
  runner.registerSuite('undo', getHistoryIntegrityTests());
  runner.registerSuite('performance', getPerformanceProfilerTests());
  return runner;
}

function mountDevTestUI({ root, registry }) {
  if (!root || !registry) return null;
  const brandRight = root.querySelector('.brand-right');
  if (!brandRight) return null;

  // Inject [DEV QA] toggle pill next to Settings button (only present in dev/DEVTEST builds)
  const triggerBtn = document.createElement('div');
  triggerBtn.id = 'zauDevQaBtn';
  triggerBtn.className = 'nav-pill';
  triggerBtn.setAttribute('role', 'button');
  triggerBtn.setAttribute('tabindex', '0');
  triggerBtn.setAttribute('title', 'Open Development Real-Host Test Runner');
  triggerBtn.style.marginRight = '6px';
  triggerBtn.textContent = 'DEV QA';
  brandRight.insertBefore(triggerBtn, brandRight.firstChild);

  const drawer = document.createElement('div');
  drawer.id = 'zauDevQaPanel';
  drawer.className = 'settings-panel hidden';
  drawer.setAttribute('aria-label', 'Development Real-Host Test Runner');
  root.appendChild(drawer);

  let visible = false;
  let statusMsg = 'Ready — uses disposable unsaved documents only.';
  let liveResults = [];
  let runner = null;

  runner = createDefaultRuntimeRunner({
    registry,
    onProgress: (entry) => {
      liveResults.push(entry);
      render();
    },
  });

  function render() {
    if (!visible) return;
    const report = runner.getLastReport();
    const isRunning = runner.isRunning();
    const sum = report ? report.summary : {
      total: liveResults.length,
      passed: liveResults.filter((r) => r.status === 'REAL_HOST_PASS' || r.status === 'MOCK_PASS').length,
      failed: liveResults.filter((r) => r.status === 'REAL_HOST_FAIL').length,
      skipped: liveResults.filter((r) => r.status === 'NOT_RUN' || r.status === 'UI_MANUAL_REQUIRED' || r.status === 'BLOCKED').length,
      durationMs: 0,
    };
    const env = report ? report.environment : { pluginVersion: '3.0.0', photoshopVersion: '—' };
    const rows = report ? report.results : liveResults;

    drawer.innerHTML = `
      <div class="settings-header">
        <div class="icon-btn" id="zauDevQaBack" role="button" tabindex="0">←</div>
        <span class="settings-title">REAL-HOST QA RUNNER (DEV ONLY)</span>
      </div>
      <div class="settings-body">
        <section class="settings-section">
          <div class="settings-section-title">Run Suites (Disposable Docs Only)</div>
          <div class="studio-pill-row">
            <div id="qtRunAll" class="btn-primary-solid" role="button" tabindex="0">Run All Runtime Tests</div>
            <div id="qtStopTests" class="btn-danger-outline" role="button" tabindex="0">Stop Tests</div>
          </div>
          <div class="studio-pill-row" style="margin-top:4px;">
            <div id="qtRunTarget" class="btn-secondary" role="button" tabindex="0">Target &amp; Flagship</div>
            <div id="qtRunCmds" class="btn-secondary" role="button" tabindex="0">Commands</div>
            <div id="qtRunUndo" class="btn-secondary" role="button" tabindex="0">Undo</div>
            <div id="qtRunPerf" class="btn-secondary" role="button" tabindex="0">Performance</div>
            <div id="qtExportReport" class="btn-secondary" role="button" tabindex="0">Export Report</div>
          </div>
          <div class="studio-status-msg">${escapeHtml(isRunning ? 'Running tests inside Photoshop...' : statusMsg)}</div>
        </section>

        <section class="settings-section">
          <div class="settings-section-title">Summary</div>
          <div class="profile-preview-box" dir="ltr">
            <div class="profile-preview-line"><strong>Total:</strong> ${sum.total} · <strong>Passed:</strong> ${sum.passed} · <strong>Failed:</strong> ${sum.failed} · <strong>Skipped/Manual:</strong> ${sum.skipped} · <strong>Duration:</strong> ${sum.durationMs} ms</div>
            <div class="profile-preview-line"><strong>Photoshop:</strong> ${escapeHtml(env.photoshopVersion)} · <strong>Plugin:</strong> ${escapeHtml(env.pluginVersion)}</div>
          </div>
        </section>

        <section class="settings-section">
          <div class="settings-section-title">Results (${rows.length})</div>
          <div class="fav-manage-list">
            ${
              rows.length === 0
                ? `<div class="settings-empty">Click "Run All Runtime Tests" to execute automated tests inside Photoshop.</div>`
                : rows
                    .map(
                      (r) => `
                  <div class="profile-preview-box" dir="ltr" style="margin-bottom:4px;">
                    <div class="profile-preview-line"><strong>[${escapeHtml(r.status)}]</strong> ${escapeHtml(r.name)} (${r.durationMs} ms)</div>
                    ${r.expected ? `<div class="profile-preview-line" style="opacity:0.8;">Expected: ${escapeHtml(String(r.expected))}</div>` : ''}
                    ${r.actual ? `<div class="profile-preview-line">Actual: ${escapeHtml(String(r.actual))}</div>` : ''}
                    ${r.error ? `<div class="profile-preview-warn">Error: ${escapeHtml(r.error)}</div>` : ''}
                  </div>`
                    )
                    .join('')
            }
          </div>
        </section>
      </div>
    `;

    const backBtn = drawer.querySelector('#zauDevQaBack');
    if (backBtn) backBtn.addEventListener('click', () => { visible = false; drawer.classList.add('hidden'); });

    const run = async (suites) => {
      if (runner.isRunning()) return;
      liveResults = [];
      statusMsg = 'Running...';
      render();
      try {
        const rep = await runner.runSuites(suites);
        statusMsg = `Completed ${rep.runId}: ${rep.summary.passed}/${rep.summary.total} passed (${rep.summary.failed} failed) in ${rep.summary.durationMs} ms.`;
      } catch (err) {
        statusMsg = `Runner error: ${err && err.message ? err.message : err}`;
      }
      render();
    };

    const bind = (id, fn) => {
      const el = drawer.querySelector(id);
      if (el) el.addEventListener('click', fn);
    };
    bind('#qtRunAll', () => run(null));
    bind('#qtRunTarget', () => run(['target']));
    bind('#qtRunCmds', () => run(['commands']));
    bind('#qtRunUndo', () => run(['undo']));
    bind('#qtRunPerf', () => run(['performance']));
    bind('#qtStopTests', () => { runner.stop(); statusMsg = 'Stop requested...'; render(); });
    bind('#qtExportReport', async () => {
      const rep = runner.getLastReport();
      if (!rep) {
        statusMsg = 'Run at least one suite before exporting a report.';
        render();
        return;
      }
      const res = await exportReportFiles(rep);
      statusMsg = res.ok ? `Exported ${rep.runId} (JSON + Markdown).` : (res.cancelled ? 'Export cancelled.' : res.error);
      render();
    });
  }

  triggerBtn.addEventListener('click', () => {
    visible = !visible;
    if (visible) {
      drawer.classList.remove('hidden');
      render();
    } else {
      drawer.classList.add('hidden');
    }
  });

  // Phase 3: Development-only autorun (strictly inside src/dev-tests/, excluded from Production CCX).
  // Executes ONLY when explicit dev-qa-autorun.json exists in plugin folder with a fresh runOnceToken.
  async function maybeAutoRunDevQa() {
    try {
      const uxp = typeof require === 'function' ? require('uxp') : null;
      const fsApi = uxp && uxp.storage && uxp.storage.localFileSystem;
      if (!fsApi || typeof fsApi.getPluginFolder !== 'function') return;
      const pluginFolder = await fsApi.getPluginFolder();
      let cfgEntry = null;
      try { cfgEntry = await pluginFolder.getEntry('dev-qa-autorun.json'); } catch (_) { return; }
      if (!cfgEntry) return;
      const cfg = JSON.parse(await cfgEntry.read());
      if (!cfg || cfg.enabled !== true || typeof cfg.runOnceToken !== 'string' || !cfg.runOnceToken.trim()) return;

      const dataFolder = await fsApi.getDataFolder();
      let prevToken = '';
      try {
        const prevEntry = await dataFolder.getEntry('devqa-last-token.txt');
        prevToken = String(await prevEntry.read()).trim();
      } catch (_) {}
      if (prevToken === cfg.runOnceToken.trim()) return; // Prevent repeated run on reload

      const tokFile = await dataFolder.createFile('devqa-last-token.txt', { overwrite: true });
      await tokFile.write(cfg.runOnceToken.trim());

      visible = true;
      drawer.classList.remove('hidden');
      statusMsg = 'Autorun DEV QA executing inside Photoshop...';
      render();

      const timeoutMs = typeof cfg.timeoutMs === 'number' && cfg.timeoutMs > 5000 ? cfg.timeoutMs : 120000;
      const rep = await Promise.race([
        runner.runSuites(null),
        new Promise((_, rej) => setTimeout(() => { runner.stop(); rej(new Error('DEV QA autorun timeout')); }, timeoutMs)),
      ]);

      try {
        const outFile = await dataFolder.createFile(`${rep.runId}.json`, { overwrite: true });
        await outFile.write(JSON.stringify(rep, null, 2));
      } catch (_) {}

      if (typeof cfg.reportUrl === 'string' && /^http:\/\/127\.0\.0\.1:\d+\//.test(cfg.reportUrl) && typeof fetch === 'function') {
        try {
          await fetch(cfg.reportUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-devqa-token': String(cfg.authToken || ''),
            },
            body: JSON.stringify(rep),
          });
        } catch (_) {}
      }
      statusMsg = `Autorun complete (${rep.runId}): ${rep.summary.passed}/${rep.summary.total} passed.`;
      render();
    } catch (err) {
      statusMsg = `Autorun error: ${err && err.message ? err.message : err}`;
      render();
    }
  }

  setTimeout(() => { maybeAutoRunDevQa(); }, 900);

  return { runner, render };
}

module.exports = {
  mountDevTestUI,
  createDefaultRuntimeRunner,
};
