import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const IGNORED_DIRS = new Set(['node_modules', 'dist', '.git', '.data', '.aistudio', 'public']);
const SCANNED_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.html', '.css', '.md', '.yml', '.yaml', '.env']);

const SECRET_RULES = [
  {name: 'Google/Gemini API Key', re: /AIza[0-9A-Za-z\-_]{35}/g},
  {name: 'OpenAI/Anthropic-style Secret Key', re: /\bsk-[A-Za-z0-9\-_]{24,}\b/g},
  {name: 'GitHub Personal Access Token', re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g},
  {name: 'AWS Access Key ID', re: /\bAKIA[0-9A-Z]{16}\b/g},
  {name: 'Private Key Block', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g},
  {name: 'Hardcoded Bearer Token', re: /Bearer\s+eyJ[A-Za-z0-9\-_]{10,}\.[A-Za-z0-9\-_]{10,}\.[A-Za-z0-9\-_]{10,}/g},
  {name: 'Private Env Exposed to Vite', re: /\bVITE_(?:GEMINI_API_KEY|OPENAI_API_KEY|STRIPE_SECRET|SERVICE_ACCOUNT|PRIVATE_KEY)\b/g},
];

// Firebase Web API key is a scoped public browser key in firebase-applet-config.json (intentionally allowed per Firebase SDK design)
const ALLOWED_PUBLIC_CONFIG_FILES = new Set([
  'firebase-applet-config.json',
  '.env.example',
]);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), out);
    } else if (entry.isFile()) {
      const rel = path.relative(ROOT_DIR, path.join(dir, entry.name)).replace(/\\/g, '/');
      if (entry.name.startsWith('.env') && !entry.name.endsWith('.example')) {
        out.push({full: path.join(dir, entry.name), rel, isEnvFile: true});
        continue;
      }
      if (entry.name.startsWith('.env') && entry.name.endsWith('.example')) {
        out.push({full: path.join(dir, entry.name), rel, isEnvFile: false});
        continue;
      }
      if (SCANNED_EXTS.has(path.extname(entry.name).toLowerCase())) {
        out.push({full: path.join(dir, entry.name), rel, isEnvFile: false});
      }
    }
  }
  return out;
}

const files = walk(ROOT_DIR);
const findings = [];

for (const file of files) {
  if (ALLOWED_PUBLIC_CONFIG_FILES.has(file.rel)) continue;
  if (file.rel === 'scripts/secret-scan.mjs') continue;

  let text = '';
  try {
    text = fs.readFileSync(file.full, 'utf8');
  } catch {
    continue;
  }

  if (file.isEnvFile) {
    findings.push({file: file.rel, rule: 'Unexpected .env file in workspace', line: 1});
    continue;
  }

  for (const rule of SECRET_RULES) {
    rule.re.lastIndex = 0;
    const match = rule.re.exec(text);
    if (match) {
      const line = text.slice(0, match.index).split('\n').length;
      findings.push({file: file.rel, rule: rule.name, line});
    }
  }
}

console.log(`[secret-scan] Scanned ${files.length} source/config files.`);
if (findings.length > 0) {
  console.error(`[secret-scan] FAIL: ${findings.length} potential secret exposure(s) found:`);
  for (const f of findings) {
    console.error(`  - ${f.file}:${f.line} (${f.rule})`);
  }
  process.exit(1);
}
console.log('[secret-scan] PASS: Zero exposed private secrets detected.');
