'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  THEME_SCHEMA_VERSION,
  THEME_PRESETS,
  PRESET_ORDER,
  normalizeHexColor,
  isValidHexColor,
  createThemeFromPreset,
  sanitizeTheme,
  sanitizeCustomThemes,
  validateCustomThemeList,
  buildCssGradient,
  computeCssVariables,
  getAllPresets,
} = require('../../photoshop-plugin/src/theme/themeSystem.js');

test('Theme system provides all 6 Aurora Design System presets with exact hex palettes', () => {
  const presets = getAllPresets();
  assert.equal(presets.length, 6);
  assert.deepEqual(PRESET_ORDER, ['aurora', 'ember', 'crimson', 'arctic', 'emerald', 'monochrome']);

  // Verify Aurora exact signature colors
  assert.equal(THEME_PRESETS.aurora.accentPrimary, '#4EA5FF');
  assert.equal(THEME_PRESETS.aurora.accentSecondary, '#8B5CF6');
  assert.equal(THEME_PRESETS.aurora.accentTertiary, '#EC69B9');
  assert.equal(THEME_PRESETS.aurora.background, '#111522');

  // Verify Ember exact signature colors
  assert.equal(THEME_PRESETS.ember.accentPrimary, '#FF454F');
  assert.equal(THEME_PRESETS.ember.accentSecondary, '#FF813D');
  assert.equal(THEME_PRESETS.ember.accentTertiary, '#FFC05A');

  // Verify Crimson, Arctic, Emerald, Monochrome exact primaries
  assert.equal(THEME_PRESETS.crimson.accentPrimary, '#E83E5B');
  assert.equal(THEME_PRESETS.arctic.accentPrimary, '#18D4E8');
  assert.equal(THEME_PRESETS.emerald.accentPrimary, '#00B88A');
  assert.equal(THEME_PRESETS.monochrome.accentPrimary, '#E8EAF0');

  for (const p of presets) {
    const theme = createThemeFromPreset(p.id);
    assert.equal(theme.version, THEME_SCHEMA_VERSION);
    assert.equal(theme.preset, p.id);
    assert.ok(isValidHexColor(theme.accentPrimary));
    assert.ok(isValidHexColor(theme.accentSecondary));
    assert.ok(isValidHexColor(theme.accentTertiary));
    assert.ok(isValidHexColor(theme.background));
    assert.ok(isValidHexColor(theme.surface));
    assert.ok(isValidHexColor(theme.selected));
    assert.ok(isValidHexColor(theme.border));
    assert.ok(isValidHexColor(theme.glowColor));
  }
});

test('HEX color validator normalizes #RGB/#RRGGBB and rejects invalid values', () => {
  assert.equal(normalizeHexColor('#4ea5ff'), '#4EA5FF');
  assert.equal(normalizeHexColor('ff454f'), '#FF454F');
  assert.equal(normalizeHexColor('#f0a'), '#FF00AA');
  assert.equal(normalizeHexColor('09c'), '#0099CC');
  assert.equal(normalizeHexColor('#GGGGGG'), null);
  assert.equal(normalizeHexColor('rgb(1,2,3)'), null);
  assert.equal(normalizeHexColor(''), null);
  assert.equal(isValidHexColor('#8B5CF6'), true);
  assert.equal(isValidHexColor('not-a-hex'), false);
});

test('sanitizeTheme clamps opacity, validates enums/radii, and rejects invalid hex gracefully', () => {
  const dirty = {
    preset: 'custom',
    customName: '  My Red Ember  ',
    gradientMode: 'invalid-mode',
    gradientDirection: 'sideways',
    accentPrimary: '#ff3d3d',
    accentSecondary: 'bad-hex',
    accentTertiary: '#fb4',
    windowOpacity: 0.2, // below 0.72 minimum
    cornerRadius: 99, // invalid radius
    glowIntensity: 'nuclear',
    surfaceStyle: 'glassy',
    density: 'huge',
    appearance: 'sepia',
    bridgeToken: 'SECRET_MUST_NOT_PASS',
  };

  const clean = sanitizeTheme(dirty);
  assert.equal(clean.preset, 'custom');
  assert.equal(clean.customName, 'My Red Ember');
  assert.equal(clean.accentPrimary, '#FF3D3D');
  assert.equal(clean.accentSecondary, THEME_PRESETS.aurora.accentSecondary);
  assert.equal(clean.accentTertiary, '#FFBB44');
  assert.equal(clean.windowOpacity, 0.72);
  assert.equal(clean.cornerRadius, 20);
  assert.equal(clean.glowIntensity, 'medium');
  assert.equal(clean.surfaceStyle, 'frosted');
  assert.equal(clean.density, 'comfortable');
  assert.equal(clean.appearance, 'dark');
  // Security: arbitrary/credential keys must never be carried into theme object
  assert.equal('bridgeToken' in clean, false);
});

