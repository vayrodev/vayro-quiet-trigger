// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Category F: Document & Canvas Operations
 */
'use strict';

function isValidDocumentId(id) {
  return typeof id === 'number' && Number.isInteger(id) && id > 0;
}

/**
 * Validates active document identity inside executeAsModal before any canvas mutation.
 * Never falls back to ordinal:first or ordinal:targetEnum when identity is uncertain.
 */
function requireVerifiedActiveDocument(app, expectedDocId) {
  const doc = app && app.activeDocument;
  if (!doc) {
    throw new Error('Target document was closed before execution.');
  }
  if (!isValidDocumentId(doc.id)) {
    throw new Error(
      'Unable to verify active document identity (missing or invalid document ID). Please refocus the target document and try again.'
    );
  }
  if (expectedDocId !== null && doc.id !== expectedDocId) {
    throw new Error(
      `Active document changed before execution (expected document ID ${expectedDocId}, found ${doc.id}).`
    );
  }
  return doc;
}

/**
 * Flips the intended active document canvas safely inside executeAsModal.
 * Requires a valid numeric document ID captured before execution and revalidated
 * inside the modal boundary so multi-document sessions never target an uncertain document.
 */
async function flipActiveCanvas({ executeModal, context }, orientation, commandLabel) {
  const hasExplicitContextDocId = Boolean(context && 'documentId' in context);
  const rawContextId = hasExplicitContextDocId ? context.documentId : null;
  if (hasExplicitContextDocId && !isValidDocumentId(rawContextId)) {
    throw new Error(
      'Unable to verify intended document identity (missing or invalid document ID). Please refocus the target document and try again.'
    );
  }
  const expectedDocId = isValidDocumentId(rawContextId) ? rawContextId : null;

  return executeModal(commandLabel, async ({ app, action }) => {
    const doc = requireVerifiedActiveDocument(app, expectedDocId);
    const targetRef = { _ref: 'document', _id: doc.id };

    const result = await action.batchPlay(
      [
        {
          _obj: 'flip',
          _target: [targetRef],
          axis: { _enum: 'orientation', _value: orientation },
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
        if (typeof errEntry.result === 'number') {
          err.code = errEntry.result;
        }
        throw err;
      }
    }
    return result;
  });
}

const documentCommands = [
  {
    id: 'doc.new',
    name: 'New Document',
    category: 'Document',
    subcategory: 'FILE',
    description: 'Open Photoshop New Document dialog.',
    keywords: ['new', 'document', 'file', 'create', 'canvas'],
    aliases: ['ctrl+n', 'سند جدید'],
    requiresDocument: false,
    requiresLayer: false,
    destructive: false,
    handler: async ({ performMenuCommand }) => performMenuCommand(10, 'New Document'),
  },
  {
    id: 'doc.imageSize',
    name: 'Image Size',
    category: 'Document',
    subcategory: 'SIZE',
    description: 'Open Image Size dialog to inspect or resample pixel dimensions and DPI.',
    keywords: ['image', 'size', 'resize', 'resolution', 'dpi', 'dimensions', 'scale'],
    aliases: ['resize', 'اندازه تصویر'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: false,
    handler: async ({ performMenuCommand }) => performMenuCommand(1030, 'Image Size'),
  },
  {
    id: 'doc.canvasSize',
    name: 'Canvas Size',
    category: 'Document',
    subcategory: 'SIZE',
    description: 'Open Canvas Size dialog to expand or trim canvas bounds.',
    keywords: ['canvas', 'size', 'bounds', 'extend', 'pad', 'crop'],
    aliases: ['اندازه بوم'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: false,
    handler: async ({ performMenuCommand }) => performMenuCommand(1031, 'Canvas Size'),
  },
  {
    id: 'doc.cropToSelection',
    name: 'Crop Canvas to Selection',
    category: 'Document',
    subcategory: 'CANVAS',
    description: 'Crop the document to the bounding box of the current selection.',
    keywords: ['crop', 'trim', 'cut', 'canvas', 'selection'],
    aliases: ['canvas crop', 'برش بوم'],
    requiresDocument: true,
    requiresLayer: false,
    requiresSelection: true,
    destructive: true,
    nonDestructiveTip: 'You can undo with Ctrl+Z or use the Crop Tool with "Delete Cropped Pixels" unchecked.',
    handler: async ({ playDescriptors }) =>
      playDescriptors('Crop Canvas to Selection', [
        {
          _obj: 'crop',
          delete: false,
          _options: { dialogOptions: 'dontDisplay' },
        },
      ]),
  },
  {
    id: 'doc.rotate90CW',
    name: 'Rotate Canvas 90° Clockwise',
    category: 'Document',
    subcategory: 'ROTATE',
    description: 'Rotate the entire canvas 90 degrees clockwise.',
    keywords: ['rotate', 'canvas', '90', 'clockwise', 'cw', 'turn'],
    aliases: ['rotate canvas', 'چرخش بوم'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: false,
    handler: async ({ executeModal, context }) => {
      const expectedDocId = context && isValidDocumentId(context.documentId) ? context.documentId : null;
      return executeModal('Rotate Canvas 90° CW', async ({ app }) => {
        const doc = requireVerifiedActiveDocument(app, expectedDocId);
        await doc.rotate(90);
      });
    },
  },
  {
    id: 'doc.rotate90CCW',
    name: 'Rotate Canvas 90° Counter-Clockwise',
    category: 'Document',
    subcategory: 'ROTATE',
    description: 'Rotate the entire canvas 90 degrees counter-clockwise.',
    keywords: ['rotate', 'canvas', '90', 'ccw', 'counter', 'left'],
    aliases: ['rotate left', 'چرخش چپ'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: false,
    handler: async ({ executeModal, context }) => {
      const expectedDocId = context && isValidDocumentId(context.documentId) ? context.documentId : null;
      return executeModal('Rotate Canvas 90° CCW', async ({ app }) => {
        const doc = requireVerifiedActiveDocument(app, expectedDocId);
        await doc.rotate(-90);
      });
    },
  },
  {
    id: 'doc.flipHorizontal',
    name: 'Flip Canvas Horizontal',
    category: 'Document',
    subcategory: 'TRANSFORM',
    description: 'Mirror the entire document horizontally.',
    keywords: ['flip', 'horizontal', 'mirror', 'canvas'],
    aliases: ['mirror', 'قرینه افقی'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: false,
    handler: async (helpers) =>
      flipActiveCanvas(helpers, 'horizontal', 'Flip Canvas Horizontal'),
  },
  {
    id: 'doc.flipVertical',
    name: 'Flip Canvas Vertical',
    category: 'Document',
    subcategory: 'TRANSFORM',
    description: 'Flip the entire document vertically (upside down).',
    keywords: ['flip', 'vertical', 'invert', 'canvas'],
    aliases: ['قرینه عمودی'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: false,
    handler: async (helpers) =>
      flipActiveCanvas(helpers, 'vertical', 'Flip Canvas Vertical'),
  },
  {
    id: 'doc.newGuideLayout',
    name: 'New Guide Layout',
    category: 'Document',
    subcategory: 'GUIDES',
    description: 'Open New Guide Layout dialog for columns, rows, and margins.',
    keywords: ['guides', 'guide', 'layout', 'columns', 'margins', 'grid'],
    aliases: ['guides', 'خطوط راهنما'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: false,
    handler: async ({ performMenuCommand }) => performMenuCommand(5614, 'New Guide Layout'),
  },
  {
    id: 'doc.toggleGrid',
    name: 'Show / Hide Grid',
    category: 'Document',
    subcategory: 'GUIDES',
    description: 'Toggle the document alignment grid overlay.',
    keywords: ['grid', 'show', 'hide', 'toggle', 'guides'],
    aliases: ['شبکه', 'گرید'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: false,
    handler: async ({ playMenuItem }) =>
      playMenuItem('toggleGrid', 'Toggle Grid'),
  },
  {
    id: 'doc.info',
    name: 'Document Information',
    category: 'Document',
    subcategory: 'INFO',
    description: 'Display active document dimensions, DPI, color mode, and layer summary.',
    keywords: ['document', 'info', 'information', 'dimensions', 'dpi', 'metadata', 'status'],
    aliases: ['doc info', 'اطلاعات سند'],
    requiresDocument: true,
    requiresLayer: false,
    destructive: false,
    handler: async ({ context }) => ({
      infoMessage: `${context.documentName} — ${context.width}×${context.height} px @ ${context.resolution} DPI (${context.colorMode || 'Unknown'}) · Layer: ${context.layerName || 'None'}`,
    }),
  },
];

module.exports = { documentCommands };
