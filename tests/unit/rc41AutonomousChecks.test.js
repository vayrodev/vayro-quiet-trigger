// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..', '..');

test('Phase 3: Self-running DEV QA autorun exists in devTestPanelUI.js with once-only guard, loopback-only reportUrl, and does not require static authToken', () => {
  const src = fs.readFileSync(path.join(rootDir, 'photoshop-plugin', 'src', 'dev-tests', 'devTestPanelUI.js'), 'utf8');
  assert.match(src, /async function maybeAutoRunDevQa\(\)/);
  assert.match(src, /dev-qa-autorun\.json/);
  assert.match(src, /devqa-last-token\.txt/);
  assert.match(src, /if \(prevToken === cfg\.runOnceToken\.trim\(\)\) return;/);
  assert.match(src, /\^http:\\\/\\\/127\\\.0\\\.0\\\.1:\\d\+\\\//);
  // Clearing static authToken does not disable autorun (guard checks enabled + runOnceToken only)
  assert.match(src, /if \(!cfg \|\| cfg\.enabled !== true \|\| typeof cfg\.runOnceToken !== 'string' \|\| !cfg\.runOnceToken\.trim\(\)\) return;/);
});

test('Phase 4: Helper, Resident, and Bridge support isolated --dev-profile / --port / --ipc-prefix / --no-hotkey without altering production defaults', () => {
  const helperSrc = fs.readFileSync(path.join(rootDir, 'companion', 'tray', 'QuietTriggerHelper.cs'), 'utf8');
  assert.match(helperSrc, /GetArgValue\(args, "--dev-profile"\)/);
  assert.match(helperSrc, /GetArgValue\(args, "--ipc-prefix"\)/);
  assert.match(helperSrc, /GetArgValue\(args, "--port"\)/);
  assert.match(helperSrc, /HelperConfig\.DisableHotkey = true;/);
  assert.match(helperSrc, /--no-migration --no-pairing/);

  const resSrc = fs.readFileSync(path.join(rootDir, 'companion', 'tray', 'ResidentPalette.cs'), 'utf8');
  assert.match(resSrc, /args\[i\] == "--dev-profile"/);
  assert.match(resSrc, /args\[i\] == "--ipc-prefix"/);

  const bridgeSrc = fs.readFileSync(path.join(rootDir, 'companion', 'bridge', 'bridge-server.js'), 'utf8');
  assert.match(bridgeSrc, /'--data-dir'/);
  assert.match(bridgeSrc, /'--no-migration'/);
  assert.match(bridgeSrc, /'--no-pairing'/);
});
