// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..', '..');
const pluginRoot = path.join(repoRoot, 'photoshop-plugin');

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.ok(buf.length > 24, `PNG file too small: ${filePath}`);
  assert.deepEqual(buf.subarray(0, 8), pngSig, `Invalid PNG header: ${filePath}`);
  assert.equal(buf.toString('ascii', 12, 16), 'IHDR', `Missing IHDR chunk: ${filePath}`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('PACK-001: Unpacked photoshop-plugin/manifest.json resolves all entrypoints and @1x/@2x icon assets directly without CCX build', () => {
  const manifestPath = path.join(pluginRoot, 'manifest.json');
  assert.equal(fs.existsSync(manifestPath), true, 'manifest.json must exist in photoshop-plugin/');

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.id, 'com.zau.photoshop.console');
  assert.equal(manifest.manifestVersion, 5);
  assert.equal(manifest.host.app, 'PS');
  assert.equal(manifest.host.minVersion, '24.0.0');
  assert.equal(manifest.host.data.apiVersion, 2);

  const panel = manifest.entrypoints.find((ep) => ep.id === 'zauConsolePanel');
  assert.ok(panel, 'Preserved panel id zauConsolePanel must exist');

  // Validate main HTML & its local stylesheet/script assets
  const mainHtmlPath = path.join(pluginRoot, manifest.main);
  assert.equal(fs.existsSync(mainHtmlPath), true, `Main entrypoint missing: ${mainHtmlPath}`);
  assert.equal(fs.existsSync(path.join(pluginRoot, 'styles.css')), true);
  assert.equal(fs.existsSync(path.join(pluginRoot, 'index.js')), true);

  // Collect all manifest icon declarations (top-level + panel-level)
  const iconSpecs = [...(manifest.icons || []), ...(panel.icons || [])];
  assert.ok(iconSpecs.length >= 3, 'Expected pluginList and chrome dark/light icon definitions');

  for (const spec of iconSpecs) {
    assert.equal(typeof spec.path, 'string');
    assert.equal(spec.path.includes('..'), false, `Icon path must not escape plugin root: ${spec.path}`);

    const baseIconPath = path.join(pluginRoot, spec.path);
    assert.equal(
      fs.existsSync(baseIconPath),
      true,
      `Unpacked UXP icon missing at ${baseIconPath} (referenced as "${spec.path}")`
    );
    const baseDims = readPngDimensions(baseIconPath);
    assert.equal(baseDims.width, spec.width);
    assert.equal(baseDims.height, spec.height);

    const ext = path.extname(spec.path);
    const stem = spec.path.slice(0, -ext.length);
    for (const scale of spec.scale || [1]) {
      const scaledRel = `${stem}@${scale}x${ext}`;
      const scaledPath = path.join(pluginRoot, scaledRel);
      assert.equal(
        fs.existsSync(scaledPath),
        true,
        `Scaled UXP icon variant missing at ${scaledPath}`
      );
      const dims = readPngDimensions(scaledPath);
      assert.equal(dims.width, spec.width * scale);
      assert.equal(dims.height, spec.height * scale);
    }
  }

  // Avoid duplicate orphaned generated icon directories at repo root
  assert.equal(
    fs.existsSync(path.join(repoRoot, 'assets', 'icons')),
    false,
    'Repo-root assets/icons/ should be consolidated into photoshop-plugin/assets/icons/ to prevent duplicate asset drift'
  );
});
