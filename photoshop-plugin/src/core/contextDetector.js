// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Photoshop Document & Layer Context Detector.
 * Uses event-driven Photoshop notification listeners (no background polling).
 */
'use strict';

const { getPhotoshop, getUXP } = require('./psEnv.js');

const MASK_STATE = Object.freeze({
  UNKNOWN: 'UNKNOWN',
  PRESENT: 'PRESENT',
  ABSENT: 'ABSENT',
});

let _maskGeneration = 0;
const _maskCache = new Map();

function makeMaskCacheKey(docId, layerId) {
  if (typeof docId !== 'number' || typeof layerId !== 'number') return null;
  return `${docId}:${layerId}`;
}

function invalidateMaskCache() {
  _maskGeneration += 1;
  _maskCache.clear();
}

const DEFAULT_CONTEXT = Object.freeze({
  hasDocument: false,
  documentName: null,
  documentId: null,
  width: 0,
  height: 0,
  resolution: 0,
  colorMode: null,
  hasActiveLayer: false,
  selectedLayerCount: 0,
  layerName: null,
  layerKind: null,
  isPixelLayer: false,
  isSmartObject: false,
  isAdjustmentLayer: false,
  isTextLayer: false,
  isGroupLayer: false,
  isBackgroundLayer: false,
  isLocked: false,
  hasSelection: false,
  hasLayerMask: false,
  layerMaskState: MASK_STATE.ABSENT,
  photoshopVersion: null,
});

function normalizeLayerKind(kind) {
  if (!kind) return 'unknown';
  const raw = String(kind).toLowerCase();
  if (raw.includes('pixel') || raw === 'normal') return 'pixel';
  if (raw.includes('smartobject')) return 'smartObject';
  if (raw.includes('text')) return 'text';
  if (raw.includes('group')) return 'group';
  if (raw.includes('shape') || raw.includes('solidfill') || raw.includes('vector')) return 'shape';
  if (
    raw.includes('brightness') ||
    raw.includes('levels') ||
    raw.includes('curves') ||
    raw.includes('exposure') ||
    raw.includes('hue') ||
    raw.includes('colorbalance') ||
    raw.includes('blackandwhite') ||
    raw.includes('vibrance') ||
    raw.includes('photofilter') ||
    raw.includes('channelmixer') ||
    raw.includes('selectivecolor') ||
    raw.includes('gradientmap') ||
    raw.includes('invert') ||
    raw.includes('threshold') ||
    raw.includes('posterize') ||
    raw.includes('adjustment')
  ) {
    return 'adjustment';
  }
  return raw;
}

function getCurrentContext() {
  const ps = getPhotoshop();
  if (!ps || !ps.app) {
    return { ...DEFAULT_CONTEXT };
  }

  const app = ps.app;
  const uxp = getUXP();
  const photoshopVersion = app.version || (uxp && uxp.host && uxp.host.version) || null;
  const doc = app.activeDocument;

  if (!doc) {
    return {
      ...DEFAULT_CONTEXT,
      photoshopVersion,
    };
  }

  const activeLayers = Array.isArray(doc.activeLayers) ? doc.activeLayers : [];
  const layer = activeLayers.length > 0 ? activeLayers[0] : null;
  const layerKind = layer ? normalizeLayerKind(layer.kind) : null;

  let isLocked = false;
  if (layer) {
    isLocked = Boolean(
      layer.locked ||
      layer.allLocked ||
      layer.pixelsLocked ||
      layer.positionLocked
    );
  }

  let hasSelection = false;
  try {
    if (doc.selection && doc.selection.bounds) {
      const b = doc.selection.bounds;
      hasSelection = (b.right - b.left) > 0 && (b.bottom - b.top) > 0;
    }
  } catch (_) {
    hasSelection = false;
  }

  // Non-blocking mask state lookup (CTX-001):
  // Never calls synchronousExecution: true and never treats numeric layerMaskDensity
  // as conclusive proof of mask existence. Fails closed (UNKNOWN -> hasLayerMask: false)
  // until an explicit boolean layer.hasMask or async hasUserMask cache entry confirms PRESENT.
  let layerMaskState = MASK_STATE.ABSENT;
  let hasLayerMask = false;
  if (layer) {
    try {
      if (typeof layer.hasMask === 'boolean') {
        layerMaskState = layer.hasMask ? MASK_STATE.PRESENT : MASK_STATE.ABSENT;
        hasLayerMask = layer.hasMask;
      } else {
        const key = makeMaskCacheKey(doc.id, layer.id);
        if (key && _maskCache.has(key)) {
          layerMaskState = _maskCache.get(key);
          hasLayerMask = layerMaskState === MASK_STATE.PRESENT;
        } else {
          layerMaskState = MASK_STATE.UNKNOWN;
          hasLayerMask = false;
        }
      }
    } catch (_) {
      layerMaskState = MASK_STATE.UNKNOWN;
      hasLayerMask = false;
    }
  }

  let colorMode = null;
  try {
    colorMode = doc.mode ? String(doc.mode) : null;
  } catch (_) {
    colorMode = null;
  }

  return {
    hasDocument: true,
    documentName: doc.title || doc.name || 'Untitled',
    documentId: doc.id ?? null,
    width: Math.round(doc.width || 0),
    height: Math.round(doc.height || 0),
    resolution: Math.round(doc.resolution || 72),
    colorMode,
    hasActiveLayer: Boolean(layer),
    selectedLayerCount: activeLayers.length,
    layerName: layer ? layer.name : null,
    layerKind,
    isPixelLayer: layerKind === 'pixel',
    isSmartObject: layerKind === 'smartObject',
    isAdjustmentLayer: layerKind === 'adjustment',
    isTextLayer: layerKind === 'text',
    isGroupLayer: layerKind === 'group',
    isBackgroundLayer: Boolean(layer && layer.isBackgroundLayer),
    isLocked,
    hasSelection,
    hasLayerMask,
    layerMaskState,
    photoshopVersion,
  };
}

