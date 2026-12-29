import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ConcurrencyLimiter,
  SlidingWindowRateLimiter,
  countQuarantinedFiles,
  quarantineBuffer,
  scanUploadedBuffer,
} from '../server/security.ts';
import {
  parseImageMetadata,
  sanitizeRelativeSubpath,
  validateGlbBuffer,
} from '../server/assetPipeline.ts';
import {redactSensitiveText} from '../src/lib/errorTracker.ts';
import {normalizeFeatureFlags} from '../src/lib/featureFlags.ts';

interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

const results: CheckResult[] = [];

async function runCheck(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    results.push({name, ok: true, detail: 'PASS'});
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    results.push({name, ok: false, detail: `FAIL: ${message}`});
  }
}

async function main(): Promise<void> {
  // --- 1. Upload malware & suspicious content scan checks ---
  await runCheck('malware_scan_blocks_eicar', () => {
    const eicar = Buffer.from(
      'X5O!P%@AP[4\\PZX54(P^)7CC)7}$' + 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
      'ascii',
    );
    const verdict = scanUploadedBuffer(eicar, {ext: 'txt', mimeType: 'text/plain'});
    assert.equal(verdict.clean, false);
    assert.equal(verdict.threatCode, 'EICAR_TEST_SIGNATURE');
  });

  await runCheck('malware_scan_blocks_pdf_javascript', () => {
    const pdf = Buffer.from('%PDF-1.7\n1 0 obj << /JavaScript (app.alert(1)) >> endobj\n', 'latin1');
    const verdict = scanUploadedBuffer(pdf, {ext: 'pdf', mimeType: 'application/pdf'});
    assert.equal(verdict.clean, false);
    assert.equal(verdict.threatCode, 'PDF_JAVASCRIPT');
  });

  await runCheck('malware_scan_blocks_pe_executable', () => {
    const pe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    const verdict = scanUploadedBuffer(pe, {ext: 'png', mimeType: 'image/png'});
    assert.equal(verdict.clean, false);
    assert.equal(verdict.threatCode, 'EXEC_HEADER_PE');
  });

  await runCheck('malware_scan_blocks_elf_executable', () => {
    const elf = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]);
    const verdict = scanUploadedBuffer(elf, {ext: 'pdf', mimeType: 'application/pdf'});
    assert.equal(verdict.clean, false);
    assert.equal(verdict.threatCode, 'EXEC_HEADER_ELF');
  });

  await runCheck('malware_scan_blocks_text_script', () => {
    const txt = Buffer.from('Notes\n<script>alert("xss")</script>\nEnd', 'utf8');
    const verdict = scanUploadedBuffer(txt, {ext: 'txt', mimeType: 'text/plain'});
    assert.equal(verdict.clean, false);
    assert.equal(verdict.threatCode, 'HTML_SCRIPT_TAG');
  });

  await runCheck('malware_scan_blocks_image_polyglot', () => {
    const pngHead = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const tail = Buffer.from('padding<script>evil()</script>', 'latin1');
    const verdict = scanUploadedBuffer(Buffer.concat([pngHead, tail]), {
      ext: 'png',
      mimeType: 'image/png',
    });
    assert.equal(verdict.clean, false);
    assert.equal(verdict.threatCode, 'IMAGE_POLYGLOT_SCRIPT');
  });

  await runCheck('malware_scan_allows_clean_files', () => {
    const cleanTxt = Buffer.from('Bot_ brain study notes: Newton second law F = m * a.', 'utf8');
    assert.equal(scanUploadedBuffer(cleanTxt, {ext: 'txt', mimeType: 'text/plain'}).clean, true);

    const cleanPdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF', 'latin1');
    assert.equal(scanUploadedBuffer(cleanPdf, {ext: 'pdf', mimeType: 'application/pdf'}).clean, true);

    const cleanPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
    ]);
    assert.equal(scanUploadedBuffer(cleanPng, {ext: 'png', mimeType: 'image/png'}).clean, true);
    assert.equal(parseImageMetadata(cleanPng, 'pixel.png').ok, true);
  });

  // --- 2. Quarantine isolation (temp dir only, never touches .data/) ---
  await runCheck('quarantine_isolates_suspicious_file', () => {
    const tempBase = fs.mkdtempSync(path.join(os.tmpdir(), 'botbrain-quarantine-test-'));
    try {
      const payload = Buffer.from('<script>alert(1)</script>', 'utf8');
      const scan = scanUploadedBuffer(payload, {ext: 'txt', mimeType: 'text/plain'});
      assert.equal(scan.clean, false);
      const {quarantineId} = quarantineBuffer(tempBase, 'test-student', 'notes.txt', payload, scan);
      assert.ok(quarantineId.startsWith('q_'));
      assert.equal(countQuarantinedFiles(tempBase), 1);

      const ownerDir = path.join(tempBase, 'quarantine', 'test-student');
      assert.equal(fs.existsSync(path.join(ownerDir, `${quarantineId}.bin`)), true);
      const metaRaw = fs.readFileSync(path.join(ownerDir, `${quarantineId}.meta.json`), 'utf8');
      const meta = JSON.parse(metaRaw) as {status: string; threatCode: string};
      assert.equal(meta.status, 'quarantined');
      assert.equal(meta.threatCode, 'HTML_SCRIPT_TAG');
    } finally {
      fs.rmSync(tempBase, {recursive: true, force: true});
    }
  });

  // --- 3. Rate limiter & concurrency limiter ---
  await runCheck('rate_limiter_enforces_window', () => {
    const limiter = new SlidingWindowRateLimiter({windowMs: 60_000, maxRequests: 3, keyPrefix: 'test'});
    assert.equal(limiter.check('user1', 1000).allowed, true);
    assert.equal(limiter.check('user1', 1001).allowed, true);
    assert.equal(limiter.check('user1', 1002).allowed, true);
    const blocked = limiter.check('user1', 1003);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);
    assert.equal(limiter.check('user2', 1003).allowed, true);
  });

  await runCheck('concurrency_limiter_bounds_inflight', () => {
    const limiter = new ConcurrencyLimiter(2);
    assert.equal(limiter.acquire(), true);
    assert.equal(limiter.acquire(), true);
    assert.equal(limiter.inFlight, 2);
    assert.equal(limiter.acquire(), false);
    limiter.release();
    assert.equal(limiter.inFlight, 1);
    assert.equal(limiter.acquire(), true);
    limiter.release();
    limiter.release();
    assert.equal(limiter.inFlight, 0);
  });

  // --- 4. Redaction, asset validation, path traversal, feature flags ---
  await runCheck('redaction_strips_sensitive_tokens', () => {
    const fakeJwt = ['eyJhbGciOiJIUzI1NiJ9', 'abcdefghijkl', 'mnopqrstuv'].join('.');
    const fakeKey = 'AIza' + 'SyDummyKeyValue1234567890';
    const sample = `Auth Bearer ${fakeJwt} key=${fakeKey} user=student@example.com password=secretpass?token=abc123`;
    const redacted = redactSensitiveText(sample, 400);
    assert.equal(redacted.includes('eyJhbGciOiJIUzI1NiJ9'), false);
    assert.equal(redacted.includes('SyDummyKeyValue'), false);
    assert.equal(redacted.includes('student@example.com'), false);
    assert.equal(redacted.includes('secretpass'), false);
    assert.equal(redacted.includes('abc123'), false);
  });

  await runCheck('asset_pipeline_rejects_truncated_glb_and_traversal', () => {
    assert.equal(sanitizeRelativeSubpath('../etc/passwd'), null);
    assert.equal(sanitizeRelativeSubpath('/absolute/path.glb'), null);
    assert.equal(sanitizeRelativeSubpath('models/hero.glb'), 'models/hero.glb');

    const truncated = Buffer.alloc(12);
    truncated.writeUInt32LE(0x46546c67, 0);
    truncated.writeUInt32LE(2, 4);
    truncated.writeUInt32LE(512, 8);
    const result = validateGlbBuffer(truncated);
    assert.equal(result.ok, false);
    assert.match(result.details, /truncated/i);

    const jsonStr = JSON.stringify({asset: {version: '2.0'}, meshes: [{primitives: []}]});
    const paddedLen = Math.ceil(Buffer.byteLength(jsonStr, 'utf8') / 4) * 4;
    const jsonBuf = Buffer.alloc(paddedLen, 0x20);
    jsonBuf.write(jsonStr, 'utf8');
    const validGlb = Buffer.alloc(20 + jsonBuf.length);
    validGlb.writeUInt32LE(0x46546c67, 0);
    validGlb.writeUInt32LE(2, 4);
    validGlb.writeUInt32LE(validGlb.length, 8);
    validGlb.writeUInt32LE(jsonBuf.length, 12);
    validGlb.writeUInt32LE(0x4e4f534a, 16);
    jsonBuf.copy(validGlb, 20);
    assert.equal(validateGlbBuffer(validGlb).ok, true);
  });

  await runCheck('feature_flags_normalize_safely', () => {
    const normalized = normalizeFeatureFlags({arena: false, unknownFlag: true, pvp: 'yes'});
    assert.equal(normalized.arena, false);
    assert.equal(normalized.pvp, true);
    assert.equal(Object.prototype.hasOwnProperty.call(normalized, 'unknownFlag'), false);
  });

  // --- 5. Live HTTP Contract & Authorization Tests ---
  const baseUrl = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

  await runCheck('http_health_and_readiness', async () => {
    const [h, l, r] = await Promise.all([
      fetch(`${baseUrl}/api/health`),
      fetch(`${baseUrl}/api/health/live`),
      fetch(`${baseUrl}/api/health/ready`),
    ]);
    assert.equal(h.status, 200);
    assert.equal(l.status, 200);
    assert.equal(r.status, 200);
    const readyBody = (await r.json()) as {
      checks?: {rateLimitActive?: boolean; malwareScanActive?: boolean};
    };
    assert.equal(readyBody.checks?.rateLimitActive, true);
    assert.equal(readyBody.checks?.malwareScanActive, true);
  });

  await runCheck('http_security_headers_present', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(res.headers.get('x-request-id'));
    assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  await runCheck('http_flags_etag_304', async () => {
    const first = await fetch(`${baseUrl}/api/config/flags`);
    assert.equal(first.status, 200);
    const etag = first.headers.get('etag');
    assert.ok(etag, 'Expected ETag header on /api/config/flags');
    const second = await fetch(`${baseUrl}/api/config/flags`, {
      headers: {'If-None-Match': etag},
    });
    assert.equal(second.status, 304);
  });

  await runCheck('http_auth_guards_block_anonymous', async () => {
    const xpRes = await fetch(`${baseUrl}/api/xp/summary`);
    assert.equal(xpRes.status, 401);
    const uploadRes = await fetch(`${baseUrl}/api/materials/upload`, {method: 'POST'});
    assert.equal(uploadRes.status, 401);
  });

  await runCheck('http_cross_origin_guard_rejects_foreign_origin', async () => {
    const res = await fetch(`${baseUrl}/api/client-error`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example',
      },
      body: JSON.stringify({message: 'probe'}),
    });
    assert.equal(res.status, 403);
  });

  // Summary output
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  for (const r of results) {
    console.log(`[${r.ok ? 'PASS' : 'FAIL'}] ${r.name}${r.ok ? '' : ` -> ${r.detail}`}`);
  }
  console.log(`\nSecurity & contract summary: ${passed}/${results.length} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
