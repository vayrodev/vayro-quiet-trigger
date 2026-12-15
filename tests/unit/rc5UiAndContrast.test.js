// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..', '..');

test('RC5 UI: Compact 620 DIP geometry, restrained surface, wrapped pinned target row, WCAG BestInkHex & multi-cue states', () => {
  const resSrc = fs.readFileSync(path.join(rootDir, 'companion', 'tray', 'ResidentPalette.cs'), 'utf8');
  assert.match(resSrc, /Width = 620;/);
  assert.match(resSrc, /CornerRadius = new CornerRadius\(14\)/);
  assert.match(resSrc, /BestInkHex\(/);
  assert.match(resSrc, /RelativeLuminance\(/);
  assert.match(resSrc, /ValidatePinnedTargetAgainstContext\(\)/);
  assert.match(resSrc, /AutomationProperties\.SetName/);
  assert.match(resSrc, /VirtualizationMode\.Recycling/);
  assert.match(resSrc, /_remoteDebounceTimer\.IsEnabled \|\| _resolvedQueryGeneration != _queryGeneration/);
  assert.match(resSrc, /FlowDirection='LeftToRight'/);

  const css = fs.readFileSync(path.join(rootDir, 'photoshop-plugin', 'styles.css'), 'utf8');
  assert.match(css, /RESTRAINED RC5 COMPACT SEARCH BAR/);
  assert.match(css, /flex-wrap: wrap;/);
  assert.match(css, /box-shadow: none;/);
});