/**
 * Event-driven asynchronous mask state refresh using batchPlay ({ synchronousExecution: false }).
 * Validates generation and active document/layer identity on completion so delayed or
 * stale responses are discarded cleanly, and never produces unhandled promise rejections.
 */
async function refreshMaskStateAsync(options = {}) {
  const ps = options.ps || getPhotoshop();
  if (!ps || !ps.app || !ps.action || typeof ps.action.batchPlay !== 'function') {
    return { stale: false, state: MASK_STATE.UNKNOWN };
  }

  const doc = ps.app.activeDocument;
  const activeLayers = doc && Array.isArray(doc.activeLayers) ? doc.activeLayers : [];
  const layer = activeLayers.length > 0 ? activeLayers[0] : null;
  const docId = options.documentId !== undefined ? options.documentId : (doc ? doc.id : null);
  const layerId = options.layerId !== undefined ? options.layerId : (layer ? layer.id : null);
  const key = makeMaskCacheKey(docId, layerId);

  if (!key) {
    return { stale: false, state: MASK_STATE.UNKNOWN };
  }

  const generation = ++_maskGeneration;

  try {
    const res = await ps.action.batchPlay(
      [
        {
          _obj: 'get',
          _target: [
            { _ref: 'property', _property: 'hasUserMask' },
            { _ref: 'layer', _id: layerId },
            { _ref: 'document', _id: docId },
          ],
        },
      ],
      { synchronousExecution: false }
    );

    const liveDoc = ps.app.activeDocument;
    const liveLayers = liveDoc && Array.isArray(liveDoc.activeLayers) ? liveDoc.activeLayers : [];
    const liveLayer = liveLayers.length > 0 ? liveLayers[0] : null;
    const stillSameTarget = Boolean(
      generation === _maskGeneration &&
      liveDoc &&
      liveDoc.id === docId &&
      liveLayer &&
      liveLayer.id === layerId
    );

    if (!stillSameTarget) {
      return { stale: true, state: MASK_STATE.UNKNOWN };
    }

    if (Array.isArray(res) && res[0] && typeof res[0].hasUserMask === 'boolean') {
      const nextState = res[0].hasUserMask ? MASK_STATE.PRESENT : MASK_STATE.ABSENT;
      _maskCache.set(key, nextState);
      return { stale: false, state: nextState, documentId: docId, layerId };
    }

    return { stale: false, state: MASK_STATE.UNKNOWN, documentId: docId, layerId };
  } catch (_) {
    return { stale: false, state: MASK_STATE.UNKNOWN, documentId: docId, layerId };
  }
}

/**
 * Evaluates whether a command can execute in the given Photoshop context.
 * Returns { allowed: boolean, reason?: string, suggestion?: string }
 */
