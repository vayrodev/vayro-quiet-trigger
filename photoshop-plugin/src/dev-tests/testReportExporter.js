// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Development-Only Test Report Exporter (JSON + Markdown)
 */
'use strict';

const { getUXP } = require('../core/psEnv.js');

function formatReportAsMarkdown(report) {
  if (!report) return '# Empty Report\n';
  const s = report.summary;
  const env = report.environment || {};
  const lines = [
    `# Quiet Trigger Real-Host Test Report`,
    ``,
    `- **Run ID**: \`${report.runId}\``,
    `- **Build Identity**: \`${report.buildIdentity}\``,
    `- **Plugin Version**: \`${env.pluginVersion || 'unknown'}\``,
    `- **Photoshop Version**: \`${env.photoshopVersion || 'unknown'}\``,
    `- **Real UXP Host**: \`${Boolean(env.isRealUXPHost)}\``,
    `- **Started**: \`${report.startedAt}\``,
    `- **Duration**: \`${s.durationMs} ms\``,
    ``,
    `## Summary`,
    ``,
    `- Total: **${s.total}** | Passed: **${s.passed}** | Failed: **${s.failed}** | Skipped/Manual/Blocked: **${s.skipped}**`,
    `- Status Breakdown: \`REAL_HOST_PASS=${s.byStatus.REAL_HOST_PASS}\`, \`REAL_HOST_FAIL=${s.byStatus.REAL_HOST_FAIL}\`, \`MOCK_PASS=${s.byStatus.MOCK_PASS}\`, \`UI_MANUAL_REQUIRED=${s.byStatus.UI_MANUAL_REQUIRED}\`, \`BLOCKED=${s.byStatus.BLOCKED}\`, \`NOT_RUN=${s.byStatus.NOT_RUN}\``,
    ``,
    `## Individual Test Results`,
    ``,
    `| ID | Suite | Status | Duration | Expected | Actual / Error |`,
    `|---|---|---|---|---|---|`,
  ];

  for (const r of report.results || []) {
    const detail = r.error ? `ERROR: ${r.error}` : (r.actual || '');
    lines.push(
      `| \`${r.id}\` | ${r.suite} | \`${r.status}\` | ${r.durationMs} ms | ${String(r.expected || '').replace(/\|/g, '/')} | ${String(detail).replace(/\|/g, '/')} |`
    );
  }
  lines.push('');
  return lines.join('\n');
}

async function exportReportFiles(report) {
  const uxp = getUXP();
  const jsonText = JSON.stringify(report, null, 2);
  const mdText = formatReportAsMarkdown(report);

  if (!uxp || !uxp.storage || !uxp.storage.localFileSystem || typeof uxp.storage.localFileSystem.getFileForSaving !== 'function') {
    return { ok: false, error: 'UXP file picker unavailable.', jsonText, mdText };
  }

  const jsonFile = await uxp.storage.localFileSystem.getFileForSaving(`${report.runId}.json`, { types: ['json'] });
  if (!jsonFile) return { ok: false, cancelled: true };
  await jsonFile.write(jsonText);

  const mdFile = await uxp.storage.localFileSystem.getFileForSaving(`${report.runId}.md`, { types: ['md'] });
  if (mdFile) {
    await mdFile.write(mdText);
  }
  return { ok: true, exportedJson: true, exportedMarkdown: Boolean(mdFile) };
}

module.exports = {
  formatReportAsMarkdown,
  exportReportFiles,
};
