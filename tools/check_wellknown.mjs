// tools/check_wellknown.mjs — CI gate: deep-link verification artifacts intact.
// Asserts the AASA appID, assetlinks package + SHA-256 fingerprint prefix, and the
// literal _headers rule blocks that make iOS/Android accept the files as JSON.
// The .well-known files are committed copies of the source of truth in the Flutter
// repo at audit/runbooks/h-2-7-fulus-site-files/ — never hand-edit them here.
// Usage: node tools/check_wellknown.mjs   (exit 0 = pass, 1 = fail, 2 = unreadable)
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];

function read(rel) {
  try {
    return readFileSync(join(root, rel), 'utf8');
  } catch (e) {
    console.error(`FAIL: cannot read ${rel}: ${e.message}`);
    process.exit(2);
  }
}

// 1. Apple apple-app-site-association
try {
  const aasa = JSON.parse(read('.well-known/apple-app-site-association'));
  const details = aasa?.applinks?.details;
  if (!Array.isArray(details) || details.length === 0) {
    failures.push('AASA: applinks.details missing or empty');
  } else {
    const appIDs = details[0].appIDs;
    if (!Array.isArray(appIDs) || !appIDs.includes('2P5F7CK94A.com.fulus.fintech')) {
      failures.push(`AASA: appIDs must include "2P5F7CK94A.com.fulus.fintech", got ${JSON.stringify(appIDs)}`);
    }
    const components = details[0].components;
    if (!Array.isArray(components) || components.length === 0) {
      failures.push('AASA: components whitelist missing or empty');
    }
  }
} catch (e) {
  failures.push(`AASA: not valid JSON (${e.message})`);
}

// 2. Android assetlinks.json
try {
  const links = JSON.parse(read('.well-known/assetlinks.json'));
  const entry = Array.isArray(links) ? links[0] : undefined;
  if (!entry) {
    failures.push('assetlinks: top-level array missing or empty');
  } else {
    if (!Array.isArray(entry.relation) || !entry.relation.includes('delegate_permission/common.handle_all_urls')) {
      failures.push('assetlinks: relation must include "delegate_permission/common.handle_all_urls"');
    }
    if (entry.target?.package_name !== 'com.fulus.fintech') {
      failures.push(`assetlinks: package_name must be "com.fulus.fintech", got ${JSON.stringify(entry.target?.package_name)}`);
    }
    // Play App Signing: installs from Play carry Google's app signing key, so
    // App Links verify only against it (Play Console -> App integrity -> App
    // signing). The second entry is our upload key, for release builds
    // installed outside Play. Until 2026-12-12 the file named a key Play
    // never used (63:E3...), and App Links failed for every Play install.
    const expected = [
      '03:44:47:27:14:C4:18:85:69:14:95:F8:E0:34:F6:AA:50:E2:16:83:33:E8:C7:90:94:29:DD:94:24:9B:17:4A',
      '1E:2C:11:22:61:D8:BA:2F:17:BB:B2:D5:78:07:BE:F3:0C:90:09:27:E1:03:03:C3:AE:B2:B9:59:9F:DB:F5:FA',
    ];
    const fps = entry.target?.sha256_cert_fingerprints;
    if (JSON.stringify(fps) !== JSON.stringify(expected)) {
      failures.push(`assetlinks: sha256_cert_fingerprints must be exactly [Play app signing key, upload key] ${JSON.stringify(expected)}, got ${JSON.stringify(fps)}`);
    }
  }
} catch (e) {
  failures.push(`assetlinks: not valid JSON (${e.message})`);
}

// 3. _headers — the two rule blocks, asserted literally (CRLF-normalized).
const headers = read('_headers').replace(/\r\n/g, '\n');
const requiredBlocks = [
  '/.well-known/apple-app-site-association\n  Content-Type: application/json\n  Cache-Control: public, max-age=300',
  '/.well-known/assetlinks.json\n  Content-Type: application/json\n  Cache-Control: public, max-age=300',
];
for (const block of requiredBlocks) {
  if (!headers.includes(block)) {
    failures.push(`_headers: missing literal rule block:\n${block}`);
  }
}

if (failures.length) {
  console.error(`FAIL: .well-known integrity (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('OK: .well-known integrity — AASA appID, assetlinks package + fingerprint, _headers rules all present.');