test('Custom theme combinations (blue/pink, red/orange, purple/pink, cyan/blue, solid) build valid gradients and CSS vars', () => {
  const customCases = [
    { name: 'Blue Pink', gradientMode: 'two', gradientDirection: 'horizontal', accentPrimary: '#4EA5FF', accentSecondary: '#EC69B9' },
    { name: 'Red Orange', gradientMode: 'three', gradientDirection: 'diagonal', accentPrimary: '#FF3D3D', accentSecondary: '#FF8A32', accentTertiary: '#FFB84D' },
    { name: 'Purple Pink', gradientMode: 'two', gradientDirection: 'vertical', accentPrimary: '#8B5CF6', accentSecondary: '#F472B6' },
    { name: 'Cyan Blue', gradientMode: 'two', gradientDirection: 'diagonal', accentPrimary: '#18D4E8', accentSecondary: '#2563EB' },
    { name: 'Solid Coral', gradientMode: 'solid', accentPrimary: '#FF5E7A' },
  ];

  for (const c of customCases) {
    const t = sanitizeTheme({ preset: 'custom', customName: c.name, ...c });
    const grad = buildCssGradient(t);
    const vars = computeCssVariables(t);

    if (c.gradientMode === 'solid') {
      assert.equal(grad, '#FF5E7A');
    } else {
      assert.ok(grad.startsWith('linear-gradient('));
      assert.ok(grad.includes(t.accentPrimary));
      assert.ok(grad.includes(t.accentSecondary));
    }

    assert.equal(vars['--zau-accent'], t.accentPrimary);
    assert.equal(vars['--zau-accent-gradient'], grad);
    assert.ok(vars['--zau-bg'].startsWith('#'));
  }
});

