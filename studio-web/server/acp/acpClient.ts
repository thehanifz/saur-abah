import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import EventEmitter from 'node:events';
import path from 'node:path';
import readline from 'node:readline';
import {
  ALLOWED_PIPELINE_SCRIPTS,
  SAUR_ABAH_ROOT,
  isPathInsideDir,
  isSensitiveWorkspacePath,
} from '../config';

const SAFE_ENV_ALLOWLIST = new Set([
  'PATH',
  'HOME',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
  'TERM',
  'TZ',
  'NODE_ENV',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'NO_PROXY',
]);

const READ_TOOLS = new Set([
  'read_file',
  'view_file',
  'list_dir',
  'find_by_name',
  'grep_search',
  'search_files',
]);

const WRITE_TOOLS = new Set(['write_file', 'edit_file', 'replace_file']);
const EXEC_TOOLS = new Set(['run_command', 'execute', 'terminal', 'bash']);

const FORBIDDEN_STRING_PATTERNS = [
  /(?:^|[\s"'`(])(\/etc|\/root|\/home|\/var|\/proc|\/tmp\/\.|~\/|\.\.(?:\/|\\))/i,
  /\.gemini/i,
  /\.ssh/i,
  /(?:^|[\/\\\s])\.env(?:\.|$|\s)/i,
  /printenv|\bexport\s+[A-Z0-9_]+=/i,
];

const SHELL_METACHAR_RE = /[;&|`$><\r\n]/;

export interface PermissionDecision {
  allow: boolean;
  reason: string;
  toolName: string;
}

export interface AcpClientOptions {
  workspaceDir?: string;
  allowPipelineExec?: boolean;
  promptTimeoutMs?: number;
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  timer: NodeJS.Timeout;
}

function collectStringsRecursive(
  val: unknown,
  bucket: Array<{ kind: 'path' | 'text'; value: string }>,
  depth = 0
): void {
  if (depth > 5 || val === null || val === undefined) return;
  if (typeof val === 'string') {
    const t = val.trim();
    if (t) bucket.push({ kind: 'text', value: t });
    return;
  }
  if (Array.isArray(val)) {
    for (const item of val) collectStringsRecursive(item, bucket, depth + 1);
    return;
  }
  if (typeof val === 'object') {
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (typeof v === 'string') {
        const keyLower = k.toLowerCase();
        const t = v.trim();
        if (!t) continue;
        const isPathKey =
          keyLower.includes('path') ||
          keyLower.includes('dir') ||
          keyLower.includes('file') ||
          keyLower.includes('target') ||
          keyLower.includes('uri') ||
          keyLower.includes('cwd') ||
          keyLower.includes('root');
        bucket.push({ kind: isPathKey ? 'path' : 'text', value: t });
      } else {
        collectStringsRecursive(v, bucket, depth + 1);
      }
    }
  }
}

function extractCandidatePaths(params: Record<string, any>): string[] {
  const paths: string[] = [];
  const tc = params?.toolCall || {};

  if (Array.isArray(tc.locations)) {
    for (const loc of tc.locations) {
      if (typeof loc === 'string' && loc.trim()) paths.push(loc.trim());
      else if (loc && typeof loc.path === 'string' && loc.path.trim()) paths.push(loc.path.trim());
      else if (loc && typeof loc.uri === 'string' && loc.uri.trim()) {
        paths.push(loc.uri.replace(/^file:\/\//i, '').trim());
      }
    }
  }

  const bucket: Array<{ kind: 'path' | 'text'; value: string }> = [];
  collectStringsRecursive(tc.rawInput, bucket);
  for (const item of bucket) {
    const clean = item.value.replace(/^file:\/\//i, '').trim();
    if (item.kind === 'path' || /^file:\/\//i.test(item.value)) {
      paths.push(clean);
    }
  }
  return [...new Set(paths)];
}

function normalizeToolName(params: Record<string, any>): string {
  const tc = params?.toolCall || {};
  for (const cand of [tc.toolName, tc.name, tc.title, params?.toolName, params?.name]) {
    if (typeof cand === 'string' && cand.trim()) {
      return cand.trim().toLowerCase();
    }
  }
  return '';
}

function tokenizeCommand(cmd: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < cmd.length; i += 1) {
    const ch = cmd[i];
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) {
        tokens.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur) tokens.push(cur);
  return tokens;
}

/**
 * Strictly validate that a command executes only an allowlisted saur-abah pipeline script or pytest.
 */
export function isAllowedPipelineCommand(rawCmd: string, rootDir = SAUR_ABAH_ROOT): { ok: boolean; reason: string } {
  const cmd = String(rawCmd || '').trim();
  if (!cmd) return { ok: false, reason: 'Perintah kosong ditolak.' };
  if (SHELL_METACHAR_RE.test(cmd)) {
    return { ok: false, reason: 'Operator shell chaining / redirection (;|&$`><) ditolak.' };
  }

  const tokens = tokenizeCommand(cmd);
  if (tokens.length === 0) return { ok: false, reason: 'Token perintah kosong.' };

  let idx = 0;
  // Optional cd <rootDir> not chained since && is blocked; direct wrapper allowed
  const execTok = path.basename(tokens[idx]);
  if (execTok === 'safe_run.sh') {
    const fullWrap = path.resolve(rootDir, tokens[idx]);
    if (!isPathInsideDir(path.join(rootDir, 'scripts'), fullWrap)) {
      return { ok: false, reason: 'Wrapper safe_run.sh harus berada di scripts/.' };
    }
    idx += 1;
    if (idx >= tokens.length) return { ok: false, reason: 'Argumen script setelah safe_run.sh kosong.' };
  }

  const runnerTok = tokens[idx];
  const runnerBase = path.basename(runnerTok);
  if (runnerBase === 'pytest') {
    const target = tokens[idx + 1];
    if (target && !isPathInsideDir(path.join(rootDir, 'tests'), path.resolve(rootDir, target))) {
      return { ok: false, reason: 'Target pytest harus di dalam folder tests/.' };
    }
    return { ok: true, reason: 'Perintah pytest pada tests/ diizinkan.' };
  }

  if (runnerBase === 'check_env.sh') {
    const scriptFull = path.resolve(rootDir, runnerTok);
    if (isPathInsideDir(path.join(rootDir, 'scripts'), scriptFull)) {
      return { ok: true, reason: 'Perintah scripts/check_env.sh diizinkan.' };
    }
  }

  if (runnerBase === 'bash' || runnerBase === 'sh') {
    const nextScript = tokens[idx + 1];
    if (!nextScript) return { ok: false, reason: 'bash/sh tanpa script allowlist ditolak.' };
    const nextBase = path.basename(nextScript);
    if (nextBase !== 'check_env.sh') {
      return { ok: false, reason: `Script shell "${nextBase}" tidak masuk allowlist.` };
    }
    const scriptFull = path.resolve(rootDir, nextScript);
    if (!isPathInsideDir(path.join(rootDir, 'scripts'), scriptFull)) {
      return { ok: false, reason: 'check_env.sh harus di dalam scripts/.' };
    }
    return { ok: true, reason: 'Perintah bash scripts/check_env.sh diizinkan.' };
  }

  if (runnerBase === 'python' || runnerBase === 'python3' || runnerBase === 'python3.11') {
    const scriptTok = tokens[idx + 1];
    if (!scriptTok || scriptTok.startsWith('-')) {
      return { ok: false, reason: 'Inline python -c / interaktif ditolak; gunakan file script pipeline.' };
    }
    const scriptBase = path.basename(scriptTok);
    if (!ALLOWED_PIPELINE_SCRIPTS.has(scriptBase)) {
      return { ok: false, reason: `Script Python "${scriptBase}" tidak masuk allowlist pipeline.` };
    }
    const scriptFull = path.resolve(rootDir, scriptTok);
    if (!isPathInsideDir(path.join(rootDir, 'scripts'), scriptFull)) {
      return { ok: false, reason: 'Script Python harus berada di folder scripts/.' };
    }
    return { ok: true, reason: `Eksekusi script pipeline "${scriptBase}" diizinkan.` };
  }

  return { ok: false, reason: `Binary "${runnerBase}" tidak termasuk allowlist eksekusi pipeline.` };
}

