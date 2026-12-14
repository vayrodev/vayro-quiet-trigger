// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Deterministic Bilingual Typed-Command Query Parser
 *
 * Parses user input into structured intent BEFORE any execution:
 * - plain_search: normal command search (e.g. "gb", "gblr", "blur", "curves")
 * - layer_search: "@logo", @"Main Logo", "@لوگو", "@type:text", "@is:hidden", "@is:locked"
 * - document_search: "#poster", #"Summer Poster"
 * - incomplete: valid command alias missing required value (e.g. "@logo opacity", "opacity")
 * - valid_intent: validated typed command with optional explicit target
 * - invalid_input: unclosed quotes, out-of-range numbers, bad units, malformed decimals,
 *                  trailing garbage, or disallowed target (e.g. "@logo feather 5")
 *
 * Rules:
 * - Never mutates Photoshop state.
 * - Never silently clamps invalid numbers or falls back to no-arg commands.
 * - Preserves literal display text and rename payloads (case, spaces, Unicode).
 */
'use strict';

const { normalizeDigitsAndSymbols, normalizeText } = require('./persianAliases.js');
const { getTypedCommandByAlias } = require('../commands/typedCommandSchema.js');

const MAX_SAFE_NUMERIC_INPUT = 1e9;

/**
 * Tokenizes input respecting double quotes and escaped quotes (\").
 * Returns { ok: true, tokens: [{ raw, value, quoted, start, end }] } or { ok: false, error }.
 */
function tokenizeQuery(input) {
  const str = String(input || '');
  const tokens = [];
  let i = 0;
  const n = str.length;

  while (i < n) {
    while (i < n && /\s/.test(str[i])) i++;
    if (i >= n) break;

    const start = i;
    // Handle prefix directly attached to a quoted string: @"Main Logo" or #"Summer Poster"
    let prefix = '';
    if ((str[i] === '@' || str[i] === '#') && i + 1 < n && str[i + 1] === '"') {
      prefix = str[i];
      i += 1;
    }

    if (str[i] === '"') {
      i += 1; // skip opening quote
      let val = '';
      let closed = false;
      while (i < n) {
        if (str[i] === '\\' && i + 1 < n && (str[i + 1] === '"' || str[i + 1] === '\\')) {
          val += str[i + 1];
          i += 2;
          continue;
        }
        if (str[i] === '"') {
          closed = true;
          i += 1;
          break;
        }
        val += str[i];
        i += 1;
      }
      if (!closed) {
        return {
          ok: false,
          error: {
            code: 'UNCLOSED_QUOTE',
            messageEn: 'Unclosed quotation mark in query. Close it with ".',
            messageFa: 'علامت نقل‌قول بسته نشده است. عبارت را با " ببندید.',
          },
        };
      }
      // Reject trailing non-whitespace garbage immediately glued to closing quote
      if (i < n && !/\s/.test(str[i])) {
        return {
          ok: false,
          error: {
            code: 'MALFORMED_QUOTE',
            messageEn: 'Unexpected characters immediately after closing quote.',
            messageFa: 'کاراکتر غیرمنتظره بلافاصله پس از بستن نقل‌قول وجود دارد.',
          },
        };
      }
      tokens.push({
        prefix,
        raw: str.slice(start, i),
        value: val,
        quoted: true,
        start,
        end: i,
      });
    } else {
      let val = '';
      while (i < n && !/\s/.test(str[i])) {
        if (str[i] === '"') {
          return {
            ok: false,
            error: {
              code: 'MALFORMED_QUOTE',
              messageEn: 'Unexpected quote inside token. Wrap the entire value in quotes.',
              messageFa: 'نقل‌قول نامعتبر در میانه عبارت. کل نام را داخل "" قرار دهید.',
            },
          };
        }
        val += str[i];
        i += 1;
      }
      tokens.push({
        prefix: val.startsWith('@') || val.startsWith('#') ? val[0] : '',
        raw: str.slice(start, i),
        value: val.startsWith('@') || val.startsWith('#') ? val.slice(1) : val,
        quoted: false,
        start,
        end: i,
      });
    }
  }

  return { ok: true, tokens };
}

/**
 * Parses a numeric value + optional unit token (e.g., "35", "35%", "2.5px", "۲٫۵", "۳۵٪").
 * Strictly rejects negative numbers, NaN, Infinity, malformed decimals ("2..5"),
 * unsupported units ("20px" for opacity/fill), and numeric overflow.
 */