test('BUG-001: sanitizeCustomThemes unwraps nested theme objects, supports flat legacy entries, preserves optional typography/text overrides, and strips credentials', () => {
  const rawList = [
    {
      id: 'custom_studio_fire',
      name: 'Studio Fire',
      savedAt: '2026-11-26T08:00:00.000Z',
      bridgeToken: 'SECRET_OUTER_TOKEN',
      theme: {
        preset: 'custom',
        customName: 'Studio Fire',
        accentPrimary: '#FF3D3D',
        accentSecondary: '#FF8A32',
        accentTertiary: '#FFB84D',
        background: '#140E12',
        surface: '#1F151B',
        selected: '#2E1E28',
        border: '#422938',
        glowColor: '#FF454F',
        textColor: '#FFF5F5',
        textMuted: '#E2B8C0',
        textDim: '#A87982',
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontScale: 1.1,
        windowOpacity: 0.9,
        cornerRadius: 24,
        density: 'spacious',
        appearance: 'dark',
        bridgeToken: 'SECRET_INNER_TOKEN',
      },
    },
    {
      id: 'legacy_flat',
      name: 'Legacy Flat Cyan',
      preset: 'custom',
      accentPrimary: '#18D4E8',
      cornerRadius: 16,
      density: 'compact',
    },
    ['malformed-array-must-be-ignored'],
    null,
  ];

  const cleaned = sanitizeCustomThemes(rawList);
  assert.equal(cleaned.length, 2);

  assert.equal(cleaned[0].id, 'custom_studio_fire');
  assert.equal(cleaned[0].name, 'Studio Fire');
  assert.equal(cleaned[0].savedAt, '2026-11-26T08:00:00.000Z');
  assert.equal('bridgeToken' in cleaned[0], false);
  assert.equal('bridgeToken' in cleaned[0].theme, false);
  assert.equal(cleaned[0].theme.accentPrimary, '#FF3D3D');
  assert.equal(cleaned[0].theme.accentSecondary, '#FF8A32');
  assert.equal(cleaned[0].theme.accentTertiary, '#FFB84D');
  assert.equal(cleaned[0].theme.background, '#140E12');
  assert.equal(cleaned[0].theme.textColor, '#FFF5F5');
  assert.equal(cleaned[0].theme.textMuted, '#E2B8C0');
  assert.equal(cleaned[0].theme.textDim, '#A87982');
  assert.equal(cleaned[0].theme.fontFamily, 'Inter, Segoe UI, sans-serif');
  assert.equal(cleaned[0].theme.fontScale, 1.1);
  assert.equal(cleaned[0].theme.windowOpacity, 0.9);
  assert.equal(cleaned[0].theme.cornerRadius, 24);
  assert.equal(cleaned[0].theme.density, 'spacious');

  const vars = computeCssVariables(cleaned[0].theme);
  assert.equal(vars['--zau-text'], '#FFF5F5');
  assert.equal(vars['--zau-text-muted'], '#E2B8C0');
  assert.equal(vars['--zau-text-dim'], '#A87982');
  assert.equal(vars['--zau-font-family'], 'Inter, Segoe UI, sans-serif');
  assert.equal(vars['--zau-font-scale'], '1.1');

  assert.equal(cleaned[1].id, 'legacy_flat');
  assert.equal(cleaned[1].theme.accentPrimary, '#18D4E8');
  assert.equal(cleaned[1].theme.cornerRadius, 16);
  assert.equal(cleaned[1].theme.density, 'compact');
});

