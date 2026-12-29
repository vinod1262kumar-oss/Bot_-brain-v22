import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {NextFunction, Request, Response} from 'express';
import {redactSensitiveText} from '../src/lib/errorTracker.ts';

// --- 1. Malware & Suspicious Upload Scanner + Quarantine ---

export interface UploadScanResult {
  clean: boolean;
  threatCode: string | null;
  reason: string | null;
  sha256: string;
  scannedBytes: number;
}

// Standard EICAR antivirus test string (split so repo secret/AV scanners don't falsely flag this file itself)
const EICAR_SIGNATURE =
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$' + 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

const PDF_ACTIVE_CONTENT_PATTERNS: ReadonlyArray<{code: string; re: RegExp; reason: string}> = [
  {code: 'PDF_JAVASCRIPT', re: /\/(?:JavaScript|JS)\b/i, reason: 'PDF contains active JavaScript actions.'},
  {code: 'PDF_LAUNCH', re: /\/Launch\b/i, reason: 'PDF contains external launch commands.'},
  {code: 'PDF_EMBEDDED_FILE', re: /\/EmbeddedFiles?\b/i, reason: 'PDF contains embedded files which are blocked for safety.'},
  {code: 'PDF_XFA_SCRIPT', re: /<script\b/i, reason: 'PDF contains embedded script tags.'},
];

