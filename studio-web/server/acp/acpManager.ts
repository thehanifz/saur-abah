import { SAUR_ABAH_ROOT } from '../config';
import { AcpClient, type PermissionDecision } from './acpClient';

export interface AcpEventPayload {
  type: 'chunk' | 'tool_call' | 'permission' | 'status' | 'done' | 'error';
  sessionKey: string;
  data: Record<string, unknown>;
}

interface AcpSessionEntry {
  sessionKey: string;
  client: AcpClient;
  acpSessionId: string | null;
  allowPipelineExec: boolean;
  busy: boolean;
  lastActiveAt: number;
  idleTimer: NodeJS.Timeout | null;
}

const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const MAX_CONCURRENT = 2;

export function buildDirectorSystemPrompt({
  episodeId,
  userText,
  allowPipelineExec,
}: {
  episodeId: string;
  userText: string;
  allowPipelineExec: boolean;
}): string {
  const execRules = allowPipelineExec
    ? [
        '- Izin eksekusi pipeline AKTIF: Anda BOLEH menjalankan script validasi/produksi via run_command menggunakan `./scripts/safe_run.sh` atau `.venv/bin/python`:',
        '  * Stage 1: `.venv/bin/python scripts/01_manifest.py --episode-id ' + episodeId + ' --strict-visual`',
        '  * Stage 2: `./scripts/safe_run.sh .venv/bin/python scripts/02_audio_base.py --episode-id ' + episodeId + ' --engine auto`',
        '  * Stage 3 (Kaggle GPU): `./scripts/safe_run.sh .venv/bin/python scripts/03_kaggle_burst.py --episode-id ' + episodeId + '`',
        '  * Stage 4 (Render): `./scripts/safe_run.sh .venv/bin/python scripts/04_render_scenes.py --episode-id ' + episodeId + ' --engine fast --force`',
        '  * Stage 5 (Mix): `./scripts/safe_run.sh .venv/bin/python scripts/05_final_mix.py --episode-id ' + episodeId + '`',
      ].join('\n')
    : '- Mode saat ini HANYA membaca panduan & menulis/mengedit file manifest di `episodes/' +
      episodeId +
      '/episode_manifest.json` (jangan menjalankan run_command).';

  return [
    '[Peran & Panduan Proyek: Sutradara & Penulis Naskah "Cerita dari Abah"]',
    '- Workspace aktif: /mnt/nvme/saur-abah.',
    '- Referensi wajib yang tersedia di root workspace: `prd_cerita_dari_abah.md`, `skill_voice_director_tts.md`, `skill_visual_director.md`, dan `system_constraints_hardware_guardrails.md`.',
    '- Gunakan pemisahan `tts_text` (ejaan fonetik seperti `waifai`, tag `<laugh>`/`<sigh>`) dan `display_text` (ejaan baku seperti `Wi-Fi`, `enggak`, `temen-temen`).',
    '- Penuhi 5 Hukum Visual Director: beats 3–5.5s, dekomposisi `elements[]` (#FFFFFF, tanpa teks/watermark), dukung `sync_keyword` agar gambar tidak mendahului suara, kamera `speaker_locked` (`complaining`/`surprised`/`mischievous`/`punchline`/`closing`), dan tidak ada pengulangan aset lintas scene.',
    `- Target episode aktif: \`episodes/${episodeId}/episode_manifest.json\`.`,
    execRules,
    '- JANGAN pernah membaca/mencetak `.env` atau token API.',
    '',
    '[Permintaan User]',
    userText,
  ].join('\n');
}

class AcpManager {
  private sessions = new Map<string, AcpSessionEntry>();
  private subscribers = new Map<string, Set<(ev: AcpEventPayload) => void>>();

  subscribe(sessionKey: string, cb: (ev: AcpEventPayload) => void): () => void {
    let set = this.subscribers.get(sessionKey);
    if (!set) {
      set = new Set();
      this.subscribers.set(sessionKey, set);
    }
    set.add(cb);
    return () => {
      set?.delete(cb);
    };
  }

  private emitEvent(ev: AcpEventPayload): void {
    const subs = this.subscribers.get(ev.sessionKey);
    if (!subs) return;
    for (const cb of subs) cb(ev);
  }

  private clearTimer(entry: AcpSessionEntry): void {
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
  }

  private scheduleIdle(entry: AcpSessionEntry): void {
    this.clearTimer(entry);
    entry.idleTimer = setTimeout(() => {
      if (!entry.busy) {
        void this.stopSession(entry.sessionKey);
      }
    }, IDLE_TIMEOUT_MS);
    entry.idleTimer.unref();
  }

  getStatus(sessionKey: string): { active: boolean; busy: boolean; acpSessionId: string | null; allowPipelineExec: boolean } {
    const entry = this.sessions.get(sessionKey);
    return {
      active: Boolean(entry && !entry.client.stopped),
      busy: Boolean(entry?.busy),
      acpSessionId: entry?.acpSessionId ?? null,
      allowPipelineExec: Boolean(entry?.allowPipelineExec),
    };
  }