test('DATA-001: sanitizeCustomThemes prevents ID collisions (Repro A/B, missing IDs, duplicate explicit IDs, truncation collisions, >12 themes) with stable IDs', () => {
  // Reproduction A: missing ID BEFORE valid custom_1
  const reproA = sanitizeCustomThemes([
    { name: 'Legacy without ID', accentPrimary: '#FF0000' },
    { id: 'custom_1', name: 'Existing valid theme', accentPrimary: '#00FF00' },
  ]);
  assert.equal(reproA.length, 2, 'Repro A must preserve both themes');
  assert.equal(reproA[1].id, 'custom_1', 'Existing valid ID custom_1 must be preserved');
  assert.equal(reproA[1].theme.accentPrimary, '#00FF00');
  assert.notEqual(reproA[0].id, 'custom_1', 'Generated ID must not collide with reserved custom_1');
  assert.equal(reproA[0].theme.accentPrimary, '#FF0000');

  // Repeated serialization cycle must keep IDs 100% stable
  const reproA2 = sanitizeCustomThemes(JSON.parse(JSON.stringify(reproA)));
  assert.deepEqual(reproA2, reproA);

  // Reproduction B: valid custom_2 BEFORE missing ID
  const reproB = sanitizeCustomThemes([
    { id: 'custom_2', name: 'Existing valid theme', accentPrimary: '#00FF00' },
    { name: 'Legacy without ID', accentPrimary: '#FF0000' },
  ]);
  assert.equal(reproB.length, 2, 'Repro B must preserve both themes');
  assert.equal(reproB[0].id, 'custom_2');
  assert.equal(reproB[0].theme.accentPrimary, '#00FF00');
  assert.notEqual(reproB[1].id, 'custom_2');
  assert.equal(reproB[1].theme.accentPrimary, '#FF0000');

  // Multiple missing IDs alongside reserved IDs
  const multiMissing = sanitizeCustomThemes([
    { name: 'No ID 1', accentPrimary: '#111111' },
    { id: 'custom_1', name: 'Reserved 1', accentPrimary: '#222222' },
    { name: 'No ID 2', accentPrimary: '#333333' },
    { id: 'custom_3', name: 'Reserved 3', accentPrimary: '#444444' },
  ]);
  assert.equal(multiMissing.length, 4);
  assert.equal(new Set(multiMissing.map((t) => t.id)).size, 4);
  assert.equal(multiMissing[1].id, 'custom_1');
  assert.equal(multiMissing[3].id, 'custom_3');

  // Duplicate explicit ID with DIFFERENT data must NOT lose either user theme
  const dupDiff = sanitizeCustomThemes([
    { id: 'dup_id', name: 'Red Version', accentPrimary: '#FF0000', savedAt: '2026-11-26T01:00:00Z' },
    { id: 'dup_id', name: 'Blue Version', accentPrimary: '#0000FF', savedAt: '2026-11-26T02:00:00Z' },
  ]);
  assert.equal(dupDiff.length, 2, 'Distinct themes sharing duplicate ID must both survive');
  assert.equal(dupDiff[0].id, 'dup_id');
  assert.equal(dupDiff[0].theme.accentPrimary, '#FF0000');
  assert.notEqual(dupDiff[1].id, 'dup_id');
  assert.equal(dupDiff[1].theme.accentPrimary, '#0000FF');
  assert.equal(dupDiff[1].savedAt, '2026-11-26T02:00:00Z');

  // Duplicate explicit ID with IDENTICAL data deduplicates cleanly without data loss
  const dupSame = sanitizeCustomThemes([
    { id: 'same_id', name: 'Identical', accentPrimary: '#AA1122', savedAt: '2026-11-26T01:00:00Z' },
    { id: 'same_id', name: 'Identical', accentPrimary: '#AA1122', savedAt: '2026-11-26T01:00:00Z' },
  ]);
  assert.equal(dupSame.length, 1);
  assert.equal(dupSame[0].id, 'same_id');

  // IDs colliding after 64-char truncation must both survive with distinct <=64 char IDs
  const longPrefix = 'custom_' + 'a'.repeat(60);
  const truncCollision = sanitizeCustomThemes([
    { id: longPrefix + '_first', name: 'Long First', accentPrimary: '#123456' },
    { id: longPrefix + '_second', name: 'Long Second', accentPrimary: '#654321' },
  ]);
  assert.equal(truncCollision.length, 2, 'Truncation-colliding themes must both survive');
  assert.notEqual(truncCollision[0].id, truncCollision[1].id);
  assert.ok(truncCollision[0].id.length <= 64);
  assert.ok(truncCollision[1].id.length <= 64);
  assert.equal(truncCollision[0].theme.accentPrimary, '#123456');
  assert.equal(truncCollision[1].theme.accentPrimary, '#654321');

  // Importing >12 valid custom themes must NOT silently drop themes 13..15 and surfaces soft-limit feedback
  const fifteen = Array.from({ length: 15 }, (_, idx) => ({
    id: `import_${idx + 1}`,
    name: `تم فارسی ${idx + 1}`,
    accentPrimary: `#${String(10 + idx).padStart(2, '0')}55AA`,
    fontScale: 1.05,
  }));
  const sanitized15 = sanitizeCustomThemes(fifteen);
  assert.equal(sanitized15.length, 15, 'Must not silently truncate >12 valid imported themes');
  assert.equal(sanitized15[14].name, 'تم فارسی 15');

  const validated = validateCustomThemeList(fifteen);
  assert.equal(validated.count, 15);
  assert.equal(validated.exceedsSoftLimit, true);
  assert.equal(validated.themes.length, 15);
  assert.ok(validated.warning && validated.warning.length > 0);
});