function parseNumericArgument(spec, valueTokens) {
  if (!valueTokens || valueTokens.length === 0) {
    return {
      ok: false,
      incomplete: true,
      error: {
        code: 'MISSING_VALUE',
        messageEn: `Enter a value for ${spec.name} (${spec.min}–${spec.max}${spec.defaultUnit || ''}).`,
        messageFa: `مقدار ${spec.name} را وارد کنید (${spec.min} تا ${spec.max}${spec.defaultUnit || ''}).`,
      },
    };
  }

  // Allow either 1 token ("35%", "2.5px", "35") or 2 tokens ("35", "%")
  let combinedRaw;
  if (valueTokens.length === 1) {
    combinedRaw = valueTokens[0].raw;
  } else if (valueTokens.length === 2 && !valueTokens[0].quoted && !valueTokens[1].quoted) {
    const secondNorm = normalizeDigitsAndSymbols(valueTokens[1].raw).toLowerCase();
    if (secondNorm === 'px' || secondNorm === '%' || secondNorm === 'پیکسل' || secondNorm === 'درصد') {
      combinedRaw = `${valueTokens[0].raw}${valueTokens[1].raw}`;
    } else {
      return {
        ok: false,
        error: {
          code: 'TRAILING_GARBAGE',
          messageEn: `Unexpected extra input "${valueTokens[1].raw}" after value.`,
          messageFa: `ورودی اضافی و نامعتبر «${valueTokens[1].raw}» پس از مقدار وجود دارد.`,
        },
      };
    }
  } else {
    return {
      ok: false,
      error: {
        code: 'TRAILING_GARBAGE',
        messageEn: 'Too many arguments provided for this command.',
        messageFa: 'تعداد مقادیر واردشده برای این دستور بیش از حد مجاز است.',
      },
    };
  }

  const normalized = normalizeDigitsAndSymbols(combinedRaw)
    .replace(/پیکسل/g, 'px')
    .replace(/درصد/g, '%')
    .trim()
    .toLowerCase();

  // Explicit rejection of NaN / Infinity
  if (normalized === 'nan' || normalized === 'infinity' || normalized === '-infinity' || normalized === '+infinity') {
    return {
      ok: false,
      error: {
        code: 'INVALID_NUMBER',
        messageEn: `Invalid number "${combinedRaw}".`,
        messageFa: `عدد «${combinedRaw}» نامعتبر است.`,
      },
    };
  }

  // Explicit negative number rejection
  if (normalized.startsWith('-')) {
    return {
      ok: false,
      error: {
        code: 'NEGATIVE_NUMBER',
        messageEn: spec.rangeErrorEn,
        messageFa: spec.rangeErrorFa,
      },
    };
  }

  // Match strict decimal number + optional unit suffix
  const m = /^(\d+(?:\.\d+)?)([a-z%]*)$/.exec(normalized);
  if (!m) {
    return {
      ok: false,
      error: {
        code: 'MALFORMED_NUMBER',
        messageEn: `Malformed numeric value "${combinedRaw}".`,
        messageFa: `مقدار عددی «${combinedRaw}» نامعتبر است.`,
      },
    };
  }

  const numStr = m[1];
  const rawUnit = m[2] || '';

  if (rawUnit && !spec.units.includes(rawUnit)) {
    return {
      ok: false,
      error: {
        code: 'UNSUPPORTED_UNIT',
        messageEn: `Unit "${rawUnit}" is not valid for ${spec.name}. Expected ${spec.defaultUnit || 'no unit'}.`,
        messageFa: `واحد «${rawUnit}» برای این دستور مجاز نیست. واحد مجاز: ${spec.defaultUnit || 'بدون واحد'}.`,
      },
    };
  }

  const num = Number(numStr);
  if (!Number.isFinite(num) || num > MAX_SAFE_NUMERIC_INPUT) {
    return {
      ok: false,
      error: {
        code: 'NUMERIC_OVERFLOW',
        messageEn: `Number "${combinedRaw}" is out of range.`,
        messageFa: `عدد «${combinedRaw}» خارج از محدوده مجاز است.`,
      },
    };
  }

  if (spec.integerOnly && !Number.isInteger(num)) {
    return {
      ok: false,
      error: {
        code: 'INTEGER_REQUIRED',
        messageEn: spec.rangeErrorEn,
        messageFa: spec.rangeErrorFa,
      },
    };
  }

  if (num < spec.min || num > spec.max) {
    return {
      ok: false,
      error: {
        code: 'OUT_OF_RANGE',
        messageEn: spec.rangeErrorEn,
        messageFa: spec.rangeErrorFa,
      },
    };
  }

  return {
    ok: true,
    arg: {
      value: num,
      unit: rawUnit || spec.defaultUnit,
      raw: combinedRaw,
    },
  };
}

/**
 * Parses a string argument for commands like rename ("Brand 01").
 * Preserves literal spelling, spaces, and case.
 */