/**
 * Security-First Fail-Closed Permission Interceptor untuk session/request_permission dari agy acp.
 * Membatasi seluruh operasi file di dalam /mnt/nvme/saur-abah (melarang .env/rahasia sistem)
 * serta mengizinkan eksekusi script pipeline allowlist saja saat allowPipelineExec aktif.
 */
export function evaluatePermissionRequest(
  params: Record<string, any>,
  {
    rootDir = SAUR_ABAH_ROOT,
    allowPipelineExec = true,
  }: { rootDir?: string; allowPipelineExec?: boolean } = {}
): PermissionDecision {
  const tc = params?.toolCall || {};
  const kind = String(tc.kind || '').trim().toLowerCase();
  const toolName = normalizeToolName(params);
  const rawInput = (tc.rawInput && typeof tc.rawInput === 'object' ? tc.rawInput : {}) as Record<string, any>;

  const allBucket: Array<{ kind: 'path' | 'text'; value: string }> = [];
  collectStringsRecursive(rawInput, allBucket);
  if (typeof tc.title === 'string' && tc.title.trim()) {
    allBucket.push({ kind: 'text', value: tc.title.trim() });
  }

  for (const entry of allBucket) {
    for (const pat of FORBIDDEN_STRING_PATTERNS) {
      if (pat.test(entry.value)) {
        return {
          allow: false,
          toolName,
          reason: 'Referensi path sistem atau file sensitif (.env/.ssh/.gemini) ditolak.',
        };
      }
    }
  }

  // Validate all candidate paths stay strictly inside saur-abah root and avoid sensitive files
  const paths = extractCandidatePaths(params);
  for (const p of paths) {
    if (!isPathInsideDir(rootDir, p)) {
      return { allow: false, toolName, reason: `Path di luar workspace saur-abah ditolak: ${p}` };
    }
    if (isSensitiveWorkspacePath(rootDir, p)) {
      return { allow: false, toolName, reason: `Akses ke file/folder sensitif (.env/.git/.venv) ditolak: ${p}` };
    }
  }

  // 1. Read-only codebase/episode inspection
  if (READ_TOOLS.has(toolName) || kind === 'read') {
    if (paths.length === 0 && !rawInput.Query && !rawInput.query) {
      // Allow read only when scoped inside rootDir
      return { allow: true, toolName, reason: 'Inspeksi read-only workspace diizinkan.' };
    }
    return { allow: true, toolName, reason: `Baca workspace terverifikasi (${toolName}).` };
  }

  // 2. Write/Edit strictly confined to episodes/ or studio-web/.draft/ directory
  if (WRITE_TOOLS.has(toolName) || kind === 'edit' || kind === 'write') {
    const episodesRoot = path.join(rootDir, 'episodes');
    const draftRoot = path.join(rootDir, 'studio-web', '.draft');
    const targetPath = rawInput.Path || rawInput.path || rawInput.filePath || paths[0];
    const targetStr = targetPath ? String(targetPath) : '';
    const allowedTarget =
      Boolean(targetStr) &&
      (isPathInsideDir(episodesRoot, targetStr) || isPathInsideDir(draftRoot, targetStr));
    if (!allowedTarget) {
      return {
        allow: false,
        toolName,
        reason: 'Penulisan file oleh Co-Director hanya diizinkan di folder episodes/ atau studio-web/.draft/.',
      };
    }
    return { allow: true, toolName, reason: `Write/edit manifest/draf diizinkan (${toolName}).` };
  }

  // 3. Pipeline script execution (when user grants permission)
  if (EXEC_TOOLS.has(toolName) || kind === 'execute' || kind === 'terminal') {
    if (!allowPipelineExec) {
      return {
        allow: false,
        toolName,
        reason: 'Mode saat ini menonaktifkan eksekusi script pipeline oleh agent.',
      };
    }
    const cmdLine = String(rawInput.CommandLine || rawInput.command || rawInput.cmd || '').trim();
    const check = isAllowedPipelineCommand(cmdLine, rootDir);
    if (!check.ok) {
      return { allow: false, toolName, reason: check.reason };
    }
    return { allow: true, toolName, reason: check.reason };
  }

  return {
    allow: false,
    toolName,
    reason: `Tool "${toolName || kind || 'unknown'}" tidak masuk daftar izin (fail-closed).`,
  };
}