const TEXT_SCRIPT_PATTERNS: ReadonlyArray<{code: string; re: RegExp; reason: string}> = [
  {code: 'HTML_SCRIPT_TAG', re: /<script\b[^>]*>[\s\S]*?<\/script>/i, reason: 'Document contains executable script tags.'},
  {code: 'INLINE_EVENT_HANDLER', re: /\bon(?:error|load|click|mouseover)\s*=\s*["']/i, reason: 'Document contains inline executable event handlers.'},
  {code: 'JS_URI_SCHEME', re: /javascript\s*:\s*(?:alert|eval|fetch|document|window)\b/i, reason: 'Document contains executable javascript: payloads.'},
];

export function scanUploadedBuffer(
  buffer: Buffer,
  options: {mimeType?: string; ext?: string; originalName?: string} = {},
): UploadScanResult {
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const scannedBytes = buffer.length;
  const lowerExt = String(options.ext || path.extname(options.originalName || '').slice(1)).toLowerCase();
  const lowerMime = String(options.mimeType || '').toLowerCase();

  // Check EICAR test virus signature anywhere in the buffer (latin1 preserves byte positions)
  const latin1View = buffer.subarray(0, Math.min(buffer.length, 2 * 1024 * 1024)).toString('latin1');
  if (latin1View.includes(EICAR_SIGNATURE)) {
    return {
      clean: false,
      threatCode: 'EICAR_TEST_SIGNATURE',
      reason: 'Upload matched a known malware test signature and has been quarantined.',
      sha256,
      scannedBytes,
    };
  }

  // Block embedded executable binary headers inside study documents or images
  const isGlbModel = lowerExt === 'glb' || lowerExt === 'gltf' || lowerMime.includes('gltf');
  if (!isGlbModel && buffer.length >= 4) {
    // Windows PE/MZ executable
    if (buffer[0] === 0x4d && buffer[1] === 0x5a) {
      return {
        clean: false,
        threatCode: 'EXEC_HEADER_PE',
        reason: 'Executable binary content (PE/MZ) is not permitted.',
        sha256,
        scannedBytes,
      };
    }
    // Linux ELF executable
    if (buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) {
      return {
        clean: false,
        threatCode: 'EXEC_HEADER_ELF',
        reason: 'Executable binary content (ELF) is not permitted.',
        sha256,
        scannedBytes,
      };
    }
    // Unix script shebang in non-markdown/text or suspicious shell header
    if (buffer[0] === 0x23 && buffer[1] === 0x21) {
      const head = buffer.subarray(0, 64).toString('utf8');
      if (/^#!\s*\/(?:usr\/)?bin\/(?:ba|z|da|k)?sh|python|node|perl/i.test(head)) {
        return {
          clean: false,
          threatCode: 'EXEC_SHEBANG_SCRIPT',
          reason: 'Executable script headers are not permitted.',
          sha256,
          scannedBytes,
        };
      }
    }
  }

  // Inspect PDF active content flags
  if (lowerExt === 'pdf' || lowerMime === 'application/pdf') {
    for (const rule of PDF_ACTIVE_CONTENT_PATTERNS) {
      if (rule.re.test(latin1View)) {
        return {
          clean: false,
          threatCode: rule.code,
          reason: rule.reason,
          sha256,
          scannedBytes,
        };
      }
    }
  }

  // Inspect plain text / markdown / gltf JSON for executable script payloads
  if (
    lowerExt === 'txt' ||
    lowerExt === 'md' ||
    lowerExt === 'gltf' ||
    lowerMime.startsWith('text/') ||
    lowerMime === 'model/gltf+json'
  ) {
    const sample = buffer.subarray(0, Math.min(buffer.length, 512 * 1024)).toString('utf8');
    for (const rule of TEXT_SCRIPT_PATTERNS) {
      if (rule.re.test(sample)) {
        return {
          clean: false,
          threatCode: rule.code,
          reason: rule.reason,
          sha256,
          scannedBytes,
        };
      }
    }
  }

  // Check image tails for polyglot embedded <script> tags
  if (lowerExt === 'png' || lowerExt === 'jpg' || lowerExt === 'jpeg' || lowerExt === 'webp') {
    const tailStart = Math.max(0, buffer.length - 8192);
    const tail = buffer.subarray(tailStart).toString('latin1');
    if (/<script\b/i.test(tail)) {
      return {
        clean: false,
        threatCode: 'IMAGE_POLYGLOT_SCRIPT',
        reason: 'Image contains suspicious trailing script markup and has been quarantined.',
        sha256,
        scannedBytes,
      };
    }
  }

  return {
    clean: true,
    threatCode: null,
    reason: null,
    sha256,
    scannedBytes,
  };
}

export function quarantineBuffer(
  dataBaseDir: string,
  ownerId: string,
  originalName: string,
  buffer: Buffer,
  scan: UploadScanResult,
): {quarantineId: string} {
  const safeOwner = ownerId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'unknown';
  const quarantineId = `q_${crypto.randomBytes(8).toString('hex')}`;
  const quarantineBase = path.resolve(dataBaseDir, 'quarantine');
  const ownerDir = path.resolve(quarantineBase, safeOwner);
  if (!ownerDir.startsWith(quarantineBase + path.sep)) {
    throw new Error('Invalid quarantine path.');
  }
  fs.mkdirSync(ownerDir, {recursive: true});

  const binPath = path.resolve(ownerDir, `${quarantineId}.bin`);
  const metaPath = path.resolve(ownerDir, `${quarantineId}.meta.json`);
  if (!binPath.startsWith(ownerDir + path.sep) || !metaPath.startsWith(ownerDir + path.sep)) {
    throw new Error('Invalid quarantine target path.');
  }

  // Store with non-executable .bin extension, strictly outside public/ and never served
  fs.writeFileSync(binPath, buffer, {mode: 0o600});
  fs.writeFileSync(
    metaPath,
    JSON.stringify(
      {
        quarantineId,
        status: 'quarantined',
        threatCode: scan.threatCode,
        reason: scan.reason,
        sha256: scan.sha256,
        sizeBytes: scan.scannedBytes,
        sanitizedFileName: path.basename(originalName).replace(/[^\w.\-]/g, '_').slice(0, 120),
        quarantinedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    {mode: 0o600},
  );
  return {quarantineId};
}

export function countQuarantinedFiles(dataBaseDir: string): number {
  const quarantineBase = path.resolve(dataBaseDir, 'quarantine');
  if (!fs.existsSync(quarantineBase)) return 0;
  let count = 0;
  try {
    for (const entry of fs.readdirSync(quarantineBase, {withFileTypes: true})) {
      if (!entry.isDirectory()) continue;
      const subDir = path.join(quarantineBase, entry.name);
      for (const file of fs.readdirSync(subDir)) {
        if (file.endsWith('.meta.json')) count += 1;
      }
    }
  } catch {
    return 0;
  }
  return count;
}

// --- 2. Tiered Sliding-Window Rate Limiter ---

interface RateBucket {
  windowStart: number;
  count: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxBuckets?: number;
  keyPrefix?: string;
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, RateBucket>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly maxBuckets: number;
  private readonly keyPrefix: string;

  constructor(options: RateLimiterOptions) {
    this.windowMs = options.windowMs;
    this.maxRequests = options.maxRequests;
    this.maxBuckets = options.maxBuckets ?? 2000;
    this.keyPrefix = options.keyPrefix ?? 'rl';
  }

  public check(key: string, nowMs = Date.now()): {
    allowed: boolean;
    limit: number;
    remaining: number;
    retryAfterSec: number;
  } {
    const fullKey = `${this.keyPrefix}:${key}`;
    const existing = this.buckets.get(fullKey);
    if (!existing || nowMs - existing.windowStart >= this.windowMs) {
      this.buckets.set(fullKey, {windowStart: nowMs, count: 1});
      if (this.buckets.size > this.maxBuckets) {
        this.prune(nowMs);
      }
      return {
        allowed: true,
        limit: this.maxRequests,
        remaining: Math.max(0, this.maxRequests - 1),
        retryAfterSec: 0,
      };
    }

    if (existing.count >= this.maxRequests) {
      const retryAfterMs = Math.max(1000, this.windowMs - (nowMs - existing.windowStart));
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - existing.count),
      retryAfterSec: 0,
    };
  }

  private prune(nowMs: number): void {
    for (const [k, bucket] of this.buckets) {
      if (nowMs - bucket.windowStart >= this.windowMs) {
        this.buckets.delete(k);
      }
    }
  }

  public middleware(keyFn?: (req: Request) => string) {
    return (req: Request, res: Response, next: NextFunction) => {
      const key = keyFn ? keyFn(req) : extractClientKey(req);
      const verdict = this.check(key);
      res.setHeader('X-RateLimit-Limit', String(verdict.limit));
      res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
      if (!verdict.allowed) {
        res.setHeader('Retry-After', String(verdict.retryAfterSec));
        res.status(429).json({
          error: 'Too many requests. Please slow down and try again shortly.',
          retryAfterSec: verdict.retryAfterSec,
        });
        return;
      }
      next();
    };
  }
}

export function extractClientKey(req: Request): string {
  const authed = (req as {authedUser?: {uid?: string}}).authedUser;
  if (authed?.uid) return `uid:${authed.uid}`;
  const fwd = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown')
    .split(',')[0]
    .trim()
    .slice(0, 64);
  return `ip:${fwd || 'unknown'}`;
}

// --- 3. Bounded Concurrency Limiter for Heavy AI / Compute Work ---

export class ConcurrencyLimiter {
  private active = 0;
  private readonly maxConcurrent: number;

  constructor(maxConcurrent: number) {
    this.maxConcurrent = Math.max(1, maxConcurrent);
  }

  public get inFlight(): number {
    return this.active;
  }

  public acquire(): boolean {
    if (this.active >= this.maxConcurrent) return false;
    this.active += 1;
    return true;
  }

  public release(): void {
    this.active = Math.max(0, this.active - 1);
  }

  public middleware() {
    return (_req: Request, res: Response, next: NextFunction) => {
      if (!this.acquire()) {
        res.setHeader('Retry-After', '5');
        res.status(503).json({
          error: 'AI services are briefly busy handling requests. Please try again in a few seconds.',
        });
        return;
      }
      let released = false;
      const done = () => {
        if (released) return;
        released = true;
        this.release();
      };
      res.once('finish', done);
      res.once('close', done);
      next();
    };
  }
}

// --- 4. Security Headers, Origin Verification & Structured Request Logger ---

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  const requestId = crypto.randomUUID();
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  // Preserve Google Sign-In popup communication and AI Studio iframe embedding compatibility
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
}

export function sameOriginGuardMiddleware(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== 'string') {
    // Allow non-browser API clients / Bearer-authenticated server calls without Origin
    next();
    return;
  }
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!hostHeader) {
    next();
    return;
  }
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const isLocalLoopback =
      (originHost.startsWith('localhost:') || originHost.startsWith('127.0.0.1:')) &&
      (hostHeader.startsWith('localhost:') || hostHeader.startsWith('127.0.0.1:'));
    if (originHost === hostHeader || isLocalLoopback) {
      next();
      return;
    }
  } catch {
    // Invalid Origin URL falls through to rejection
  }
  res.status(403).json({error: 'Cross-origin state-changing request rejected.'});
}

