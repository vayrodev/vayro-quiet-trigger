// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Development-Only Real Photoshop Performance Profiler
 */
'use strict';

const { executeModal } = require('../core/commandExecutor.js');

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function getPerformanceProfilerTests() {
  return [
    {
      id: 'perf.realIndexAndExec',
      name: 'Real-Host Layer Indexing (First vs Cached) & Typed Opacity Latency',
      expected: 'Measures real Photoshop DOM indexing, cached lookup, and opacity execution ms',
      async run({ registry, executor, targetIndex, factory }) {
        const doc = await factory.createDisposableDocument('QT_Perf25');
        let lastLayer = null;
        await executeModal('QT DevTest: Create 25 Layers', async () => {
          for (let i = 0; i < 25; i++) {
            lastLayer = await doc.createLayer({ name: i === 12 ? 'Logo' : `PerfLayer_${i}` });
          }
        });

        const tIdx0 = nowMs();
        const idxRes = await targetIndex.ensureLayerIndex({ force: true });
        const firstIndexMs = Math.round((nowMs() - tIdx0) * 100) / 100;

        const tCache0 = nowMs();
        const hits = targetIndex.searchLayers({ normalized: 'logo', filters: {} }, { limit: 20 });
        const cachedLookupMs = Math.round((nowMs() - tCache0) * 100) / 100;

        const tExec0 = nowMs();
        await executor.execute(registry.getById('layer.setOpacity'), {
          typedArgs: { value: 55, unit: '%' },
          target: { documentId: doc.id, layerId: lastLayer.id, expectedName: lastLayer.name },
        });
        const execMs = Math.round((nowMs() - tExec0) * 100) / 100;

        return {
          actual: `nodes=${idxRes.layers.length}, firstIndex=${firstIndexMs}ms, cachedLookup=${cachedLookupMs}ms, exec=${execMs}ms, logoHits=${hits.length}`,
          metrics: { nodes: idxRes.layers.length, firstIndexMs, cachedLookupMs, execMs, logoHits: hits.length },
        };
      },
    },
  ];
}

module.exports = { getPerformanceProfilerTests };
