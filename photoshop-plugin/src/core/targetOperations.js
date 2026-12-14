// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Safe Modal Target Resolution & Single-Undo History Helpers
 *
 * Guarantees:
 * - Always re-validates document ID and layer ID inside core.executeAsModal().
 * - Never falls back to first document or currently active layer when an explicit ID fails.
 * - Never auto-unlocks, auto-rasterizes, flattens, converts to Smart Object, or unhides layers.
 * - Wraps compound edits in a single document-scoped history entry with rollback on failure.
 */
'use strict';

const { normalizeLayerKind } = require('./contextDetector.js');
const { TargetIndex } = require('./targetIndex.js');

function isValidId(val) {
  return typeof val === 'number' && Number.isInteger(val) && val > 0;
}

/**
 * Resolves and validates a live Photoshop document and (optional) layer inside executeAsModal.
 */
function resolveAndValidateLiveTarget(app, target = null, requirements = {}) {
  if (!app) {
    return {
      ok: false,
      code: 'NO_APP',
      error: 'Photoshop application API is unavailable.',
      errorFa: 'رابط فتوشاپ در دسترس نیست.',
    };
  }

  const doc = app.activeDocument;
  if (!doc) {
    return {
      ok: false,
      code: 'NO_DOCUMENT',
      error: 'No active document is open.',
      errorFa: 'هیچ سند فعالی باز نیست.',
    };
  }

  if (target && isValidId(target.documentId) && doc.id !== target.documentId) {
    return {
      ok: false,
      stale: true,
      code: 'DOCUMENT_CHANGED',
      error: 'Active document changed before execution. Please refresh and select the target again.',
      errorFa: 'سند تغییر کرده است. دوباره هدف را انتخاب کن.',
    };
  }

  // Color mode check
  if (Array.isArray(requirements.unsupportedColorModes) && doc.mode) {
    const modeLow = String(doc.mode).toLowerCase();
    for (const bad of requirements.unsupportedColorModes) {
      if (modeLow.includes(String(bad).toLowerCase())) {
        return {
          ok: false,
          code: 'UNSUPPORTED_COLOR_MODE',
          error: `Not supported in ${doc.mode} color mode.`,
          errorFa: `در حالت رنگی ${doc.mode} پشتیبانی نمی‌شود.`,
        };
      }
    }
  }

  if (requirements.requiresLayer === false) {
    return { ok: true, doc, layer: null };
  }

  let layer = null;
  if (target && isValidId(target.layerId)) {
    // Explicit target: MUST match exact layer ID inside active document. Never fall back!
    layer = TargetIndex.findLiveLayerById(doc.layers, target.layerId);
    if (!layer) {
      return {
        ok: false,
        stale: true,
        code: 'TARGET_NOT_FOUND',
        error: 'Target layer was deleted or moved. Refresh and choose the layer again.',
        errorFa: 'لایه هدف حذف یا جابه‌جا شده است. لیست را به‌روزرسانی و دوباره انتخاب کن.',
      };
    }
    if (
      typeof target.expectedName === 'string' &&
      target.expectedName.length > 0 &&
      layer.name !== target.expectedName
    ) {
      return {
        ok: false,
        stale: true,
        code: 'TARGET_RENAMED',
        error: `Target layer was renamed ("${target.expectedName}" -> "${layer.name}"). Refresh and re-select.`,
        errorFa: 'نام لایه هدف تغییر کرده است. دوباره هدف را انتخاب کن.',
      };
    }
  } else {
    const activeLayers = Array.isArray(doc.activeLayers) ? doc.activeLayers : [];
    if (activeLayers.length === 0) {
      return {
        ok: false,
        code: 'NO_ACTIVE_LAYER',
        error: 'No active layer selected.',
        errorFa: 'هیچ لایه فعالی انتخاب نشده است.',
      };
    }
    layer = activeLayers[0];
  }

  const isLocked = Boolean(
    layer.locked ||
    layer.allLocked ||
    layer.pixelsLocked ||
    layer.positionLocked
  );
  if (requirements.requiresUnlockedLayer && isLocked) {
    return {
      ok: false,
      code: 'LAYER_LOCKED',
      error: `Layer "${layer.name}" is locked. Unlock it manually first.`,
      errorFa: `لایه «${layer.name}» قفل است. ابتدا قفل آن را باز کنید.`,
    };
  }

  const kind = normalizeLayerKind(layer.kind);
  if (Array.isArray(requirements.allowedLayerKinds) && requirements.allowedLayerKinds.length > 0) {
    if (!requirements.allowedLayerKinds.includes(kind)) {
      return {
        ok: false,
        code: 'UNSUPPORTED_LAYER_KIND',
        error: `Layer "${layer.name}" (${kind}) does not support this operation.`,
        errorFa: `لایه «${layer.name}» از نوع ${kind} است و این دستور روی آن قابل اجرا نیست.`,
      };
    }
  }

  return { ok: true, doc, layer, kind };
}

