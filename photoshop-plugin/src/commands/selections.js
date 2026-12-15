// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Category E: Selection Operations
 */
'use strict';

const { resolveAndValidateLiveTarget, withSingleHistory } = require('../core/targetOperations.js');

const selectionCommands = [
  {
    id: 'selection.selectAll',
    name: 'Select All',
    category: 'Selections',
    subcategory: 'BASIC',
    description: 'Select the entire canvas.',
    keywords: ['select', 'all', 'selection', 'canvas'],
    aliases: ['ctrl+a', 'انتخاب همه'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: false,
    handler: async ({ executeModal }) =>
      executeModal('Select All', async ({ app }) => {
        const doc = app && app.activeDocument;
        if (!doc || !doc.selection) throw new Error('No active document selection available.');
        await doc.selection.selectAll();
      }),
  },
  {
    id: 'selection.deselect',
    name: 'Deselect',
    category: 'Selections',
    subcategory: 'BASIC',
    description: 'Clear the current active selection.',
    keywords: ['deselect', 'clear', 'none', 'selection'],
    aliases: ['ctrl+d', 'لغو انتخاب'],
    requiresDocument: true,
    requiresLayer: false,
    requiresSelection: true,
    destructive: false,
    handler: async ({ executeModal }) =>
      executeModal('Deselect', async ({ app }) => {
        const doc = app && app.activeDocument;
        if (!doc || !doc.selection) throw new Error('No active document selection available.');
        await doc.selection.deselect();
      }),
  },
  {
    id: 'selection.reselect',
    name: 'Reselect',
    category: 'Selections',
    subcategory: 'BASIC',
    description: 'Restore the most recently cleared selection.',
    keywords: ['reselect', 'restore', 'previous', 'selection'],
    aliases: ['انتخاب مجدد'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: false,
    handler: async ({ playDescriptors }) =>
      playDescriptors('Reselect', [
        {
          _obj: 'set',
          _target: [{ _ref: 'channel', _property: 'selection' }],
          to: { _enum: 'ordinal', _value: 'previous' },
          _options: { dialogOptions: 'dontDisplay' },
        },
      ]),
  },
  {
    id: 'selection.inverse',
    name: 'Inverse Selection',
    category: 'Selections',
    subcategory: 'MODIFY',
    description: 'Invert the active selection to select unselected areas.',
    keywords: ['inverse', 'invert', 'flip', 'selection'],
    aliases: ['invert selection', 'معکوس انتخاب'],
    requiresDocument: true,
    requiresLayer: false,
    requiresSelection: true,
    destructive: false,
    handler: async ({ executeModal }) =>
      executeModal('Inverse Selection', async ({ app }) => {
        const doc = app && app.activeDocument;
        if (!doc || !doc.selection) throw new Error('No active document selection available.');
        await doc.selection.inverse();
      }),
  },
  {
    id: 'selection.feather',
    name: 'Feather Selection',
    category: 'Selections',
    subcategory: 'MODIFY',
    description: 'Soften selection edges using Photoshop Feather dialog.',
    keywords: ['feather', 'soften', 'edge', 'blur', 'selection', 'modify'],
    aliases: ['modify selection', 'فدر', 'نرم کردن انتخاب'],
    requiresDocument: true,
    requiresLayer: false,
    requiresSelection: true,
    destructive: false,
    handler: async ({ performMenuCommand, executeModal, typedArgs, target }) => {
      if (!typedArgs || typeof typedArgs.value !== 'number') {
        return performMenuCommand(1036, 'Feather Selection');
      }
      if (target && typeof target.layerId === 'number') {
        throw new Error('Feather Selection operates on the active selection, not a specific layer.');
      }
      const radius = typedArgs.value;
      if (!Number.isInteger(radius) || radius < 1 || radius > 1000) {
        throw new Error('Feather radius must be an integer between 1 and 1000 px.');
      }
      return executeModal(`Feather Selection (${radius}px)`, async ({ app, action, executionContext }) => {
        const check = resolveAndValidateLiveTarget(app, target, { requiresLayer: false });
        if (!check.ok) {
          const err = new Error(check.error);
          err.code = check.code;
          err.stale = Boolean(check.stale);
          throw err;
        }
        const doc = check.doc;
        let hasSel = false;
        try {
          if (doc.selection && doc.selection.bounds) {
            const b = doc.selection.bounds;
            hasSel = (b.right - b.left) > 0 && (b.bottom - b.top) > 0;
          }
        } catch (_) {
          hasSel = false;
        }
        if (!hasSel) {
          throw new Error('Requires an active selection.');
        }

        return withSingleHistory(executionContext, doc.id, `Feather Selection (${radius}px)`, async () => {
          if (doc.selection && typeof doc.selection.feather === 'function') {
            await doc.selection.feather(radius);
          } else if (action && typeof action.batchPlay === 'function') {
            const res = await action.batchPlay(
              [
                {
                  _obj: 'feather',
                  radius: { _unit: 'pixelsUnit', _value: radius },
                  selectionModifyEffectAtCanvasBounds: false,
                  _options: { dialogOptions: 'dontDisplay' },
                },
              ],
              { synchronousExecution: false }
            );
            if (Array.isArray(res)) {
              const errEntry = res.find((r) => r && r._obj === 'error');
              if (errEntry) {
                const err = new Error(errEntry.message || 'Feather Selection failed in Photoshop.');
                if (typeof errEntry.result === 'number') err.code = errEntry.result;
                throw err;
              }
            }
          } else {
            throw new Error('Typed Feather Selection requires Photoshop 25+ or batchPlay support.');
          }
          return { value: radius, unit: 'px' };
        });
      });
    },
  },
  {
    id: 'selection.expand',
    name: 'Expand Selection',
    category: 'Selections',
    subcategory: 'MODIFY',
    description: 'Grow the active selection outward by a pixel amount.',
    keywords: ['expand', 'grow', 'enlarge', 'selection', 'modify'],
    aliases: ['گسترش انتخاب'],
    requiresDocument: true,
    requiresLayer: false,
    requiresSelection: true,
    destructive: false,
    handler: async ({ performMenuCommand }) => performMenuCommand(1109, 'Expand Selection'),
  },
  {
    id: 'selection.contract',
    name: 'Contract Selection',
    category: 'Selections',
    subcategory: 'MODIFY',
    description: 'Shrink the active selection inward by a pixel amount.',
    keywords: ['contract', 'shrink', 'reduce', 'selection', 'modify'],
    aliases: ['کوچک کردن انتخاب'],
    requiresDocument: true,
    requiresLayer: false,
    requiresSelection: true,
    destructive: false,
    handler: async ({ performMenuCommand }) => performMenuCommand(1110, 'Contract Selection'),
  },
  {
    id: 'selection.smooth',
    name: 'Modify Selection — Smooth',
    category: 'Selections',
    subcategory: 'MODIFY',
    description: 'Smooth jagged selection corners using a sample radius.',
    keywords: ['smooth', 'modify', 'selection', 'round', 'edge'],
    aliases: ['modify selection', 'نرم کردن لبه'],
    requiresDocument: true,
    requiresLayer: false,
    requiresSelection: true,
    destructive: false,
    handler: async ({ performMenuCommand }) => performMenuCommand(1108, 'Smooth Selection'),
  },
  {
    id: 'selection.selectSubject',
    name: 'Select Subject',
    category: 'Selections',
    subcategory: 'AI',
    description: 'Automatically detect and select the primary subject using Adobe Sensei.',
    keywords: ['select', 'subject', 'ai', 'auto', 'person', 'cutout'],
    aliases: ['subject', 'انتخاب سوژه'],
    requiresDocument: true,
    requiresLayer: true,
    destructive: false,
    handler: async ({ playDescriptors }) =>
      playDescriptors(
        'Select Subject',
        [
          {
            _obj: 'autoCutout',
            sampleAllLayers: false,
            _options: { dialogOptions: 'dontDisplay' },
          },
        ],
        { interactive: true }
      ),
  },
  {
    id: 'selection.removeBackground',
    name: 'Remove Background',
    category: 'Selections',
    subcategory: 'AI',
    description: 'Detect the main subject and mask out the background non-destructively (PS 24+).',
    keywords: ['remove', 'background', 'cutout', 'mask', 'ai', 'transparent'],
    aliases: ['bg remove', 'حذف پس زمینه'],
    requiresDocument: true,
    requiresLayer: true,
    requiresUnlockedLayer: true,
    destructive: false,
    handler: async ({ playDescriptors }) =>
      playDescriptors(
        'Remove Background',
        [
          {
            _obj: 'removeBackground',
            _options: { dialogOptions: 'dontDisplay' },
          },
        ],
        { interactive: true }
      ),
  },
];

module.exports = { selectionCommands };