export function structuredRequestLogger(req: Request, res: Response, next: NextFunction): void {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  const startedAt = Date.now();
  res.once('finish', () => {
    const durationMs = Date.now() - startedAt;
    // Log errors and slow requests without PII, tokens, or request bodies
    if (res.statusCode >= 400 || durationMs >= 1200) {
      const entry = {
        level: res.statusCode >= 500 ? 'error' : 'warn',
        event: 'api_request',
        requestId: res.getHeader('X-Request-Id') || '',
        method: req.method,
        path: redactSensitiveText(req.path, 120),
        status: res.statusCode,
        durationMs,
        timestamp: new Date().toISOString(),
      };
      console.warn('[structured-log]', JSON.stringify(entry));
    }
  });
  next();
}

// --- 5. ETag Helper for Conditional 304 Responses ---

export function computeWeakEtag(payload: string): string {
  const hash = crypto.createHash('sha1').update(payload).digest('hex').slice(0, 16);
  return `W/"${hash}-${Buffer.byteLength(payload, 'utf8').toString(16)}"`;
}

export function respondIfEtagMatches(req: Request, res: Response, etag: string): boolean {
  const ifNoneMatch = req.headers['if-none-match'];
  res.setHeader('ETag', etag);
  if (typeof ifNoneMatch === 'string' && ifNoneMatch.split(',').some((t) => t.trim() === etag || t.trim() === '*')) {
    res.status(304).end();
    return true;
  }
  return false;
}
