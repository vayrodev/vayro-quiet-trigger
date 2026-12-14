// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');

const rootDir = path.resolve(__dirname, '..', '..');
const { CommandExecutor } = require(path.join(rootDir, 'photoshop-plugin', 'src', 'core', 'commandExecutor.js'));
const { createBridgeServer, decodeWsFrames } = require(path.join(rootDir, 'companion', 'bridge', 'bridge-server.js'));

function httpJson(port, token, method, route, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: route,
        method,
        headers: {
          'x-zau-token': token,
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function encodeClientMaskedTextFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const mask = crypto.randomBytes(4);
  const header = payload.length < 126
    ? Buffer.from([0x81, 0x80 | payload.length])
    : Buffer.from([0x81, 0x80 | 126, (payload.length >> 8) & 0xff, payload.length & 0xff]);
  const masked = Buffer.alloc(payload.length);
  for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i & 3];
  return Buffer.concat([header, mask, masked]);
}

test('RC4-REV-DEF-01: Sequential, concurrent in-progress, failed retry, TTL expiry & maxSize eviction', async () => {
  let fakeNow = 10000;
  let execCount = 0;
  let releaseFirst;
  const firstGate = new Promise((r) => { releaseFirst = r; });

  const slowCmd = {
    id: 'layer.new',
    name: 'New Layer',
    category: 'Layers',
    requiresDocument: false,
    handler: async () => {
      execCount++;
      if (execCount === 1) await firstGate;
      if (execCount === 2) throw new Error('Simulated Photoshop modal error');
      return { count: execCount };
    },
  };

  const executor = new CommandExecutor({
    getSettings: () => ({ confirmDestructiveActions: true }),
    nowFn: () => fakeNow,
    operationIdTtlMs: 60000,
    operationIdMaxSize: 3,
  });

  // 1. Concurrent duplicate while in-progress
  const pFirst = executor.execute(slowCmd, { operationId: 'op-1' });
  const rConcurrentDup = await executor.execute(slowCmd, { operationId: 'op-1' });
  assert.equal(rConcurrentDup.ok, false);
  assert.equal(rConcurrentDup.duplicate, true);
  assert.equal(rConcurrentDup.inProgress, true);

  // Distinct operationId while in-progress returns busy and is NOT burned in cache
  const rBusy = await executor.execute(slowCmd, { operationId: 'op-distinct-busy' });
  assert.equal(rBusy.ok, false);
  assert.equal(rBusy.busy, true);
  assert.notEqual(rBusy.duplicate, true);

  releaseFirst();
  const rFirst = await pFirst;
  assert.equal(rFirst.ok, true);
  assert.equal(execCount, 1);

  // 2. Sequential duplicate after success
  const rSeqDup = await executor.execute(slowCmd, { operationId: 'op-1' });
  assert.equal(rSeqDup.ok, false);
  assert.equal(rSeqDup.duplicate, true);
  assert.equal(execCount, 1);

  // 3. Failed execution + retry with same operationId blocked; fresh operationId succeeds
  const rFail = await executor.execute(slowCmd, { operationId: 'op-2' });
  assert.equal(rFail.ok, false);
  assert.equal(execCount, 2);

  const rFailRetrySame = await executor.execute(slowCmd, { operationId: 'op-2' });
  assert.equal(rFailRetrySame.ok, false);
  assert.equal(rFailRetrySame.duplicate, true);
  assert.equal(execCount, 2);

  // Previously busy ID was NOT burned and executes cleanly now
  const rBusyRetry = await executor.execute(slowCmd, { operationId: 'op-distinct-busy' });
  assert.equal(rBusyRetry.ok, true);
  assert.equal(execCount, 3);

  // 4. Max size (3) FIFO eviction: cache now holds [op-1, op-2, op-distinct-busy]; adding op-4 evicts op-1
  const r4 = await executor.execute(slowCmd, { operationId: 'op-4' });
  assert.equal(r4.ok, true);
  const r1AfterEvict = await executor.execute(slowCmd, { operationId: 'op-1' });
  assert.equal(r1AfterEvict.ok, true);

  // 5. Cache TTL expiration
  fakeNow += 61000;
  const r4AfterTtl = await executor.execute(slowCmd, { operationId: 'op-4' });
  assert.equal(r4AfterTtl.ok, true);
});