function parseStringArgument(spec, valueTokens) {
  if (!valueTokens || valueTokens.length === 0) {
    return {
      ok: false,
      incomplete: true,
      error: {
        code: 'MISSING_VALUE',
        messageEn: 'Enter a new layer name (use quotes for spaces).',
        messageFa: 'نام جدید لایه را وارد کنید (برای فاصله از "" استفاده کنید).',
      },
    };
  }

  let literalValue;
  if (valueTokens.length === 1) {
    literalValue = valueTokens[0].value;
  } else {
    // Allow unquoted multi-word rename if none are malformed quotes, preserving literal spacing
    literalValue = valueTokens.map((t) => t.value).join(' ');
  }

  const trimmedCheck = literalValue.trim();
  if (trimmedCheck.length < (spec.minLength || 1) || literalValue.length > (spec.maxLength || 255)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_STRING',
        messageEn: spec.rangeErrorEn,
        messageFa: spec.rangeErrorFa,
      },
    };
  }

  return {
    ok: true,
    arg: {
      value: literalValue,
      unit: null,
      raw: literalValue,
    },
  };
}

/**
 * Parses layer filter tokens like @type:text, @is:hidden, @is:locked.
 */
function parseLayerTargetToken(token) {
  const filters = {};
  let rawName = token.value;
  if (!token.quoted) {
    const lower = rawName.toLowerCase();
    if (lower.startsWith('type:')) {
      filters.type = lower.slice(5).trim();
      rawName = '';
    } else if (lower === 'is:hidden') {
      filters.hidden = true;
      rawName = '';
    } else if (lower === 'is:visible') {
      filters.hidden = false;
      rawName = '';
    } else if (lower === 'is:locked') {
      filters.locked = true;
      rawName = '';
    } else if (lower === 'is:unlocked') {
      filters.locked = false;
      rawName = '';
    }
  }
  return {
    prefix: '@',
    raw: rawName,
    normalized: normalizeText(rawName),
    quoted: token.quoted,
    filters,
  };
}

/**
 * Main parser entry point.
 * @param {string} rawQuery
 * @param {object} [options] - { pinnedTarget?: { prefix: '@', id, name, path, documentId } }
 */
