// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Category D: Layer Operations
 * Uses Photoshop DOM API v2 where exposed and verified batchPlay descriptors otherwise.
 */
'use strict';

const { resolveAndValidateLiveTarget, withSingleHistory } = require('../core/targetOperations.js');

const layerCommands = [
  {
    id: 'layer.new',
    name: 'New Layer',
    category: 'Layers',
    subcategory: 'CREATE',
    description: 'Create a new empty pixel layer above the active layer.',
    keywords: ['new', 'layer', 'create', 'add', 'blank'],
    aliases: ['add layer', 'لایه جدید'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: false,
    handler: async ({ executeModal }) =>
      executeModal('New Layer', async ({ app }) => {
        const doc = app && app.activeDocument;
        if (!doc) throw new Error('No active document open.');
        return doc.createLayer({ name: 'Layer' });
      }),
  },
  {
    id: 'layer.duplicate',
    name: 'Duplicate Layer',
    category: 'Layers',
    subcategory: 'EDIT',
    description: 'Duplicate the currently selected layer(s).',
    keywords: ['duplicate', 'copy', 'clone', 'layer'],
    aliases: ['copy layer', 'کپی لایه', 'تکثیر لایه'],
    requiresDocument: true,
    requiresLayer: true,
    destructive: false,
    handler: async ({ playDescriptors }) =>
      playDescriptors('Duplicate Layer', [
        {
          _obj: 'duplicate',
          _target: [{ _ref: 'layer', _enum: 'ordinal', _value: 'targetEnum' }],
          _options: { dialogOptions: 'dontDisplay' },
        },
      ]),
  },
  {
    id: 'layer.delete',
    name: 'Delete Layer',
    category: 'Layers',
    subcategory: 'EDIT',
    description: 'Delete the currently selected layer(s) (Undoable with Ctrl+Z).',
    keywords: ['delete', 'remove', 'trash', 'layer'],
    aliases: ['remove layer', 'حذف لایه'],
    requiresDocument: true,
    requiresLayer: true,
    requiresUnlockedLayer: true,
    destructive: true,
    nonDestructiveTip: 'Consider toggling layer visibility instead if you may need it later.',
    handler: async ({ executeModal }) =>
      executeModal('Delete Layer', async ({ app }) => {
        const doc = app && app.activeDocument;
        if (!doc) throw new Error('No active document open.');
        const layers = Array.isArray(doc.activeLayers) ? [...doc.activeLayers] : [];
        if (layers.length === 0) {
          throw new Error('No active layer selected.');
        }
        for (const lyr of layers) {
          await lyr.delete();
        }
      }),
  },
  {
    id: 'layer.rename',
    name: 'Rename Layer',
    category: 'Layers',
    subcategory: 'EDIT',
    description: 'Rename the active layer directly from ZAU Console.',
    keywords: ['rename', 'name', 'label', 'layer'],
    aliases: ['تغییر نام لایه'],
    requiresDocument: true,
    requiresLayer: true,
    requiresInput: {
      title: 'Rename Active Layer',
      placeholder: 'Enter new layer name...',
      submitLabel: 'Rename',
    },
    destructive: false,
    handler: async ({ executeModal, inputValue, typedArgs, target }) => {
      const rawName = typedArgs && typeof typedArgs.value === 'string'
        ? typedArgs.value
        : (typeof inputValue === 'string' ? inputValue : '');
      const nextName = rawName.trim();
      if (!nextName) {
        throw new Error('Layer name cannot be empty.');
      }
      // Preserve literal spelling and case (only reject empty/whitespace-only)
      const literalName = typedArgs && typeof typedArgs.value === 'string' ? rawName : nextName;
      return executeModal('Rename Layer', async ({ app, executionContext }) => {
        const check = resolveAndValidateLiveTarget(app, target, { requiresLayer: true });
        if (!check.ok) {
          const err = new Error(check.error);
          err.code = check.code;
          err.stale = Boolean(check.stale);
          throw err;
        }
        return withSingleHistory(executionContext, check.doc.id, 'Rename Layer', async () => {
          const prevName = check.layer.name;
          check.layer.name = literalName;
          return {
            layerId: check.layer.id,
            previousName: prevName,
            layerName: check.layer.name,
          };
        });
      });
    },
  },
  {
    id: 'layer.setOpacity',
    name: 'Set Layer Opacity',
    category: 'Layers',
    subcategory: 'EDIT',
    description: 'Set absolute layer opacity (0–100%) on the active or targeted layer.',
    keywords: ['opacity', 'alpha', 'transparency', 'fade', 'layer'],
    aliases: ['op', 'opacity', 'شفافیت', 'اپاسیتی'],
    requiresDocument: true,
    requiresLayer: true,
    destructive: false,
    isTypedCommand: true,
    handler: async ({ executeModal, typedArgs, target }) => {
      const val = typedArgs && typeof typedArgs.value === 'number' ? typedArgs.value : NaN;
      if (!Number.isFinite(val) || val < 0 || val > 100) {
        throw new Error('Opacity must be between 0 and 100%.');
      }
      return executeModal(`Set Opacity (${val}%)`, async ({ app, executionContext }) => {
        const check = resolveAndValidateLiveTarget(app, target, {
          requiresLayer: true,
          requiresUnlockedLayer: false,
          allowedLayerKinds: ['pixel', 'smartObject', 'text', 'shape', 'adjustment', 'group'],
        });
        if (!check.ok) {
          const err = new Error(check.error);
          err.code = check.code;
          err.stale = Boolean(check.stale);
          throw err;
        }
        return withSingleHistory(executionContext, check.doc.id, `Set Opacity (${val}%)`, async () => {
          const prev = typeof check.layer.opacity === 'number' ? check.layer.opacity : null;
          check.layer.opacity = val;
          return {
            layerId: check.layer.id,
            layerName: check.layer.name,
            previousValue: prev,
            value: val,
            unit: '%',
          };
        });
      });
    },
  },
  {
    id: 'layer.setFillOpacity',
    name: 'Set Layer Fill Opacity',
    category: 'Layers',
    subcategory: 'EDIT',
    description: 'Set layer fill opacity (0–100%), distinct from master opacity.',
    keywords: ['fill', 'fill opacity', 'transparency', 'layer'],
    aliases: ['fill', 'fillopacity', 'فیل', 'پرشدگی'],
    requiresDocument: true,
    requiresLayer: true,
    destructive: false,
    isTypedCommand: true,
    handler: async ({ executeModal, typedArgs, target }) => {
      const val = typedArgs && typeof typedArgs.value === 'number' ? typedArgs.value : NaN;
      if (!Number.isFinite(val) || val < 0 || val > 100) {
        throw new Error('Fill opacity must be between 0 and 100%.');
      }
      return executeModal(`Set Fill Opacity (${val}%)`, async ({ app, action, executionContext }) => {
        const check = resolveAndValidateLiveTarget(app, target, {
          requiresLayer: true,
          requiresUnlockedLayer: false,
          allowedLayerKinds: ['pixel', 'smartObject', 'text', 'shape', 'adjustment'],
        });
        if (!check.ok) {
          const err = new Error(check.error);
          err.code = check.code;
          err.stale = Boolean(check.stale);
          throw err;
        }
        return withSingleHistory(executionContext, check.doc.id, `Set Fill Opacity (${val}%)`, async () => {
          const prev = typeof check.layer.fillOpacity === 'number' ? check.layer.fillOpacity : null;
          if ('fillOpacity' in check.layer) {
            check.layer.fillOpacity = val;
          } else if (action && typeof action.batchPlay === 'function' && typeof check.layer.id === 'number') {
            await action.batchPlay(
              [
                {
                  _obj: 'set',
                  _target: [{ _ref: 'layer', _id: check.layer.id }],
                  to: {
                    _obj: 'layer',
                    fillOpacity: { _unit: 'percentUnit', _value: val },
                  },
                  _options: { dialogOptions: 'dontDisplay' },
                },
              ],
              { synchronousExecution: false }
            );
          } else {
            throw new Error('Layer fillOpacity API is unavailable in this Photoshop version.');
          }
          return {
            layerId: check.layer.id,
            layerName: check.layer.name,
            previousValue: prev,
            value: val,
            unit: '%',
          };
        });
      });
    },
  },
  {
    id: 'layer.mergeLayers',
    name: 'Merge Layers',
    category: 'Layers',
    subcategory: 'MERGE',
    description: 'Merge selected layers (or merge down into the layer below).',
    keywords: ['merge', 'combine', 'flatten', 'down', 'layers'],
    aliases: ['merge down', 'ادغام لایه ها'],
    requiresDocument: true,
    requiresLayer: true,
    requiresUnlockedLayer: true,
    destructive: true,
    nonDestructiveTip: 'Consider Grouping Layers or Converting to a Smart Object to keep layers editable.',
    handler: async ({ playDescriptors }) =>
      playDescriptors('Merge Layers', [
        {
          _obj: 'mergeLayersNew',
          _options: { dialogOptions: 'dontDisplay' },
        },
      ]),
  },
  {
    id: 'layer.mergeVisible',
    name: 'Merge Visible',
    category: 'Layers',
    subcategory: 'MERGE',
    description: 'Merge all currently visible layers into a single layer.',
    keywords: ['merge', 'visible', 'combine', 'flatten'],
    aliases: ['ادغام لایه های قابل مشاهده'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: true,
    nonDestructiveTip: 'Undoable via Ctrl+Z, but discards individual layer editability.',
    handler: async ({ playDescriptors }) =>
      playDescriptors('Merge Visible', [
        {
          _obj: 'mergeVisible',
          _options: { dialogOptions: 'dontDisplay' },
        },
      ]),
  },
  {
    id: 'layer.group',
    name: 'Group Layers',
    category: 'Layers',
    subcategory: 'ORGANIZE',
    description: 'Place the selected layer(s) into a new Layer Group.',
    keywords: ['group', 'folder', 'organize', 'layers'],
    aliases: ['make group', 'گروه بندی لایه ها'],
    requiresDocument: true,
    requiresLayer: true,
    destructive: false,
    handler: async ({ playDescriptors }) =>
      playDescriptors('Group Layers', [
        {
          _obj: 'make',
          _target: [{ _ref: 'layerSection' }],
          from: { _ref: 'layer', _enum: 'ordinal', _value: 'targetEnum' },
          _options: { dialogOptions: 'dontDisplay' },
        },
      ]),
  },
  {
    id: 'layer.ungroup',
    name: 'Ungroup Layers',
    category: 'Layers',
    subcategory: 'ORGANIZE',
    description: 'Dissolve the selected Layer Group while keeping its child layers.',
    keywords: ['ungroup', 'unfolder', 'dissolve', 'group', 'layers'],
    aliases: ['خارج کردن از گروه'],
    requiresDocument: true,
    requiresLayer: true,
    requiresGroupLayer: true,
    destructive: false,
    handler: async ({ playDescriptors }) =>
      playDescriptors('Ungroup Layers', [
        {
          _obj: 'ungroupLayersEvent',
          _target: [{ _ref: 'layer', _enum: 'ordinal', _value: 'targetEnum' }],
          _options: { dialogOptions: 'dontDisplay' },
        },
      ]),
  },
  {
    id: 'layer.toggleLock',
    name: 'Lock / Unlock Layer',
    category: 'Layers',
    subcategory: 'PROTECT',
    description: 'Toggle full lock protection on the active layer.',
    keywords: ['lock', 'unlock', 'protect', 'freeze', 'layer'],
    aliases: ['lock layer', 'قفل لایه'],
    requiresDocument: true,
    requiresLayer: true,
    destructive: false,
    handler: async ({ executeModal }) =>
      executeModal('Toggle Layer Lock', async ({ app }) => {
        const doc = app && app.activeDocument;
        if (!doc) throw new Error('No active document open.');
        const layer = Array.isArray(doc.activeLayers) ? doc.activeLayers[0] : null;
        if (!layer) throw new Error('No active layer selected.');
        if (typeof layer.allLocked === 'boolean') {
          layer.allLocked = !layer.allLocked;
        } else {
          layer.locked = !layer.locked;
        }
      }),
  },
  {
    id: 'layer.convertToSmartObject',
    name: 'Convert to Smart Object',
    category: 'Layers',
    subcategory: 'SMART OBJECT',
    description: 'Wrap selected layer(s) in a non-destructive Smart Object.',
    keywords: ['smart', 'object', 'convert', 'non-destructive', 'so'],
    aliases: ['smart object', 'so', 'اسمارت آبجکت'],
    requiresDocument: true,
    requiresLayer: true,
    destructive: false,
    handler: async ({ playDescriptors }) =>
      playDescriptors('Convert to Smart Object', [
        {
          _obj: 'newPlacedLayer',
          _options: { dialogOptions: 'dontDisplay' },
        },
      ]),
  },
  {
    id: 'layer.rasterize',
    name: 'Rasterize Layer',
    category: 'Layers',
    subcategory: 'CONVERT',
    description: 'Convert a Smart Object, text, or vector layer into pixels.',
    keywords: ['rasterize', 'pixel', 'flatten', 'convert', 'layer'],
    aliases: ['رسترایز'],
    requiresDocument: true,
    requiresLayer: true,
    requiresUnlockedLayer: true,
    destructive: true,
    nonDestructiveTip: 'Duplicate the layer first if you want to keep an editable vector/Smart Object copy.',
    handler: async ({ playDescriptors }) =>
      playDescriptors('Rasterize Layer', [
        {
          _obj: 'rasterizeLayer',
          _target: [{ _ref: 'layer', _enum: 'ordinal', _value: 'targetEnum' }],
          _options: { dialogOptions: 'dontDisplay' },
        },
      ]),
  },
  {
    id: 'layer.createClippingMask',
    name: 'Create / Release Clipping Mask',
    category: 'Layers',
    subcategory: 'MASK',
    description: 'Clip the active layer to the transparency of the layer below, or release if already clipped.',
    keywords: ['clip', 'clipping', 'mask', 'layer', 'release', 'unclip'],
    aliases: ['clipping mask', 'release clipping mask', 'کلیپینگ مسک'],
    requiresDocument: true,
    requiresLayer: true,
    destructive: false,
    handler: async ({ executeModal }) =>
      executeModal('Create / Release Clipping Mask', async ({ app, action }) => {
        const doc = app && app.activeDocument;
        const layers = doc && Array.isArray(doc.activeLayers) ? doc.activeLayers : [];
        const layer = layers.length > 0 ? layers[0] : null;

        let isClipped = false;
        if (layer && typeof layer.grouped === 'boolean') {
          isClipped = layer.grouped;
        } else if (
          doc &&
          typeof doc.id === 'number' &&
          layer &&
          typeof layer.id === 'number' &&
          action &&
          typeof action.batchPlay === 'function'
        ) {
          try {
            const check = await action.batchPlay(
              [
                {
                  _obj: 'get',
                  _target: [
                    { _ref: 'property', _property: 'group' },
                    { _ref: 'layer', _id: layer.id },
                    { _ref: 'document', _id: doc.id },
                  ],
                },
              ],
              { synchronousExecution: false }
            );
            if (Array.isArray(check) && check[0] && typeof check[0].group === 'boolean') {
              isClipped = check[0].group;
            }
          } catch (_) {
            isClipped = false;
          }
        }

        return action.batchPlay(
          [
            {
              _obj: isClipped ? 'ungroup' : 'groupEvent',
              _target: [{ _ref: 'layer', _enum: 'ordinal', _value: 'targetEnum' }],
              _options: { dialogOptions: 'dontDisplay' },
            },
          ],
          { synchronousExecution: false }
        );
      }),
  },
  {
    id: 'layer.createMask',
    name: 'Create Layer Mask',
    category: 'Layers',
    subcategory: 'MASK',
    description: 'Add a Reveal All (or Reveal Selection) Layer Mask to the active layer.',
    keywords: ['mask', 'layer mask', 'add mask', 'reveal', 'hide'],
    aliases: ['add layer mask', 'ماسک لایه', 'ساخت ماسک'],
    requiresDocument: true,
    requiresLayer: true,
    destructive: false,
    handler: async ({ playDescriptors, context }) =>
      playDescriptors('Create Layer Mask', [
        {
          _obj: 'make',
          new: { _class: 'channel' },
          at: { _ref: 'channel', _enum: 'channel', _value: 'mask' },
          using: {
            _enum: 'userMaskEnabled',
            _value: context && context.hasSelection ? 'revealSelection' : 'revealAll',
          },
          _options: { dialogOptions: 'dontDisplay' },
        },
      ]),
  },
  {
    id: 'layer.applyMask',
    name: 'Apply Layer Mask',
    category: 'Layers',
    subcategory: 'MASK',
    description: 'Permanently bake the active layer mask into layer transparency.',
    keywords: ['mask', 'apply', 'bake', 'commit', 'layer mask'],
    aliases: ['apply mask', 'اعمال ماسک'],
    requiresDocument: true,
    requiresLayer: true,
    requiresSingleLayer: true,
    requiresPixelLayer: true,
    requiresUnlockedLayer: true,
    requiresLayerMask: true,
    destructive: true,
    nonDestructiveTip: 'Keeping the mask unapplied preserves non-destructive editing.',
    handler: async ({ executeModal }) =>
      executeModal('Apply Layer Mask', async ({ app, action }) => {
        const doc = app && app.activeDocument;
        if (!doc) throw new Error('No active document open.');
        const layers = Array.isArray(doc.activeLayers) ? doc.activeLayers : [];
        if (layers.length === 0) throw new Error('No active layer selected.');
        if (layers.length > 1) throw new Error('Select a single pixel layer to apply its mask.');
        const layer = layers[0];

        if (
          typeof layer.id === 'number' &&
          typeof doc.id === 'number' &&
          action &&
          typeof action.batchPlay === 'function'
        ) {
          const checkRes = await action.batchPlay(
            [
              {
                _obj: 'get',
                _target: [
                  { _ref: 'property', _property: 'hasUserMask' },
                  { _ref: 'layer', _id: layer.id },
                  { _ref: 'document', _id: doc.id },
                ],
              },
            ],
            { synchronousExecution: false }
          );
          if (
            Array.isArray(checkRes) &&
            checkRes[0] &&
            checkRes[0].hasUserMask === false
          ) {
            throw new Error('Active layer does not have a raster layer mask.');
          }
        }

        const result = await action.batchPlay(
          [
            {
              _obj: 'delete',
              _target: [{ _ref: 'channel', _enum: 'channel', _value: 'mask' }],
              apply: true,
              _options: { dialogOptions: 'dontDisplay' },
            },
          ],
          { synchronousExecution: false }
        );
        if (Array.isArray(result)) {
          const errEntry = result.find((r) => r && r._obj === 'error');
          if (errEntry) {
            const err = new Error(
              errEntry.message ||
                (typeof errEntry.result === 'number'
                  ? `Photoshop command failed (code ${errEntry.result}).`
                  : 'Photoshop command failed.')
            );
            if (typeof errEntry.result === 'number') err.code = errEntry.result;
            throw err;
          }
        }
        return result;
      }),
  },
];

module.exports = { layerCommands };