function pickPermissionOutcome(options: unknown, allow: boolean): Record<string, unknown> {
  const list = Array.isArray(options) ? options : [];
  if (allow) {
    const match =
      list.find((o) => o && (o.kind === 'allow_once' || o.kind === 'allow_always')) || list[0];
    return match?.optionId
      ? { outcome: { outcome: 'selected', optionId: match.optionId } }
      : { outcome: { outcome: 'cancelled' } };
  }
  const rejectOpt = list.find(
    (o) => o && (o.kind === 'reject_once' || o.kind === 'reject_always')
  );
  return rejectOpt?.optionId
    ? { outcome: { outcome: 'selected', optionId: rejectOpt.optionId } }
    : { outcome: { outcome: 'cancelled' } };
}

export class AcpClient extends EventEmitter {
  workspaceDir: string;
  allowPipelineExec: boolean;
  promptTimeoutMs: number;
  proc: ChildProcessWithoutNullStreams | null = null;
  rl: readline.Interface | null = null;
  nextId = 1;
  pending = new Map<number, PendingRpc>();
  stopped = false;
  initialized = false;

  constructor({
    workspaceDir = SAUR_ABAH_ROOT,
    allowPipelineExec = true,
    promptTimeoutMs = 15 * 60 * 1000,
  }: AcpClientOptions = {}) {
    super();
    this.workspaceDir = workspaceDir;
    this.allowPipelineExec = allowPipelineExec;
    this.promptTimeoutMs = promptTimeoutMs;
  }

