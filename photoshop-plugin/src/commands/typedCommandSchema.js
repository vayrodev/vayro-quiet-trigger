// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Shared Declarative Typed-Command Schema
 * Single source of truth for parameterized commands, argument validation,
 * target compatibility, repeatability, and safety metadata.
 */
'use strict';

const TYPED_COMMAND_SCHEMAS = Object.freeze([
  Object.freeze({
    id: 'filter.gaussianBlur',
    name: 'Gaussian Blur',
    aliases: Object.freeze(['blur', 'gb', 'gblur', 'gblr', 'gaussian', 'gaussianblur', 'بلور', 'تاری', 'محو']),
    targetKind: 'layer',
    allowExplicitTarget: true,
    argType: 'number',
    units: Object.freeze(['px']),
    defaultUnit: 'px',
    min: 0.1,
    max: 250,
    integerOnly: false,
    requiresDocument: true,
    requiresLayer: true,
    requiresUnlockedLayer: true,
    allowedLayerKinds: Object.freeze(['pixel', 'smartObject']),
    unsupportedColorModes: Object.freeze(['bitmap', 'indexed']),
    destructive: false,
    confirmationPolicy: 'none',
    repeatable: true,
    allowPersonalCommand: true,
    singleHistoryEntry: true,
    dialogFallbackWhenNoArg: true,
    formatValue: (val) => `${val}px`,
    rangeErrorEn: 'Gaussian Blur radius must be between 0.1 and 250 px.',
    rangeErrorFa: 'شعاع بلور گوسی باید بین ۰٫۱ تا ۲۵۰ پیکسل باشد.',
  }),
  Object.freeze({
    id: 'layer.setOpacity',
    name: 'Set Layer Opacity',
    aliases: Object.freeze(['opacity', 'op', 'شفافیت', 'اپاسیتی']),
    targetKind: 'layer',
    allowExplicitTarget: true,
    argType: 'number',
    units: Object.freeze(['%']),
    defaultUnit: '%',
    min: 0,
    max: 100,
    integerOnly: false,
    requiresDocument: true,
    requiresLayer: true,
    requiresUnlockedLayer: false,
    allowedLayerKinds: Object.freeze(['pixel', 'smartObject', 'text', 'shape', 'adjustment', 'group']),
    unsupportedColorModes: null,
    destructive: false,
    confirmationPolicy: 'none',
    repeatable: true,
    allowPersonalCommand: true,
    singleHistoryEntry: true,
    dialogFallbackWhenNoArg: false,
    formatValue: (val) => `${val}%`,
    rangeErrorEn: 'Opacity must be between 0 and 100%.',
    rangeErrorFa: 'شفافیت باید بین ۰ تا ۱۰۰ درصد باشد.',
  }),
  Object.freeze({
    id: 'layer.setFillOpacity',
    name: 'Set Layer Fill Opacity',
    aliases: Object.freeze(['fill', 'fillopacity', 'فیل', 'پرشدگی']),
    targetKind: 'layer',
    allowExplicitTarget: true,
    argType: 'number',
    units: Object.freeze(['%']),
    defaultUnit: '%',
    min: 0,
    max: 100,
    integerOnly: false,
    requiresDocument: true,
    requiresLayer: true,
    requiresUnlockedLayer: false,
    allowedLayerKinds: Object.freeze(['pixel', 'smartObject', 'text', 'shape', 'adjustment']),
    unsupportedColorModes: null,
    destructive: false,
    confirmationPolicy: 'none',
    repeatable: true,
    allowPersonalCommand: true,
    singleHistoryEntry: true,
    dialogFallbackWhenNoArg: false,
    formatValue: (val) => `${val}%`,
    rangeErrorEn: 'Fill opacity must be between 0 and 100%.',
    rangeErrorFa: 'فیل لایه باید بین ۰ تا ۱۰۰ درصد باشد.',
  }),
  Object.freeze({
    id: 'selection.feather',
    name: 'Feather Selection',
    aliases: Object.freeze(['feather', 'فدر']),
    targetKind: 'selection',
    allowExplicitTarget: false,
    argType: 'number',
    units: Object.freeze(['px']),
    defaultUnit: 'px',
    min: 1,
    max: 1000,
    integerOnly: true,
    requiresDocument: true,
    requiresLayer: false,
    requiresSelection: true,
    allowedLayerKinds: null,
    unsupportedColorModes: null,
    destructive: false,
    confirmationPolicy: 'none',
    repeatable: true,
    allowPersonalCommand: true,
    singleHistoryEntry: true,
    dialogFallbackWhenNoArg: true,
    formatValue: (val) => `${val}px`,
    rangeErrorEn: 'Feather radius must be an integer between 1 and 1000 px.',
    rangeErrorFa: 'مقدار فدر باید یک عدد صحیح بین ۱ تا ۱۰۰۰ پیکسل باشد.',
  }),
  Object.freeze({
    id: 'layer.rename',
    name: 'Rename Layer',
    aliases: Object.freeze(['rename', 'تغییرنام', 'نامگذاری']),
    targetKind: 'layer',
    allowExplicitTarget: true,
    argType: 'string',
    units: Object.freeze([]),
    defaultUnit: null,
    minLength: 1,
    maxLength: 255,
    requiresDocument: true,
    requiresLayer: true,
    requiresUnlockedLayer: false,
    allowedLayerKinds: null,
    unsupportedColorModes: null,
    destructive: false,
    confirmationPolicy: 'none',
    repeatable: false,
    allowPersonalCommand: false,
    singleHistoryEntry: true,
    dialogFallbackWhenNoArg: true,
    formatValue: (val) => `"${val}"`,
    rangeErrorEn: 'Layer name must be between 1 and 255 characters.',
    rangeErrorFa: 'نام لایه باید بین ۱ تا ۲۵۵ کاراکتر باشد.',
  }),
]);

const SCHEMA_BY_ID = new Map(TYPED_COMMAND_SCHEMAS.map((s) => [s.id, s]));
const SCHEMA_BY_ALIAS = new Map();
for (const spec of TYPED_COMMAND_SCHEMAS) {
  for (const alias of spec.aliases) {
    SCHEMA_BY_ALIAS.set(alias.toLowerCase(), spec);
  }
}

function getTypedCommandById(id) {
  return SCHEMA_BY_ID.get(id) || null;
}

function getTypedCommandByAlias(normalizedAlias) {
  if (!normalizedAlias || typeof normalizedAlias !== 'string') return null;
  return SCHEMA_BY_ALIAS.get(normalizedAlias.trim().toLowerCase()) || null;
}

function getAllTypedCommandSchemas() {
  return TYPED_COMMAND_SCHEMAS;
}

module.exports = {
  TYPED_COMMAND_SCHEMAS,
  getTypedCommandById,
  getTypedCommandByAlias,
  getAllTypedCommandSchemas,
};