  async stopSession(sessionKey: string): Promise<void> {
    const entry = this.sessions.get(sessionKey);
    if (!entry) return;
    this.clearTimer(entry);
    this.sessions.delete(sessionKey);
    await entry.client.stop();
    this.emitEvent({
      type: 'status',
      sessionKey,
      data: { active: false, busy: false, message: 'Sesi AI Director dihentikan.' },
    });
  }

  private async evictOldestIfNeeded(): Promise<void> {
    if (this.sessions.size < MAX_CONCURRENT) return;
    let oldest: AcpSessionEntry | null = null;
    for (const e of this.sessions.values()) {
      if (e.busy) continue;
      if (!oldest || e.lastActiveAt < oldest.lastActiveAt) oldest = e;
    }
    if (!oldest) {
      throw new Error('Kapasitas proses agy acp sedang penuh; tunggu sesi lain selesai.');
    }
    await this.stopSession(oldest.sessionKey);
  }

  private async getOrCreateEntry(sessionKey: string, allowPipelineExec: boolean): Promise<{ entry: AcpSessionEntry; isFresh: boolean }> {
    const existing = this.sessions.get(sessionKey);
    if (existing && !existing.client.stopped) {
      if (existing.busy) {
        throw new Error('AI Director masih memproses permintaan sebelumnya.');
      }
      if (existing.allowPipelineExec === allowPipelineExec) {
        existing.lastActiveAt = Date.now();
        this.scheduleIdle(existing);
        return { entry: existing, isFresh: !existing.acpSessionId };
      }
      await this.stopSession(sessionKey);
    }

    await this.evictOldestIfNeeded();

    const client = new AcpClient({
      workspaceDir: SAUR_ABAH_ROOT,
      allowPipelineExec,
      promptTimeoutMs: allowPipelineExec ? 15 * 60 * 1000 : 180 * 1000,
    });

    const entry: AcpSessionEntry = {
      sessionKey,
      client,
      acpSessionId: null,
      allowPipelineExec,
      busy: false,
      lastActiveAt: Date.now(),
      idleTimer: null,
    };

    client.on('permission-decision', (decision: PermissionDecision) => {
      this.emitEvent({
        type: 'permission',
        sessionKey,
        data: { ...decision },
      });
    });

    client.on('exit', () => {
      if (this.sessions.get(sessionKey) === entry) {
        this.clearTimer(entry);
        this.sessions.delete(sessionKey);
      }
    });

    this.sessions.set(sessionKey, entry);
    try {
      await client.start();
      const created = await client.sessionNew(SAUR_ABAH_ROOT);
      entry.acpSessionId = created.sessionId;
      this.scheduleIdle(entry);
      return { entry, isFresh: true };
    } catch (err) {
      this.clearTimer(entry);
      this.sessions.delete(sessionKey);
      await client.stop().catch(() => {});
      throw err;
    }
  }

  async sendPrompt({
    sessionKey,
    episodeId,
    text,
    allowPipelineExec = true,
  }: {
    sessionKey: string;
    episodeId: string;
    text: string;
    allowPipelineExec?: boolean;
  }): Promise<{ reply: string; acpSessionId: string }> {
    const { entry, isFresh } = await this.getOrCreateEntry(sessionKey, allowPipelineExec);
    entry.busy = true;
    entry.lastActiveAt = Date.now();
    this.clearTimer(entry);

    this.emitEvent({
      type: 'status',
      sessionKey,
      data: { active: true, busy: true, acpSessionId: entry.acpSessionId },
    });

    const promptText = isFresh
      ? buildDirectorSystemPrompt({ episodeId, userText: text, allowPipelineExec })
      : text;

    try {
      const res = await entry.client.sessionPrompt({
        sessionId: entry.acpSessionId!,
        text: promptText,
        onChunk: (piece) => {
          this.emitEvent({ type: 'chunk', sessionKey, data: { text: piece } });
        },
        onToolCall: (update) => {
          this.emitEvent({
            type: 'tool_call',
            sessionKey,
            data: {
              title: update.title || update.toolName || 'tool',
              status: update.status || 'running',
            },
          });
        },
      });
      this.emitEvent({ type: 'done', sessionKey, data: { text: res.text } });
      return { reply: res.text, acpSessionId: entry.acpSessionId! };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.emitEvent({ type: 'error', sessionKey, data: { error: msg } });
      throw err;
    } finally {
      entry.busy = false;
      entry.lastActiveAt = Date.now();
      if (this.sessions.get(sessionKey) === entry) {
        this.scheduleIdle(entry);
      }
      this.emitEvent({
        type: 'status',
        sessionKey,
        data: { active: true, busy: false, acpSessionId: entry.acpSessionId },
      });
    }
  }
}

export const acpManager = new AcpManager();