  buildSanitizedEnv(): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {};
    for (const key of SAFE_ENV_ALLOWLIST) {
      const val = process.env[key];
      if (typeof val === 'string' && val.length > 0) env[key] = val;
    }
    return env;
  }

  async start(): Promise<void> {
    if (this.proc) return;
    this.proc = spawn(
      'agy',
      ['acp', '--stdio', '--disable-telemetry', '--include-default-customizations=false'],
      {
        cwd: this.workspaceDir,
        env: this.buildSanitizedEnv(),
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );

    this.rl = readline.createInterface({ input: this.proc.stdout });
    this.rl.on('line', (line) => this.handleStdoutLine(line));

    this.proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').trim();
      if (text) this.emit('stderr', text.slice(0, 400));
    });

    this.proc.on('exit', (code, signal) => {
      this.stopped = true;
      const err = new Error(`Proses agy acp berhenti (code=${code}, signal=${signal})`);
      for (const [, req] of this.pending) {
        clearTimeout(req.timer);
        req.reject(err);
      }
      this.pending.clear();
      this.emit('exit', { code, signal });
    });

    await this.sendRequest('initialize', {
      protocolVersion: 1,
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
      },
      clientInfo: { name: 'saur-abah-studio-web', version: '0.1.0' },
    });
    this.initialized = true;
  }

  private handleStdoutLine(line: string): void {
    const trimmed = String(line || '').trim();
    if (!trimmed) return;
    let msg: Record<string, any>;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }

    if (msg.id !== undefined && msg.method) {
      this.handleIncomingRequest(msg);
      return;
    }
    if (msg.method && msg.id === undefined) {
      if (msg.method === 'session/update') {
        this.emit('session-update', {
          sessionId: msg.params?.sessionId,
          update: msg.params?.update || {},
        });
      }
      return;
    }
    if (msg.id !== undefined && this.pending.has(msg.id)) {
      const entry = this.pending.get(msg.id)!;
      this.pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) {
        entry.reject(new Error(msg.error.message || 'ACP JSON-RPC error'));
      } else {
        entry.resolve(msg.result);
      }
    }
  }

  private handleIncomingRequest(msg: Record<string, any>): void {
    if (msg.method === 'session/request_permission') {
      const decision = evaluatePermissionRequest(msg.params, {
        rootDir: this.workspaceDir,
        allowPipelineExec: this.allowPipelineExec,
      });
      this.emit('permission-decision', decision);
      this.writeJson({
        jsonrpc: '2.0',
        id: msg.id,
        result: pickPermissionOutcome(msg.params?.options, decision.allow),
      });
      return;
    }

    this.writeJson({
      jsonrpc: '2.0',
      id: msg.id,
      error: { code: -32001, message: 'Unsupported RPC method from agent.' },
    });
  }

  private writeJson(payload: Record<string, unknown>): void {
    if (!this.proc || !this.proc.stdin || this.proc.stdin.destroyed) {
      throw new Error('ACP stdin tidak aktif.');
    }
    this.proc.stdin.write(JSON.stringify(payload) + '\n');
  }

  sendRequest(method: string, params: Record<string, unknown>, timeoutMs = 30000): Promise<any> {
    return new Promise((resolve, reject) => {
      if (!this.proc || this.stopped) {
        reject(new Error('Proses agy acp belum aktif atau sudah berhenti.'));
        return;
      }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`ACP timeout pada method ${method}`));
      }, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
      this.pending.set(id, { resolve, reject, timer });

      try {
        this.writeJson({ jsonrpc: '2.0', id, method, params });
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  async sessionNew(cwd = this.workspaceDir): Promise<{ sessionId: string }> {
    return this.sendRequest('session/new', { cwd, mcpServers: [] });
  }

  async sessionLoad(sessionId: string, cwd = this.workspaceDir): Promise<unknown> {
    return this.sendRequest('session/load', { sessionId, cwd, mcpServers: [] });
  }

  async sessionPrompt({
    sessionId,
    text,
    onChunk,
    onToolCall,
  }: {
    sessionId: string;
    text: string;
    onChunk?: (piece: string) => void;
    onToolCall?: (update: Record<string, any>) => void;
  }): Promise<{ text: string; result: unknown }> {
    let accumulated = '';
    const listener = ({ sessionId: evSid, update }: { sessionId?: string; update: Record<string, any> }) => {
      if (evSid && evSid !== sessionId) return;
      if (update.sessionUpdate === 'agent_message_chunk' && update.content?.type === 'text') {
        const piece = String(update.content.text || '');
        accumulated += piece;
        onChunk?.(piece);
      } else if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') {
        onToolCall?.(update);
      }
    };

    this.on('session-update', listener);
    try {
      const result = await this.sendRequest(
        'session/prompt',
        { sessionId, prompt: [{ type: 'text', text }] },
        this.promptTimeoutMs
      );
      return { text: accumulated.trim(), result };
    } catch (err) {
      if (err instanceof Error && err.message.includes('timeout')) {
        try {
          this.writeJson({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId } });
        } catch {
          // ignore
        }
      }
      throw err;
    } finally {
      this.removeListener('session-update', listener);
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    try {
      this.rl?.close();
    } catch {
      // ignore
    }
    if (!this.proc) return;
    const procRef = this.proc;
    this.proc = null;

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      procRef.once('exit', done);
      try {
        procRef.kill('SIGTERM');
      } catch {
        done();
      }
      setTimeout(() => {
        try {
          procRef.kill('SIGKILL');
        } catch {
          // ignore
        }
        done();
      }, 2000).unref();
    });
  }
}