test('DATA-004: validateCustomThemeList handles 199/200/201 themes with accurate overflow/duplicate/malformed counts and never lies about preservation', () => {
  const makeList = (n) =>
    Array.from({ length: n }, (_, i) => ({
      id: `id_${i + 1}`,
      name: `Theme ${i + 1}`,
      accentPrimary: '#FF0000',
    }));

  const res199 = validateCustomThemeList(makeList(199));
  assert.equal(res199.ok, true);
  assert.equal(res199.overflowed, false);
  assert.equal(res199.overflowCount, 0);
  assert.equal(res199.acceptedCount, 199);
  assert.equal(res199.themes.length, 199);

  const res200 = validateCustomThemeList(makeList(200));
  assert.equal(res200.ok, true);
  assert.equal(res200.overflowed, false);
  assert.equal(res200.overflowCount, 0);
  assert.equal(res200.acceptedCount, 200);
  assert.equal(res200.themes.length, 200);

  // Exact reviewer repro: 201 unique themes + 1 exact duplicate + 2 malformed entries
  const input201 = [
    ...makeList(201),
    { id: 'id_1', name: 'Theme 1', accentPrimary: '#FF0000' }, // exact duplicate
    null,
    ['bad-array'],
  ];
  const res201 = validateCustomThemeList(input201);
  assert.equal(res201.ok, false, '201 valid themes must be rejected instead of silently truncated');
  assert.equal(res201.rejected, true);
  assert.equal(res201.overflowed, true);
  assert.equal(res201.overflowCount, 1);
  assert.equal(res201.duplicateCount, 1);
  assert.equal(res201.malformedCount, 2);
  assert.equal(res201.acceptedCount, 0);
  assert.equal(res201.rejectedCount, 201);
  assert.equal(res201.themes.length, 0);
  assert.equal(/all themes were preserved/i.test(res201.warning || ''), false, 'Warning must NEVER claim all themes were preserved on overflow');
  assert.match(res201.warning, /201|200|exceed/i);
});

test('BUG-008 & A11Y-002 (Phase 05): Auto appearance resolves light palette when host prefers light, and UI/category SVG icons use currentColor', () => {
  const autoDark = computeCssVariables({ appearance: 'auto' }, { hostPrefersLight: false });
  const autoLight = computeCssVariables({ appearance: 'auto' }, { hostPrefersLight: true });
  assert.equal(autoDark['--zau-bg'], '#111522');
  assert.equal(autoLight['--zau-bg'], '#EEF1F7');
  assert.equal(autoLight['--zau-text'], '#181E2C');

  const { ICONS } = require('../../photoshop-plugin/src/ui/icons.js');
  for (const key of ['search', 'settings', 'starOutline', 'clear', 'back', 'catBlur', 'catTools', 'catLayers', 'catDocument']) {
    assert.match(ICONS[key], /currentColor/, `Icon ${key} must use currentColor for Dark/Light contrast`);
    assert.doesNotMatch(ICONS[key], /#DCE4F4|#9CA7BD|#6F7B94/i, `Icon ${key} must not hardcode dark-only stroke hex`);
  }
});

test('PERF-002 & UX-002 (Phase 05): ConsoleUI._updateSelectionClasses updates selection in O(1) without rebuilding innerHTML', () => {
  const { ConsoleUI } = require('../../photoshop-plugin/src/ui/consoleUI.js');
  const makeRow = (idx, selected) => {
    const classes = new Set(selected ? ['result-row', 'selected'] : ['result-row']);
    const attrs = { 'data-index': String(idx), 'aria-selected': String(selected) };
    return {
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        contains(c) { return classes.has(c); },
      },
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return attrs[k]; },
    };
  };

  const rows = [makeRow(0, true), makeRow(1, false), makeRow(2, false)];
  let innerHtmlWrites = 0;
  const searchAttrs = {};
  const fakeUi = Object.create(ConsoleUI.prototype);
  fakeUi._els = {
    resultsList: {
      set innerHTML(_) { innerHtmlWrites++; },
      querySelector(sel) {
        const m = /data-index="(\d+)"/.exec(sel);
        return m ? rows[Number(m[1])] || null : null;
      },
    },
    searchInput: {
      setAttribute(k, v) { searchAttrs[k] = String(v); },
    },
  };

  fakeUi._updateSelectionClasses(0, 1);
  assert.equal(innerHtmlWrites, 0, 'O(1) selection update must not touch innerHTML');
  assert.equal(rows[0].classList.contains('selected'), false);
  assert.equal(rows[0].getAttribute('aria-selected'), 'false');
  assert.equal(rows[1].classList.contains('selected'), true);
  assert.equal(rows[1].getAttribute('aria-selected'), 'true');
  assert.equal(searchAttrs['aria-activedescendant'], 'zau-opt-1');
});