function evaluateCommandAvailability(command, context) {
  if (!command) {
    return { allowed: false, reason: 'Unknown command.' };
  }
  if (command.available === false) {
    return {
      allowed: false,
      reason: command.unavailableReason || 'Not supported in this Photoshop version.',
    };
  }
  if (typeof command.handler !== 'function') {
    return { allowed: false, reason: 'Command handler is not implemented.' };
  }

  const ctx = context || DEFAULT_CONTEXT;

  if (command.requiresDocument && !ctx.hasDocument) {
    return {
      allowed: false,
      reason: 'Requires an open document.',
      suggestion: 'Open or create a document first.',
    };
  }

  if (command.requiresLayer && !ctx.hasActiveLayer) {
    return {
      allowed: false,
      reason: 'No active layer selected.',
      suggestion: 'Select a layer in the Layers panel.',
    };
  }

  if (command.requiresMultipleLayers && ctx.selectedLayerCount < 2) {
    return {
      allowed: false,
      reason: 'Select at least 2 layers.',
      suggestion: 'Hold Ctrl/Shift to select multiple layers.',
    };
  }

  if (command.requiresSingleLayer && ctx.selectedLayerCount > 1) {
    return {
      allowed: false,
      reason: 'Select a single layer to run this command.',
      suggestion: 'Select only one layer in the Layers panel.',
    };
  }

  if (command.requiresUnlockedLayer && ctx.isLocked) {
    return {
      allowed: false,
      reason: `Layer "${ctx.layerName || 'Active Layer'}" is locked.`,
      suggestion: 'Unlock the layer or duplicate it before running this command.',
    };
  }

  if (command.requiresPixelOrSmartObject && ctx.hasActiveLayer) {
    if (!ctx.isPixelLayer && !ctx.isSmartObject) {
      return {
        allowed: false,
        reason: `Requires a pixel layer or Smart Object (current: ${ctx.layerKind || 'unsupported'}).`,
        suggestion: 'Convert the layer to a Smart Object or rasterize it first.',
      };
    }
  }

  if (command.requiresPixelLayer && ctx.hasActiveLayer && !ctx.isPixelLayer) {
    return {
      allowed: false,
      reason: `Requires a pixel layer (current: ${ctx.layerKind || 'unsupported'}).`,
      suggestion: 'Rasterize the layer or select a pixel layer.',
    };
  }

  if (command.requiresSelection && !ctx.hasSelection) {
    return {
      allowed: false,
      reason: 'Requires an active selection.',
      suggestion: 'Create a selection first (e.g. Select All or Select Subject).',
    };
  }

  if (command.requiresGroupLayer && !ctx.isGroupLayer) {
    return {
      allowed: false,
      reason: 'Active layer is not a layer group.',
      suggestion: 'Select a layer group in the Layers panel.',
    };
  }

  if (command.requiresLayerMask && !ctx.hasLayerMask) {
    if (ctx.layerMaskState === MASK_STATE.UNKNOWN) {
      return {
        allowed: false,
        reason: 'Layer mask status has not been confirmed yet.',
        suggestion: 'Select a pixel layer with a layer mask and wait a moment.',
      };
    }
    return {
      allowed: false,
      reason: 'Active layer does not have a layer mask.',
      suggestion: 'Create a layer mask first.',
    };
  }

  if (command.unsupportedColorModes && ctx.colorMode) {
    const modeLower = ctx.colorMode.toLowerCase();
    for (const bad of command.unsupportedColorModes) {
      if (modeLower.includes(bad.toLowerCase())) {
        return {
          allowed: false,
          reason: `Not supported in ${ctx.colorMode} color mode.`,
          suggestion: 'Convert document to RGB Color (8-bit or 16-bit).',
        };
      }
    }
  }

  return { allowed: true };
}

/**
 * Subscribes to Photoshop document/layer/selection change events.
 * Returns an unsubscribe cleanup function.
 */
function subscribeContextChanges(onChange) {
  const ps = getPhotoshop();
  if (!ps || !ps.action || typeof ps.action.addNotificationListener !== 'function') {
    return () => {};
  }

  const events = [
    'open',
    'close',
    'make',
    'delete',
    'select',
    'set',
    'move',
    'duplicate',
    'groupEvent',
    'ungroupLayersEvent',
    'mergeLayersNew',
    'mergeVisible',
    'flattenImage',
    'canvasSize',
    'imageSize',
    'crop',
    'undoEvent',
    'redoEvent',
    'hostFocusChanged',
  ];

  let timer = null;
  let disposed = false;
  const listener = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (disposed) return;
      invalidateMaskCache();
      const immediateCtx = getCurrentContext();
      onChange(immediateCtx);
      if (immediateCtx.hasDocument && immediateCtx.hasActiveLayer && immediateCtx.layerMaskState === MASK_STATE.UNKNOWN) {
        refreshMaskStateAsync()
          .then((res) => {
            if (!disposed && res && !res.stale && res.state !== MASK_STATE.UNKNOWN) {
              onChange(getCurrentContext());
            }
          })
          .catch(() => {});
      }
    }, 60);
  };

  try {
    ps.action.addNotificationListener(events, listener);
  } catch (err) {
    console.warn('[ZAU Context] Could not attach notification listener:', err);
  }

  return () => {
    disposed = true;
    if (timer) clearTimeout(timer);
    invalidateMaskCache();
    try {
      if (ps.action && typeof ps.action.removeNotificationListener === 'function') {
        ps.action.removeNotificationListener(events, listener);
      }
    } catch (_) {
      // Ignore cleanup errors on shutdown
    }
  };
}

module.exports = {
  MASK_STATE,
  DEFAULT_CONTEXT,
  normalizeLayerKind,
  getCurrentContext,
  refreshMaskStateAsync,
  invalidateMaskCache,
  evaluateCommandAvailability,
  subscribeContextChanges,
};