function parseQuery(rawQuery, options = {}) {
  const raw = String(rawQuery || '');
  const trimmed = raw.trim();
  const pinnedTarget = options && options.pinnedTarget ? options.pinnedTarget : null;

  if (!trimmed) {
    return {
      kind: 'plain_search',
      rawQuery: raw,
      target: pinnedTarget ? { ...pinnedTarget, pinned: true } : null,
      commandAlias: null,
      commandSpec: null,
      arg: null,
      error: null,
    };
  }

  const tokRes = tokenizeQuery(trimmed);
  if (!tokRes.ok) {
    return {
      kind: 'invalid_input',
      rawQuery: raw,
      target: pinnedTarget ? { ...pinnedTarget, pinned: true } : null,
      commandAlias: null,
      commandSpec: null,
      arg: null,
      error: tokRes.error,
    };
  }

  const tokens = tokRes.tokens;
  if (tokens.length === 0) {
    return {
      kind: 'plain_search',
      rawQuery: raw,
      target: pinnedTarget ? { ...pinnedTarget, pinned: true } : null,
      commandAlias: null,
      commandSpec: null,
      arg: null,
      error: null,
    };
  }

  const first = tokens[0];

  // 1. Document target query: #poster, #"Summer Poster"
  if (first.prefix === '#') {
    const docTarget = {
      prefix: '#',
      raw: first.value,
      normalized: normalizeText(first.value),
      quoted: first.quoted,
      filters: {},
    };
    if (tokens.length > 1) {
      return {
        kind: 'invalid_input',
        rawQuery: raw,
        target: docTarget,
        commandAlias: null,
        commandSpec: null,
        arg: null,
        error: {
          code: 'CROSS_DOC_EDIT_BLOCKED',
          messageEn: 'Document queries (#) switch documents only. Switch first, then run commands.',
          messageFa: 'جستجوی سند (#) فقط برای جابه‌جایی بین اسناد است. ابتدا سند را فعال کنید.',
        },
      };
    }
    return {
      kind: 'document_search',
      rawQuery: raw,
      target: docTarget,
      commandAlias: null,
      commandSpec: null,
      arg: null,
      error: null,
    };
  }

  // 2. Layer target query: @logo, @"Main Logo", @type:text, or @logo opacity 35
  let explicitTarget = null;
  let cmdTokens = tokens;

  if (first.prefix === '@') {
    explicitTarget = parseLayerTargetToken(first);
    // Support additional filter tokens like "@type:text @is:hidden" or "@is:locked logo"
    let nextIdx = 1;
    while (nextIdx < tokens.length && !tokens[nextIdx].quoted) {
      const tVal = tokens[nextIdx].raw.toLowerCase();
      if (tVal.startsWith('@type:') || tVal.startsWith('type:')) {
        explicitTarget.filters.type = tVal.replace(/^@?type:/, '').trim();
        nextIdx++;
      } else if (tVal === '@is:hidden' || tVal === 'is:hidden') {
        explicitTarget.filters.hidden = true;
        nextIdx++;
      } else if (tVal === '@is:locked' || tVal === 'is:locked') {
        explicitTarget.filters.locked = true;
        nextIdx++;
      } else {
        break;
      }
    }

    cmdTokens = tokens.slice(nextIdx);
    if (cmdTokens.length === 0) {
      return {
        kind: 'layer_search',
        rawQuery: raw,
        target: explicitTarget,
        commandAlias: null,
        commandSpec: null,
        arg: null,
        error: null,
      };
    }
  } else if (pinnedTarget) {
    explicitTarget = { ...pinnedTarget, pinned: true };
  }

  // 3. Check if cmdTokens starts with a known typed command alias
  const cmdWordNorm = normalizeText(cmdTokens[0].value);
  const spec = !cmdTokens[0].quoted ? getTypedCommandByAlias(cmdWordNorm) : null;

  if (!spec) {
    // If an explicit @target was given (e.g. "@logo blur" or "@logo op") and not a complete alias yet:
    if (explicitTarget && !explicitTarget.pinned) {
      return {
        kind: 'incomplete',
        rawQuery: raw,
        target: explicitTarget,
        commandAlias: cmdWordNorm,
        commandSpec: null,
        arg: null,
        error: {
          code: 'UNKNOWN_TARGET_COMMAND',
          messageEn: `Unknown command "${cmdTokens[0].raw}" for layer target. Try opacity, fill, blur, or rename.`,
          messageFa: `دستور «${cmdTokens[0].raw}» برای لایه هدف معتبر نیست. از opacity، fill، blur یا rename استفاده کنید.`,
        },
      };
    }
    // Otherwise normal command search (preserves all 98 built-ins, favorites, fuzzy, Persian)
    return {
      kind: 'plain_search',
      rawQuery: raw,
      target: explicitTarget,
      commandAlias: null,
      commandSpec: null,
      arg: null,
      error: null,
    };
  }

  // Block layer-targeted selection operations like "@logo feather 5"
  if (explicitTarget && !spec.allowExplicitTarget) {
    return {
      kind: 'invalid_input',
      rawQuery: raw,
      target: explicitTarget,
      commandAlias: cmdWordNorm,
      commandSpec: spec,
      arg: null,
      error: {
        code: 'TARGET_NOT_ALLOWED',
        messageEn: `${spec.name} operates on the active selection, not a specific layer.`,
        messageFa: `دستور ${spec.name} روی ناحیه انتخاب (Selection) اعمال می‌شود، نه روی یک لایه مشخص.`,
      },
    };
  }

  const valueTokens = cmdTokens.slice(1);

  // No value provided:
  if (valueTokens.length === 0) {
    // Preserve existing dialog/search behavior for commands like "gb", "gblr", "blur", "feather", "rename"
    // when there is NO explicit @target
    if (!explicitTarget && spec.dialogFallbackWhenNoArg) {
      return {
        kind: 'plain_search',
        rawQuery: raw,
        target: null,
        commandAlias: cmdWordNorm,
        commandSpec: spec,
        arg: null,
        error: null,
      };
    }
    return {
      kind: 'incomplete',
      rawQuery: raw,
      target: explicitTarget,
      commandAlias: cmdWordNorm,
      commandSpec: spec,
      arg: null,
      error: {
        code: 'MISSING_VALUE',
        messageEn:
          spec.argType === 'number'
            ? `Enter a value for ${spec.name} (${spec.min}–${spec.max}${spec.defaultUnit || ''}).`
            : `Enter a value for ${spec.name}.`,
        messageFa:
          spec.argType === 'number'
            ? `مقدار ${spec.name} را وارد کنید (${spec.min} تا ${spec.max}${spec.defaultUnit || ''}).`
            : `مقدار ${spec.name} را وارد کنید.`,
      },
    };
  }

  // Validate typed argument strictly
  const argRes =
    spec.argType === 'number'
      ? parseNumericArgument(spec, valueTokens)
      : parseStringArgument(spec, valueTokens);

  if (!argRes.ok) {
    return {
      kind: argRes.incomplete ? 'incomplete' : 'invalid_input',
      rawQuery: raw,
      target: explicitTarget,
      commandAlias: cmdWordNorm,
      commandSpec: spec,
      arg: null,
      error: argRes.error,
    };
  }

  return {
    kind: 'valid_intent',
    rawQuery: raw,
    target: explicitTarget,
    commandAlias: cmdWordNorm,
    commandSpec: spec,
    arg: argRes.arg,
    error: null,
  };
}

module.exports = {
  tokenizeQuery,
  parseQuery,
  parseNumericArgument,
  parseStringArgument,
};
