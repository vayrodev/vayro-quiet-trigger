// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Opt-In Local Developer Timing Instrumentation
 *
 * Security & Privacy Guarantees:
 * - Disabled by default (opt-in via settings.devTimingEnabled).
 * - Uses monotonic high-resolution clock (performance.now()).
 * - NEVER logs query text, layer/document names, file paths, pixels, or tokens.
 * - Tracks cold vs warm sessions separately in a bounded ring buffer.
 */
'use strict';

const MAX_RECORDS = 120;
const ALLOWED_MARKS = Object.freeze([
  'hotkeyReceived',
  'windowVisible',
  'fieldFocusedReady',
  'firstCharAccepted',
  'firstValidResultPainted',
  'dispatchStart',
  'hostAck',
]);

function nowMonotonicMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

class DevTimingRecorder {
  constructor(options = {}) {
    this._enabled = Boolean(options.enabled);
    this._coldCaptured = false;
    this._activeSpan = null;
    this._records = [];
  }

  isEnabled() {
    return this._enabled;
  }

  setEnabled(enabled) {
    this._enabled = Boolean(enabled);
    if (!this._enabled) {
      this._activeSpan = null;
    }
  }

  beginInvocation(kind = null) {
    if (!this._enabled) return null;
    const isCold = kind === 'cold' ? true : (kind === 'warm' ? false : !this._coldCaptured);
    this._coldCaptured = true;
    const t0 = nowMonotonicMs();
    this._activeSpan = {
      sessionKind: isCold ? 'cold' : 'warm',
      t0,
      marks: { hotkeyReceived: 0 },
    };
    return this._activeSpan;
  }

  mark(name) {
    if (!this._enabled || !this._activeSpan) return;
    if (!ALLOWED_MARKS.includes(name)) return;
    if (this._activeSpan.marks[name] === undefined) {
      this._activeSpan.marks[name] = Math.round((nowMonotonicMs() - this._activeSpan.t0) * 100) / 100;
    }
  }

  finishInvocation() {
    if (!this._enabled || !this._activeSpan) return null;
    const rec = {
      sessionKind: this._activeSpan.sessionKind,
      marks: { ...this._activeSpan.marks },
    };
    this._records.push(rec);
    if (this._records.length > MAX_RECORDS) {
      this._records.shift();
    }
    this._activeSpan = null;
    return rec;
  }

  getSummary() {
    const compute = (kind) => {
      const subset = this._records.filter((r) => r.sessionKind === kind);
      const readyVals = subset
        .map((r) => r.marks.fieldFocusedReady)
        .filter((v) => typeof v === 'number')
        .sort((a, b) => a - b);
      const resultVals = subset
        .map((r) => r.marks.firstValidResultPainted)
        .filter((v) => typeof v === 'number')
        .sort((a, b) => a - b);
      const pct = (arr, p) => {
        if (arr.length === 0) return null;
        const idx = Math.min(arr.length - 1, Math.floor(arr.length * p));
        return arr[idx];
      };
      return {
        count: subset.length,
        inputReadyMedianMs: pct(readyVals, 0.5),
        inputReadyP95Ms: pct(readyVals, 0.95),
        firstResultMedianMs: pct(resultVals, 0.5),
        firstResultP95Ms: pct(resultVals, 0.95),
      };
    };

    return {
      enabled: this._enabled,
      totalSamples: this._records.length,
      cold: compute('cold'),
      warm: compute('warm'),
    };
  }

  getRecords() {
    return this._records.map((r) => ({ sessionKind: r.sessionKind, marks: { ...r.marks } }));
  }

  clear() {
    this._records = [];
    this._activeSpan = null;
  }
}

module.exports = {
  DevTimingRecorder,
  ALLOWED_MARKS,
  nowMonotonicMs,
};
