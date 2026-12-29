import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA_DIR = process.env.BOT_BRAIN_DATA_DIR?.trim()
  ? path.resolve(process.env.BOT_BRAIN_DATA_DIR.trim())
  : path.resolve(process.cwd(), '.data');

function hashFile(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function collectFiles(baseDir, current = baseDir, out = []) {
  if (!fs.existsSync(baseDir)) return out;
  for (const entry of fs.readdirSync(current, {withFileTypes: true})) {
    const full = path.join(current, entry.name);
    if (entry.isDirectory()) {
      collectFiles(baseDir, full, out);
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      out.push({rel, full, size: fs.statSync(full).size, sha256: hashFile(full)});
    }
  }
  return out;
}

if (!fs.existsSync(DATA_DIR)) {
  console.log(`[backup-check] PASS: Data directory ${DATA_DIR} has no persisted records yet (0 files).`);
  process.exit(0);
}

const sourceFiles = collectFiles(DATA_DIR);
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-brain-backup-test-'));
const snapshotDir = path.join(tempRoot, 'snapshot');
const restoredDir = path.join(tempRoot, 'restored');

try {
  // 1. Snapshot phase with SHA-256 manifest
  fs.cpSync(DATA_DIR, snapshotDir, {recursive: true});
  const manifestPath = path.join(tempRoot, 'manifest.json');
  fs.writeFileSync(
    manifestPath,
    JSON.stringify({createdAt: new Date().toISOString(), fileCount: sourceFiles.length, files: sourceFiles.map(({rel, size, sha256}) => ({rel, size, sha256}))}, null, 2),
  );

  // 2. Simulated restore phase into isolated directory
  fs.cpSync(snapshotDir, restoredDir, {recursive: true});
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  // 3. Integrity verification (SHA-256 + byte size + valid JSON on ledger files)
  for (const item of manifest.files) {
    const restoredPath = path.join(restoredDir, item.rel);
    if (!fs.existsSync(restoredPath)) {
      throw new Error(`Missing restored file: ${item.rel}`);
    }
    const stat = fs.statSync(restoredPath);
    if (stat.size !== item.size) {
      throw new Error(`Size mismatch for ${item.rel}: expected ${item.size}, got ${stat.size}`);
    }
    const digest = hashFile(restoredPath);
    if (digest !== item.sha256) {
      throw new Error(`Checksum mismatch for ${item.rel}`);
    }
    if (item.rel.endsWith('.json')) {
      JSON.parse(fs.readFileSync(restoredPath, 'utf8'));
    }
  }

  console.log(
    `[backup-check] PASS: Verified snapshot & isolated restore of ${sourceFiles.length} file(s) with matching SHA-256 checksums and valid JSON.`,
  );
} finally {
  fs.rmSync(tempRoot, {recursive: true, force: true});
}
