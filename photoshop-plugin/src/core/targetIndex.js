// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Lazy Active-Document Layer Index & Open Documents List
 *
 * - Never populates at startup; builds lazily on first @ / # query or explicit refresh.
 * - Uses Photoshop DOM traversal (and optional multiGet batchPlay property fetch when available).
 * - Fetches only necessary metadata (no pixels, no persisted live IDs).
 * - Invalidates on document/layer mutations and rejects out-of-order async responses
 *   using monotonic generation + documentId checks.
 */
'use strict';

const { getPhotoshop } = require('./psEnv.js');
const { normalizeLayerKind } = require('./contextDetector.js');
const { normalizeText } = require('../search/persianAliases.js');
const { fuzzySubsequenceScore } = require('../search/searchEngine.js');

function safeLayerOpacity(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.round(raw * 10) / 10;
  }
  return null;
}

function safeLayerLocked(layer) {
  if (!layer) return false;
  return Boolean(
    layer.locked ||
    layer.allLocked ||
    layer.pixelsLocked ||
    layer.positionLocked
  );
}

/**
 * Recursively flattens a Photoshop document's layer tree into lightweight metadata records.
 */
function flattenDomLayers(layers, docId, docName, parentPath = [], out = [], counter = { idx: 0 }) {
  if (!layers || typeof layers.length !== 'number') return out;
  for (let i = 0; i < layers.length; i++) {
    const lyr = layers[i];
    if (!lyr) continue;
    const name = typeof lyr.name === 'string' ? lyr.name : `Layer ${counter.idx + 1}`;
    const path = [...parentPath, name];
    const kind = normalizeLayerKind(lyr.kind);
    const id = typeof lyr.id === 'number' ? lyr.id : null;
    const posIdx = ++counter.idx;

    out.push({
      id,
      name,
      nameNorm: normalizeText(name),
      kind,
      path,
      pathDisplay: path.join(' / '),
      pathNorm: normalizeText(path.join(' ')),
      documentId: docId,
      documentName: docName,
      visible: typeof lyr.visible === 'boolean' ? lyr.visible : true,
      locked: safeLayerLocked(lyr),
      opacity: safeLayerOpacity(lyr.opacity),
      fillOpacity: safeLayerOpacity(lyr.fillOpacity),
      isBackgroundLayer: Boolean(lyr.isBackgroundLayer),
      positionIndex: posIdx,
    });

    // Recurse into Layer Group children
    if (lyr.layers && typeof lyr.layers.length === 'number' && lyr.layers.length > 0) {
      flattenDomLayers(lyr.layers, docId, docName, path, out, counter);
    }
  }
  return out;
}

/**
 * Optional grouped property read via batchPlay multiGet for opacity/fillOpacity/visible
 * on large documents where DOM property reads might be slower.
 */
async function tryMultiGetLayerProps(ps, docId, layerIds) {
  if (
    !ps ||
    !ps.action ||
    typeof ps.action.batchPlay !== 'function' ||
    !Array.isArray(layerIds) ||
    layerIds.length === 0
  ) {
    return null;
  }
  try {
    const res = await ps.action.batchPlay(
      [
        {
          _obj: 'multiGet',
          _target: { _ref: 'document', _id: docId },
          extendedReference: [
            ['name', 'layerID', 'opacity', 'fillOpacity', 'visible', 'layerLocking'],
            { _obj: 'layer', index: 1, count: -1 },
          ],
        },
      ],
      { synchronousExecution: false }
    );
    if (Array.isArray(res) && res[0] && Array.isArray(res[0].list)) {
      const byId = new Map();
      for (const item of res[0].list) {
        if (item && typeof item.layerID === 'number') {
          byId.set(item.layerID, {
            opacity: typeof item.opacity === 'number' ? Math.round((item.opacity / 255) * 100) : null,
            fillOpacity: typeof item.fillOpacity === 'number' ? Math.round((item.fillOpacity / 255) * 100) : null,
            visible: typeof item.visible === 'boolean' ? item.visible : undefined,
          });
        }
      }
      return byId;
    }
  } catch (_) {
    // Graceful fallback to DOM values
  }
  return null;
}

class TargetIndex {
  constructor(options = {}) {
    this._psProvider = typeof options.getPhotoshop === 'function' ? options.getPhotoshop : getPhotoshop;
    this._generation = 0;
    this._contextRevision = 0;
    this._layerCache = null; // { documentId, documentName, generation, revision, builtAtMs, layers: [] }
    this._stale = true;
    this._inFlightBuild = null;
  }

  getContextRevision() {
    return this._contextRevision;
  }

  isStale() {
    return this._stale;
  }

  invalidate() {
    this._generation += 1;
    this._contextRevision += 1;
    this._stale = true;
    this._layerCache = null;
    this._inFlightBuild = null;
  }

