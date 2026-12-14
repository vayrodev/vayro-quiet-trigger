// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Packages Quiet Trigger by VAYRO (photoshop-plugin/ + assets/icons/)
 * into an official Adobe Creative Cloud Extension (.ccx) using pure Node.js
 * (zlib.deflateRawSync + CRC32 — zero external Python or npm dependencies).
 * A .ccx file is a standard ZIP archive with manifest.json at its root.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const rootDir = path.resolve(__dirname, '..', '..');
const pluginDir = path.join(rootDir, 'photoshop-plugin');
const iconsDir = path.join(pluginDir, 'assets', 'icons');

const PLUGIN_INCLUDE = [
  'manifest.json',
  'index.html',
  'index.js',
  'styles.css',
  'src',
  'assets/icons',
];

// Precompute IEEE 802.3 CRC32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function collectEntries(baseDir, includes, options = {}) {
  const includeDevTests = Boolean(options.includeDevTests);
  const entries = [];
  const seen = new Set();

  function walk(fullPath) {
    const stat = fs.statSync(fullPath);
    if (stat.isFile()) {
      const rel = path.relative(baseDir, fullPath).replace(/\\/g, '/');
      if (!includeDevTests && (rel.startsWith('src/dev-tests/') || rel.includes('/dev-tests/'))) {
        return;
      }
      if (!seen.has(rel)) {
        seen.add(rel);
        entries.push({ rel, fullPath });
      }
    } else if (stat.isDirectory()) {
      const relDir = path.relative(baseDir, fullPath).replace(/\\/g, '/');
      if (!includeDevTests && (relDir === 'src/dev-tests' || relDir.startsWith('src/dev-tests/'))) {
        return;
      }
      for (const name of fs.readdirSync(fullPath).sort()) {
        walk(path.join(fullPath, name));
      }
    }
  }

  for (const item of includes) {
    const full = path.join(baseDir, item);
    if (fs.existsSync(full)) walk(full);
  }
  entries.sort((a, b) => a.rel.localeCompare(b.rel));
  return entries;
}

function writeZipArchive(outPath, entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  // Deterministic DOS timestamp (2026-01-01 00:00:00) for reproducible builds
  const dosTime = 0x0000;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const { rel, fullPath } of entries) {
    const nameBuf = Buffer.from(rel, 'utf8');
    const raw = fs.readFileSync(fullPath);
    const crc = crc32(raw);
    const deflated = zlib.deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const method = useDeflate ? 8 : 0;
    const comp = useDeflate ? deflated : raw;

    // Local file header (30 bytes + name)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed 2.0
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(comp.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, comp);

    // Central directory header (46 bytes + name)
    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4); // version made by
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0x0800, 8); // UTF-8 flag
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(dosTime, 12);
    cdh.writeUInt16LE(dosDate, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(comp.length, 20);
    cdh.writeUInt32LE(raw.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);

    centralParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + comp.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.writeFileSync(outPath, Buffer.concat([...localParts, centralBuf, eocd]));
}

function buildCcx(options = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const includeDevTests = Boolean(options.includeDevTests);
  const outDir = options.outDir
    ? path.resolve(rootDir, options.outDir)
    : path.join(rootDir, 'dist');
  const suffix = includeDevTests ? '-DEVTEST' : '';
  const outPath = path.join(outDir, `VAYRO-Quiet-Trigger-Photoshop-${pkg.version}${suffix}.ccx`);

  const iconCheck = path.join(iconsDir, 'icon-48.png');
  if (!fs.existsSync(iconCheck)) {
    console.log('Generating manifest icons...');
    require('./generate-icons.js');
  }

  fs.mkdirSync(outDir, { recursive: true });
  if (fs.existsSync(outPath)) fs.unlinkSync(outPath);

  const entries = collectEntries(pluginDir, PLUGIN_INCLUDE, { includeDevTests });
  writeZipArchive(outPath, entries);

  const stat = fs.statSync(outPath);
  return { outPath, bytes: stat.size, entryCount: entries.length, version: pkg.version, includeDevTests };
}

if (require.main === module) {
  const outArgIdx = process.argv.indexOf('--out-dir');
  const outDir = outArgIdx !== -1 && process.argv[outArgIdx + 1] ? process.argv[outArgIdx + 1] : null;
  const includeDevTests = process.argv.includes('--dev-test');
  const info = buildCcx({ outDir, includeDevTests });
  console.log(`PACKAGED: ${info.outPath}`);
  console.log(`Built ${info.outPath} (${(info.bytes / 1024).toFixed(1)} KB, ${info.entryCount} entries, pure-Node ZIP${includeDevTests ? ', DEVTEST' : ''})`);
}

module.exports = { buildCcx, crc32, collectEntries, writeZipArchive };