test('RC4-REV-DEF-01 E2E: operationId propagates HTTP POST /execute -> bridge-server -> WS -> CommandExecutor', async () => {
  const bridge = createBridgeServer({ port: 0, themeFilePath: null, settingsFilePath: null });
  const info = await bridge.start();
  let execCalls = 0;
  const executor = new CommandExecutor({ getSettings: () => ({ confirmDestructiveActions: true }) });
  const cmd = {
    id: 'layer.new',
    name: 'New Layer',
    category: 'Layers',
    requiresDocument: false,
    handler: async () => ({ created: ++execCalls }),
  };

  // Connect raw WS client mimicking UXP BridgeClient
  const wsKey = crypto.randomBytes(16).toString('base64');
  const sock = net.createConnection({ host: '127.0.0.1', port: info.port });
  await new Promise((resolve, reject) => {
    sock.once('error', reject);
    sock.once('connect', () => {
      sock.write(
        `GET /?token=${info.token}&role=photoshop HTTP/1.1\r\n` +
        `Host: 127.0.0.1:${info.port}\r\n` +
        `Upgrade: websocket\r\nConnection: Upgrade\r\n` +
        `Sec-WebSocket-Key: ${wsKey}\r\nSec-WebSocket-Version: 13\r\n\r\n`
      );
    });
    let upgraded = false;
    let rx = Buffer.alloc(0);
    sock.on('data', async (chunk) => {
      if (!upgraded) {
        const str = chunk.toString('utf8');
        if (str.includes('101 Switching Protocols')) {
          upgraded = true;
          resolve();
        }
        return;
      }
      rx = Buffer.concat([rx, chunk]);
      const { messages, remaining } = decodeWsFrames(rx);
      rx = remaining;
      for (const m of messages) {
        if (m.opcode === 0x01) {
          const msg = JSON.parse(m.payload.toString('utf8'));
          if (msg.type === 'execute') {
            const res = await executor.execute(cmd, { operationId: msg.operationId });
            sock.write(encodeClientMaskedTextFrame(JSON.stringify({
              type: 'executeResult',
              requestId: msg.requestId,
              operationId: msg.operationId,
              commandId: msg.commandId,
              result: res,
            })));
          }
        }
      }
    });
  });

  try {
    const r1 = await httpJson(info.port, info.token, 'POST', '/execute', {
      commandId: 'layer.new',
      operationId: 'e2e-op-unique-99',
    });
    assert.equal(r1.status, 200);
    assert.equal(r1.json.response.ok, true);
    assert.equal(execCalls, 1);

    const r2 = await httpJson(info.port, info.token, 'POST', '/execute', {
      commandId: 'layer.new',
      operationId: 'e2e-op-unique-99',
    });
    assert.equal(r2.status, 200);
    assert.equal(r2.json.response.ok, false);
    assert.equal(r2.json.response.duplicate, true);
    assert.equal(execCalls, 1);
  } finally {
    sock.destroy();
    await bridge.stop();
  }
});

test('RC4-REV-DEF-02: ResidentPalette protects rapid typing, immediate Enter, out-of-order, target/doc/pin & empty results', () => {
  const residentSrc = fs.readFileSync(path.join(rootDir, 'companion', 'tray', 'ResidentPalette.cs'), 'utf8');
  // Generation tracking & immediate Enter guard during 35 ms debounce or in-flight parse
  assert.match(residentSrc, /private int _resolvedQueryGeneration = 0;/);
  assert.match(residentSrc, /if \(_remoteDebounceTimer\.IsEnabled \|\| _resolvedQueryGeneration != _queryGeneration\)/);
  // Out-of-order rejection before & after network and on Dispatcher
  assert.ok((residentSrc.match(/if \(gen != _queryGeneration\) return;/g) || []).length >= 5);
  // Document search, layer search, valid_intent, invalid_input/incomplete, and local short-circuit all update _resolvedQueryGeneration
  assert.ok((residentSrc.match(/_resolvedQueryGeneration = gen;/g) || []).length >= 4);
  assert.ok((residentSrc.match(/_resolvedQueryGeneration = _queryGeneration;/g) || []).length >= 2);
  // Empty search results safety (idx < 0 || idx >= _visibleItems.Count)
  assert.match(residentSrc, /if \(idx < 0 \|\| idx >= _visibleItems\.Count\) return;/);
  // Pinned target invalidation & clearing
  assert.match(residentSrc, /private void ClearPinnedTarget\(\)/);
});
