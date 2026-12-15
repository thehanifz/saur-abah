import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const STUDIO_WEB_DIR = path.resolve(__dirname, '..');
export const SAUR_ABAH_ROOT = path.resolve(STUDIO_WEB_DIR, '..');
export const DOTENV_PATH = path.join(SAUR_ABAH_ROOT, '.env');
export const EPISODES_DIR = path.join(SAUR_ABAH_ROOT, 'episodes');
export const ASSETS_SHARED_DIR = path.join(SAUR_ABAH_ROOT, 'assets-shared');
export const SCRIPTS_DIR = path.join(SAUR_ABAH_ROOT, 'scripts');
export const SAFE_RUN_SH = path.join(SCRIPTS_DIR, 'safe_run.sh');
export const DIST_WEB_DIR = path.join(STUDIO_WEB_DIR, 'dist', 'web');

export function loadWorkspaceDotenv(envPath = DOTENV_PATH): void {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice(7).trim();
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!key || process.env[key] !== undefined) continue;
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadWorkspaceDotenv();

export const HOST = (process.env.STUDIO_HOST || process.env.HOST || '127.0.0.1').trim() || '127.0.0.1';
export const PORT = Number(process.env.STUDIO_PORT || process.env.PORT || 4200);
export const WEB_STUDIO_TOKEN = (process.env.WEB_STUDIO_TOKEN || '').trim();

export const SAFE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

export const ALLOWED_PIPELINE_SCRIPTS = new Set([
  '01_manifest.py',
  '02_audio_base.py',
  '03_kaggle_burst.py',
  '04_render_scenes.py',
  '05_final_mix.py',
  'init_shared_assets.py',
  'check_env.sh',
]);

export function resolveVenvPython(): string {
  const venvPy = path.join(SAUR_ABAH_ROOT, '.venv', 'bin', 'python');
  if (fs.existsSync(venvPy)) return venvPy;
  return 'python3';
}

export function validateSafeId(id: string, label = 'id'): string {
  const cleaned = String(id || '').trim();
  if (!SAFE_ID_RE.test(cleaned)) {
    throw new Error(`${label} tidak valid: hanya boleh huruf, angka, '-', '_' (maks 64 karakter).`);
  }
  return cleaned;
}

export function safeRealpath(targetPath: string): string {
  if (fs.existsSync(targetPath)) {
    return fs.realpathSync(targetPath);
  }
  const parent = path.dirname(targetPath);
  const base = path.basename(targetPath);
  if (fs.existsSync(parent)) {
    return path.join(fs.realpathSync(parent), base);
  }
  return path.resolve(targetPath);
}

/**
 * Strictly enforce directory containment (anti path-traversal & symlink escape).
 */
export function isPathInsideDir(rootDir: string, candidatePath: string): boolean {
  if (!rootDir || !candidatePath || typeof candidatePath !== 'string') return false;
  try {
    const resolvedRoot = safeRealpath(path.resolve(rootDir));
    const resolvedTarget = path.isAbsolute(candidatePath)
      ? safeRealpath(candidatePath)
      : safeRealpath(path.resolve(rootDir, candidatePath));
    if (resolvedTarget === resolvedRoot) return true;
    return resolvedTarget.startsWith(resolvedRoot + path.sep);
  } catch {
    return false;
  }
}

export function isSensitiveWorkspacePath(rootDir: string, candidatePath: string): boolean {
  if (!candidatePath) return true;
  try {
    const resolvedRoot = safeRealpath(path.resolve(rootDir));
    const resolvedTarget = path.isAbsolute(candidatePath)
      ? safeRealpath(candidatePath)
      : safeRealpath(path.resolve(rootDir, candidatePath));
    const rel = path.relative(resolvedRoot, resolvedTarget);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return true;
    const segments = rel.split(path.sep);
    return segments.some(
      (seg) =>
        seg === '.env' ||
        seg.startsWith('.env.') ||
        seg === '.git' ||
        seg === '.venv' ||
        seg === '.agents' ||
        seg === 'node_modules'
    );
  } catch {
    return true;
  }
}