  /**
   * Lists currently open documents in Photoshop. Always lightweight.
   * Assigns a sessionIndex to distinguish equal display names.
   */
  listOpenDocuments() {
    const ps = this._psProvider();
    if (!ps || !ps.app) return [];
    const docs = ps.app.documents;
    if (!docs || typeof docs.length !== 'number') return [];
    const activeId = ps.app.activeDocument ? ps.app.activeDocument.id : null;
    const out = [];
    for (let i = 0; i < docs.length; i++) {
      const d = docs[i];
      if (!d) continue;
      const name = d.title || d.name || `Untitled-${i + 1}`;
      out.push({
        id: typeof d.id === 'number' ? d.id : null,
        name,
        nameNorm: normalizeText(name),
        width: Math.round(d.width || 0),
        height: Math.round(d.height || 0),
        colorMode: d.mode ? String(d.mode) : null,
        isActive: activeId !== null && d.id === activeId,
        sessionIndex: i + 1,
      });
    }
    return out;
  }

  /**
   * Lazily builds (or returns cached) layer index for the active document.
   * Rejects out-of-order async responses using generation + documentId checks.
   */
  async ensureLayerIndex(options = {}) {
    const force = Boolean(options.force);
    const ps = this._psProvider();
    if (!ps || !ps.app || !ps.app.activeDocument) {
      this._layerCache = null;
      this._stale = false;
      return { ok: true, stale: false, documentId: null, documentName: null, layers: [], revision: this._contextRevision };
    }

    const doc = ps.app.activeDocument;
    const docId = typeof doc.id === 'number' ? doc.id : null;
    const docName = doc.title || doc.name || 'Untitled';

    if (
      !force &&
      !this._stale &&
      this._layerCache &&
      this._layerCache.documentId === docId
    ) {
      return {
        ok: true,
        stale: false,
        cached: true,
        documentId: docId,
        documentName: docName,
        layers: this._layerCache.layers,
        revision: this._layerCache.revision,
      };
    }

    if (force) {
      this._generation += 1;
      this._contextRevision += 1;
    }

    const buildGen = this._generation;
    const buildRev = this._contextRevision;
    const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();

    const layers = flattenDomLayers(doc.layers, docId, docName);

    // Optional multiGet enrichment when DOM opacity/fillOpacity is missing
    if (options.useMultiGet && docId !== null && layers.length > 0 && layers[0].opacity === null) {
      const propMap = await tryMultiGetLayerProps(ps, docId, layers.map((l) => l.id).filter((id) => id !== null));
      // Verify generation & active document did not change during async await
      const livePs = this._psProvider();
      const liveDoc = livePs && livePs.app ? livePs.app.activeDocument : null;
      if (buildGen !== this._generation || !liveDoc || liveDoc.id !== docId) {
        return {
          ok: false,
          stale: true,
          documentId: docId,
          documentName: docName,
          layers: [],
          revision: this._contextRevision,
        };
      }
      if (propMap) {
        for (const lyr of layers) {
          const props = lyr.id !== null ? propMap.get(lyr.id) : null;
          if (props) {
            if (lyr.opacity === null && props.opacity !== null) lyr.opacity = props.opacity;
            if (lyr.fillOpacity === null && props.fillOpacity !== null) lyr.fillOpacity = props.fillOpacity;
            if (typeof props.visible === 'boolean') lyr.visible = props.visible;
          }
        }
      }
    }

    const elapsedMs = (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0;

    // Final out-of-order guard
    if (buildGen !== this._generation) {
      return {
        ok: false,
        stale: true,
        documentId: docId,
        documentName: docName,
        layers: [],
        revision: this._contextRevision,
      };
    }

    // Detect duplicate pathDisplay entries and annotate disambiguator
    const pathCounts = new Map();
    for (const lyr of layers) {
      pathCounts.set(lyr.pathDisplay, (pathCounts.get(lyr.pathDisplay) || 0) + 1);
    }
    for (const lyr of layers) {
      lyr.hasDuplicatePath = (pathCounts.get(lyr.pathDisplay) || 0) > 1;
    }

    this._layerCache = {
      documentId: docId,
      documentName: docName,
      generation: buildGen,
      revision: buildRev,
      builtAtMs: elapsedMs,
      layers,
    };
    this._stale = false;

    return {
      ok: true,
      stale: false,
      cached: false,
      buildMs: elapsedMs,
      documentId: docId,
      documentName: docName,
      layers,
      revision: buildRev,
    };
  }

  /**
   * Synchronously searches the currently cached layers (caller ensures index is built).
   */
  searchLayers(targetQuery, options = {}) {
    const limit = typeof options.limit === 'number' && options.limit > 0 ? options.limit : 50;
    const layers = this._layerCache ? this._layerCache.layers : [];
    if (layers.length === 0) return [];

    const filters = (targetQuery && targetQuery.filters) || {};
    const qNorm = targetQuery && typeof targetQuery.normalized === 'string'
      ? targetQuery.normalized
      : normalizeText(typeof targetQuery === 'string' ? targetQuery : '');

    const scored = [];
    for (const lyr of layers) {
      if (filters.type) {
        const want = filters.type.toLowerCase();
        const kindLow = String(lyr.kind || '').toLowerCase();
        if (want === 'smart' || want === 'smartobject' || want === 'so') {
          if (kindLow !== 'smartobject') continue;
        } else if (kindLow !== want && !kindLow.includes(want)) {
          continue;
        }
      }
      if (typeof filters.hidden === 'boolean') {
        if (filters.hidden && lyr.visible) continue;
        if (!filters.hidden && !lyr.visible) continue;
      }
      if (typeof filters.locked === 'boolean') {
        if (filters.locked !== lyr.locked) continue;
      }

      if (!qNorm) {
        scored.push({ layer: lyr, score: 50 });
        continue;
      }

      let score = 0;
      if (lyr.nameNorm === qNorm) score = 140;
      else if (lyr.nameNorm.startsWith(qNorm)) score = 115;
      else if (lyr.nameNorm.includes(` ${qNorm}`)) score = 100;
      else if (lyr.nameNorm.includes(qNorm)) score = 88;
      else if (lyr.pathNorm.includes(qNorm)) score = 70;
      else if (qNorm.length >= 2) {
        const fz = fuzzySubsequenceScore(qNorm, lyr.nameNorm);
        if (fz > 0) score = fz;
      }

      if (score > 0) {
        scored.push({ layer: lyr, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.layer.positionIndex - b.layer.positionIndex;
    });

    return scored.slice(0, limit).map((s) => s.layer);
  }

  /**
   * Searches currently open documents for `#query`.
   */
  searchDocuments(docQuery, options = {}) {
    const limit = typeof options.limit === 'number' && options.limit > 0 ? options.limit : 30;
    const docs = this.listOpenDocuments();
    if (docs.length === 0) return [];

    const qNorm = docQuery && typeof docQuery.normalized === 'string'
      ? docQuery.normalized
      : normalizeText(typeof docQuery === 'string' ? docQuery : '');

    // Detect duplicate display names so UI can show sessionIndex / dimensions
    const nameCounts = new Map();
    for (const d of docs) {
      nameCounts.set(d.nameNorm, (nameCounts.get(d.nameNorm) || 0) + 1);
    }

    const scored = [];
    for (const d of docs) {
      const enriched = {
        ...d,
        hasDuplicateName: (nameCounts.get(d.nameNorm) || 0) > 1,
      };
      if (!qNorm) {
        scored.push({ doc: enriched, score: d.isActive ? 60 : 50 });
        continue;
      }
      let score = 0;
      if (d.nameNorm === qNorm) score = 140;
      else if (d.nameNorm.startsWith(qNorm)) score = 115;
      else if (d.nameNorm.includes(qNorm)) score = 88;
      else if (qNorm.length >= 2) {
        const fz = fuzzySubsequenceScore(qNorm, d.nameNorm);
        if (fz > 0) score = fz;
      }
      if (score > 0) {
        scored.push({ doc: enriched, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.doc.sessionIndex - b.doc.sessionIndex;
    });

    return scored.slice(0, limit).map((s) => s.doc);
  }

  /**
   * Resolves a layer target for a mutating command.
   * Requires explicit selection (selectedLayerId) when multiple layers match!
   */
  resolveLayerTarget(targetQuery, selectedLayerId = null) {
    if (targetQuery && targetQuery.pinned && typeof targetQuery.id === 'number') {
      const layers = this._layerCache ? this._layerCache.layers : [];
      const found = layers.find((l) => l.id === targetQuery.id);
      if (!found) {
        return { status: 'stale', matches: [], resolved: null };
      }
      return { status: 'unique', matches: [found], resolved: found };
    }

    const matches = this.searchLayers(targetQuery, { limit: 50 });
    if (matches.length === 0) {
      return { status: 'not_found', matches: [], resolved: null };
    }
    if (typeof selectedLayerId === 'number') {
      const explicit = matches.find((l) => l.id === selectedLayerId);
      if (explicit) {
        return { status: 'unique', matches, resolved: explicit };
      }
      // Never silently switch to a different target if selectedLayerId vanished!
      return { status: 'stale', matches, resolved: null };
    }
    if (matches.length === 1) {
      return { status: 'unique', matches, resolved: matches[0] };
    }
    return { status: 'ambiguous', matches, resolved: null };
  }

  /**
   * Helper to find a live Photoshop DOM layer by ID inside a document's layer tree.
   */
  static findLiveLayerById(layers, layerId) {
    if (!layers || typeof layers.length !== 'number' || typeof layerId !== 'number') return null;
    for (let i = 0; i < layers.length; i++) {
      const lyr = layers[i];
      if (!lyr) continue;
      if (lyr.id === layerId) return lyr;
      if (lyr.layers && typeof lyr.layers.length === 'number' && lyr.layers.length > 0) {
        const found = TargetIndex.findLiveLayerById(lyr.layers, layerId);
        if (found) return found;
      }
    }
    return null;
  }
}

module.exports = {
  TargetIndex,
  flattenDomLayers,
};
