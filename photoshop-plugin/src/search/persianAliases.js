// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Persian (Farsi) & Arabic search normalization, digit conversion,
 * alias expansion, wrong-layout mapping, and reviewed Finglish dictionary.
 */
'use strict';

const PERSIAN_QUERY_ALIASES = Object.freeze({
  'بلور': 'blur',
  'تاری': 'blur',
  'محو': 'blur',
  'شارپ': 'sharpen',
  'وضوح': 'sharpen',
  'ماسک': 'mask',
  'رنگ': 'color',
  'برش': 'crop',
  'کراپ': 'crop',
  'لایه': 'layer',
  'انتخاب': 'select',
  'زوم': 'zoom',
  'خروجی': 'export',
  'ذخیره': 'save',
  'نویز': 'noise',
  'براش': 'brush',
  'قلم': 'brush',
  'پاک کن': 'eraser',
  'متن': 'type',
  'تایپ': 'type',
  'گرادینت': 'gradient',
  'کنتراست': 'contrast',
  'روشنایی': 'brightness',
  'نوردهی': 'exposure',
  'منحنی': 'curves',
  'سیاه و سفید': 'black white',
  'ادغام': 'merge',
  'گروه': 'group',
  'قفل': 'lock',
  'چرخش': 'rotate',
  'قرینه': 'flip',
  'راهنما': 'guides',
  'خط کش': 'rulers',
  'شبکه': 'grid',
  'شفافیت': 'opacity',
  'اپاسیتی': 'opacity',
  'فیل': 'fill',
  'پرشدگی': 'fill',
  'فدر': 'feather',
  'تغییر نام': 'rename',
  'اکشن': 'action',
});

/**
 * Small reviewed Finglish dictionary for optional lower-ranked suggestions.
 * Never auto-executed without explicit user confirmation/selection.
 */
const FINGLISH_DICTIONARY = Object.freeze({
  shafafiat: 'opacity',
  shafaf: 'opacity',
  opasiti: 'opacity',
  tari: 'blur',
  bolor: 'blur',
  mahv: 'blur',
  laye: 'layer',
  mask: 'mask',
  barash: 'brush',
  ghalam: 'brush',
  rang: 'color',
  boresh: 'crop',
  krop: 'crop',
  zakhire: 'save',
  khoroji: 'export',
  charkhesh: 'rotate',
  ghofl: 'lock',
  hazf: 'delete',
  goroh: 'group',
  edgham: 'merge',
  matn: 'type',
  monhani: 'curves',
  noiz: 'noise',
  entekhab: 'select',
  fader: 'feather',
  fedr: 'feather',
  akshen: 'action',
});

// Standard Windows Persian (ISIRI 9147 / MS Persian) <-> US QWERTY key mapping
const FA_TO_EN_LAYOUT = Object.freeze({
  'ض': 'q', 'ص': 'w', 'ث': 'e', 'ق': 'r', 'ف': 't', 'غ': 'y', 'ع': 'u', 'ه': 'i', 'خ': 'o', 'ح': 'p',
  'ش': 'a', 'س': 's', 'ی': 'd', 'ب': 'f', 'ل': 'g', 'ا': 'h', 'ت': 'j', 'ن': 'k', 'م': 'l',
  'ظ': 'z', 'ط': 'x', 'ز': 'c', 'ر': 'v', 'ذ': 'b', 'د': 'n', 'پ': 'm', 'و': ',',
});

const EN_TO_FA_LAYOUT = Object.freeze(
  Object.fromEntries(Object.entries(FA_TO_EN_LAYOUT).map(([fa, en]) => [en, fa]))
);

/**
 * Converts Persian (۰-۹) and Arabic-Indic (٠-٩) digits, Persian decimal (٫),
 * and Persian percent (٪) to ASCII equivalents. Preserves non-numeric chars.
 */
function normalizeDigitsAndSymbols(input) {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/\u066B/g, '.') // Arabic/Persian decimal separator ٫ -> .
    .replace(/\u066A/g, '%') // Arabic/Persian percent ٪ -> %
    .replace(/\u064A/g, '\u06CC') // Arabic Yeh -> Persian Yeh
    .replace(/\u0643/g, '\u06A9'); // Arabic Kaf -> Persian Kaf
}

function normalizeText(input) {
  if (!input) return '';
  return normalizeDigitsAndSymbols(String(input))
    .toLowerCase()
    .replace(/[\u200C\u200F\u200E]/g, ' ') // ZWNJ / RLM / LRM -> space
    .replace(/\s+/g, ' ')
    .trim();
}

function mapWrongKeyboardLayout(input) {
  if (!input || typeof input !== 'string') return '';
  const trimmed = normalizeDigitsAndSymbols(input).trim().toLowerCase();
  if (!trimmed) return '';
  const hasPersian = /[\u0600-\u06FF]/.test(trimmed);
  const table = hasPersian ? FA_TO_EN_LAYOUT : EN_TO_FA_LAYOUT;
  let mapped = '';
  let changed = false;
  for (const ch of trimmed) {
    if (table[ch]) {
      mapped += table[ch];
      changed = true;
    } else {
      mapped += ch;
    }
  }
  return changed ? mapped : '';
}

function expandPersianQuery(normalizedQuery) {
  if (!normalizedQuery) return [];
  const expansions = [];
  for (const [fa, en] of Object.entries(PERSIAN_QUERY_ALIASES)) {
    if (normalizedQuery.includes(fa) && !expansions.includes(en)) {
      expansions.push(en);
    }
  }
  return expansions;
}

function expandOptionalSuggestions(normalizedQuery) {
  if (!normalizedQuery) return [];
  const out = [];
  const tokens = normalizedQuery.split(' ').filter(Boolean);
  for (const tok of tokens) {
    if (FINGLISH_DICTIONARY[tok] && !out.includes(FINGLISH_DICTIONARY[tok])) {
      out.push(FINGLISH_DICTIONARY[tok]);
    }
  }
  const layoutMapped = mapWrongKeyboardLayout(normalizedQuery);
  if (layoutMapped && layoutMapped !== normalizedQuery && !out.includes(layoutMapped)) {
    out.push(layoutMapped);
  }
  return out;
}

module.exports = {
  PERSIAN_QUERY_ALIASES,
  FINGLISH_DICTIONARY,
  normalizeDigitsAndSymbols,
  normalizeText,
  mapWrongKeyboardLayout,
  expandPersianQuery,
  expandOptionalSuggestions,
};