/**
 * Executes a compound document mutation inside a single suspended Photoshop history state.
 * Rolls back cleanly on error or cancellation when hostControl.suspendHistory is available.
 */
async function withSingleHistory(executionContext, docId, historyName, fn) {
  const hostControl = executionContext && executionContext.hostControl;
  const canSuspend = Boolean(
    hostControl &&
    typeof hostControl.suspendHistory === 'function' &&
    typeof hostControl.resumeHistory === 'function' &&
    isValidId(docId)
  );

  if (!canSuspend) {
    return fn();
  }

  let suspensionId = null;
  try {
    suspensionId = await hostControl.suspendHistory({
      documentID: docId,
      name: historyName || 'Quiet Trigger Command',
    });
    const result = await fn();
    await hostControl.resumeHistory(suspensionId, true);
    suspensionId = null;
    return result;
  } catch (err) {
    if (suspensionId !== null) {
      try {
        await hostControl.resumeHistory(suspensionId, false);
      } catch (_) {
        // Ignore rollback cleanup errors
      }
    }
    throw err;
  }
}

/**
 * Selects a specific layer by ID in the active document inside executeAsModal.
 */
async function selectLayerById(executeModal, documentId, layerId) {
  if (!isValidId(documentId) || !isValidId(layerId)) {
    throw new Error('Invalid document or layer ID for selection.');
  }
  return executeModal('Select Layer', async ({ app, action }) => {
    const check = resolveAndValidateLiveTarget(app, { documentId, layerId }, { requiresLayer: true });
    if (!check.ok) {
      const err = new Error(check.error);
      err.code = check.code;
      err.stale = Boolean(check.stale);
      throw err;
    }
    if (action && typeof action.batchPlay === 'function') {
      await action.batchPlay(
        [
          {
            _obj: 'select',
            _target: [{ _ref: 'layer', _id: layerId }],
            makeVisible: false, // NEVER auto-unhide hidden layers!
            _options: { dialogOptions: 'dontDisplay' },
          },
        ],
        { synchronousExecution: false }
      );
    } else if (typeof check.layer.selected === 'boolean') {
      check.layer.selected = true;
    }
    return { documentId, layerId, layerName: check.layer.name };
  });
}

/**
 * Activates an already-open document by ID inside executeAsModal.
 */
async function activateDocumentById(executeModal, documentId) {
  if (!isValidId(documentId)) {
    throw new Error('Invalid document ID.');
  }
  return executeModal('Switch Document', async ({ app }) => {
    const docs = app && app.documents;
    if (!docs || typeof docs.length !== 'number') {
      throw new Error('No open documents available.');
    }
    let found = null;
    for (let i = 0; i < docs.length; i++) {
      if (docs[i] && docs[i].id === documentId) {
        found = docs[i];
        break;
      }
    }
    if (!found) {
      const err = new Error('Selected document is no longer open.');
      err.code = 'DOCUMENT_NOT_FOUND';
      err.stale = true;
      throw err;
    }
    app.activeDocument = found;
    return { documentId: found.id, documentName: found.title || found.name || 'Untitled' };
  });
}

module.exports = {
  isValidId,
  resolveAndValidateLiveTarget,
  withSingleHistory,
  selectLayerById,
  activateDocumentById,
};
