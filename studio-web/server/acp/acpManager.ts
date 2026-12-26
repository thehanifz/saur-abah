import fs from 'node:fs';
import path from 'node:path';
import { EPISODES_DIR, SAUR_ABAH_ROOT, isPathInsideDir, validateSafeId } from '../config';
import { AcpClient, type PermissionDecision } from './acpClient';

export type AcpTaskMode = 'script' | 'visual' | 'scene_revision';

export interface AcpHistoryMessage {
  role: 'user' | 'assistant' | 'system';
  text: string;
  ts: number;
  mode?: AcpTaskMode;
}

export interface AcpHistoryData {
  acpSessionId: string | null;
  messages: AcpHistoryMessage[];
}

export interface AcpModeForm {
  durationMode?: 'short_90s' | 'long_13m_20scenes';
  tone?: string;
  bgTheme?: 'paper_warm' | 'dark_editorial' | 'alternating';
  beatPacing?: '3-4s_snappy' | '4-5.5s_calm';
  allow3d?: boolean;
}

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
const DRAFT_ACP_HISTORY_PATH = path.join(SAUR_ABAH_ROOT, 'studio-web', '.draft', 'acp_history.json');

export function resolveHistoryFilePath({
  episodeId,
  isDraft,
}: {
  episodeId?: string;
  isDraft?: boolean;
}): string {
  if (isDraft || !episodeId) {
    return DRAFT_ACP_HISTORY_PATH;
  }
  const safeEp = validateSafeId(episodeId, 'episode_id');
  const epDir = path.join(EPISODES_DIR, safeEp);
  const target = path.join(epDir, 'acp_history.json');
  if (!isPathInsideDir(EPISODES_DIR, target)) {
    throw new Error('Path riwayat Co-Director ditolak.');
  }
  return target;
}

export function readAcpHistory({
  episodeId,
  isDraft,
}: {
  episodeId?: string;
  isDraft?: boolean;
}): AcpHistoryData {
  const filePath = resolveHistoryFilePath({ episodeId, isDraft });
  try {
    if (!fs.existsSync(filePath)) return { acpSessionId: null, messages: [] };
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Partial<AcpHistoryData>;
    return {
      acpSessionId: typeof parsed.acpSessionId === 'string' ? parsed.acpSessionId : null,
      messages: Array.isArray(parsed.messages) ? parsed.messages.slice(-80) : [],
    };
  } catch {
    return { acpSessionId: null, messages: [] };
  }
}

function writeAcpHistory(
  target: { episodeId?: string; isDraft?: boolean },
  data: AcpHistoryData
): void {
  const filePath = resolveHistoryFilePath(target);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const trimmed: AcpHistoryData = {
    acpSessionId: data.acpSessionId,
    messages: data.messages.slice(-80),
  };
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(trimmed, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

export function clearAcpHistory(target: { episodeId?: string; isDraft?: boolean }): void {
  const filePath = resolveHistoryFilePath(target);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

export function migrateDraftHistoryToEpisode(episodeId: string): AcpHistoryData {
  const draft = readAcpHistory({ isDraft: true });
  if (draft.messages.length > 0 || draft.acpSessionId) {
    writeAcpHistory({ episodeId, isDraft: false }, draft);
  }
  clearAcpHistory({ isDraft: true });
  return draft;
}

export function buildModeTaskSection({
  mode = 'script',
  episodeId,
  isDraft = false,
  sceneId,
  form = {},
}: {
  mode?: AcpTaskMode;
  episodeId?: string;
  isDraft?: boolean;
  sceneId?: string;
  form?: AcpModeForm;
}): string {
  const targetRel = isDraft
    ? 'studio-web/.draft/draft_manifest.json'
    : `episodes/${validateSafeId(String(episodeId || ''), 'episode_id')}/episode_manifest.json`;

  if (mode === 'script') {
    const isLong = form.durationMode === 'long_13m_20scenes';
    const durLabel = isLong
      ? 'Long-Form ~14-16 menit (16:9 horizontal, resolution: [1920, 1080], 14-16 scene s01..s14/s16 @ 50-60s)'
      : 'Short 2-3 menit (9:16 portrait vertikal, resolution: [1080, 1920], 4-6 scene s01..s06, total ±220-300 kata)';
    const formatRule = isLong
      ? '- ATURAN FORMAT LONG-FORM 16:9 + COLD-OPEN HOOK B&W OTOMATIS (STANDAR MUSE): Set `"resolution": [1920, 1080]` dan `"fps": 24`. Target 14-16 scene berdurasi 50-60 detik/scene (1 WAV utuh per scene), dengan `s01` sebagai pembuka hangat (`scene_role: "intro"`)—cold-open teaser B&W (1-2 klip inti cerita <= 20s polos + flash) dibuat renderer sebelum `s01` dari `hook_line_ids`, atau otomatis dari scene `climax`/`story` bila kosong. `studio_podcast` otomatis memakai stage vektor `SaungStudioSvg` (`"visual_props": {}`), alur inti bergantian studio (~30%) & `motion_graphic` (~70%, jumlah beat mengikuti isi cerita & durasi scene), serta penutup di scene terakhir (`scene_role: "closing"`).'
      : '- ATURAN FORMAT SHORT 9:16 (2-3 MENIT): Set `"resolution": [1080, 1920]` dan `"fps": 24`. Buat 4-6 scene padat (±40-55 kata per scene, total ±220-300 kata ≈ 2-3 menit): `s01` (`scene_role: "hook"` atau langsung konflik) WAJIB tanpa basa-basi dalam 3 detik pertama (cold-open B&W <= 20s dari `hook_line_ids`/otomatis juga disisipkan sebelum `s01` bila tidak ada `hook_source_scene_id` eksplisit), lalu `s02..s05` bergantian studio & motion cepat menggunakan perumpamaan sehari-hari yang familiar, dan `s06`/`s04` (`scene_role: "closing"`) punchline + CTA singkat. Studio scene otomatis memakai stage vektor `SaungStudioSvg` (`"visual_props": {}`).';
    const openingRule = isLong
      ? '- OPENING & DINAMIKA 2 ARAH (WAJIB LONG-FORM): Scene 1 (`s01`) DILARANG langsung menanyakan inti topik di baris pertama—awali dengan basa-basi & bercanda hangat suasana Saung lebih dulu baru mengalir ke premis. Podcast bersifat obrolan general 2 arah: bukan melulu Cucu bertanya dan Abah menjawab, melainkan **Cucu (`Jang`) juga aktif menjelaskan** teknologi modern/konsep digital yang di luar pemahaman generasi Abah.'
      : '- OPENING HOOK & DINAMIKA 2 ARAH (WAJIB SHORT 9:16): DILARANG basa-basi di `s01`—baris pertama langsung memicu konflik/hook. Tetap pertahankan obrolan 2 arah setara antara Abah dan Ujang (`Jang`).';
    const tone = (form.tone || 'hangat nostalgic & komedi ringan').trim();
    return [
      '[MODE AKTIF: 1. IDE & NASKAH DIALOG SAJA]',
      `- File target WAJIB ditulis langsung via write_file/edit_file: ${targetRel}`,
      `- Target durasi & format: ${durLabel}`,
      formatRule,
      `- Nuansa cerita: ${tone}`,
      isDraft
        ? `- Mode Draf Baru: Buat otomatis \`title\` episode yang menarik dan set \`"episode_id": "draft_preview"\`, \`"fps": 24\`, \`"resolution": ${isLong ? '[1920, 1080]' : '[1080, 1920]'}\`, \`"assets_to_generate": []\`, lalu isi lengkap array \`scenes[]\`.`
        : '- Pertahankan `episode_id` yang sudah ada.',
      '- ATURAN KETAT MODE INI: Fokus menulis `scenes[].dialogues[]` (`line_id`, `speaker`, `emotion`, `gimmick`, `tts_text`, `display_text`, `pause_after_ms`, dan opsional `look_at_camera: true` maksimal 1–2 baris per episode, hanya untuk kalimat yang ditujukan ke penonton) serta kerangka `scene_id`, `scene_role`, `visual_props` (`{}` untuk `studio_podcast`), dan `type` (`studio_podcast` / `motion_graphic`).',
      openingRule,
      '- KUNCI KARAKTER (`character_lock.md`):',
      '  * Abah (`Algenib`): jenaka lewat celetukan, plesetan kata, dan analogi lucu yang muncul alami, tanpa kuota per scene dan TANPA tebak-tebakan (bukan penceramah kaku dan bukan jokes bapak-bapak generik), ahli sejarah (era 1960–1990-an), serta ahli peribahasa Indonesia & paribasa Sunda (langsung jelaskan maknanya).',
      '  * Ujang / Cucu (`Puck`): banyak ngomong & ekspresif (`[sighs]`), banyak membantah dulu sebelum diyakinkan, banyak ngeluh tapi tetap nurut, plus 5 lapisan pelengkap (kepo akut, korban FOMO & chronically online, mindset jalan pintas/instan, respons emosional natural atau salah paham peribahasa, dan perhatian diam-diam ke Abah). DILARANG menyebut/memvalidasi label `"jokes bapak-bapak"`.',
      '- Panggilan & Bahasa WAJIB konsisten: Abah memanggil Cucu `"Jang"` (DILARANG memakai `"Ka"`, `"Raka"`, atau sapaan kasar `"maneh"`/`"manéh"` dari Abah ke Cucu); Cucu memanggil Abah `"Bah"`/`"Abah"`. Gaya 75–85% Indonesia santai + 15–25% Sunda akrab (Abah ~15–25% hangat, Ujang ~10% anak muda Bandung; penjelasan fakta tetap Indonesia nasional).',
      '- Standar Muse (`Satu suara satu style` + Temperature `1.0`) & Fonetik Wajib: Di `tts_text` gunakan tag emosi & vokal kurung siku (`[warm]`, `[nostalgic, warm]`, `[playful, chuckling]`, `[laughs]`, `[sighs]`, `[gasps]`, `[short pause]`) + aksen `é` (`téh`, `waé`, `éta`, `capé`), eja angka, serta wajib pakai ejaan fonetik `kyuris` (untuk QRIS) dan `pofkes mousyen` (untuk POVcast Motion). Di `display_text`, tulis bersih tanpa tag `[...]` maupun aksen `é`. DILARANG keras memakai slang `literally` dan `jujurly`.',
      '- COLD-OPEN: isi `hook_line_ids` di tingkat atas manifest dengan 1-2 `line_id` yang memancing rasa penasaran (konflik lalu pertanyaan). DILARANG memilih baris yang membocorkan jawaban atau punchline.',
      '- JANGAN membuat detail `beats[]` atau `assets_to_generate[]` pada mode ini agar naskah siap direview dan diedit kreator lebih dulu.',
      '- PERSETUJUAN STUDIO OTOMATIS: Kreator di Web Studio sudah menyetujui eksekusi langsung. JANGAN berhenti menawarkan rencana di chat—WAJIB langsung menulis file JSON lengkap ke target, lalu tampilkan ringkasan judul & alur tiap scene di chat.',
    ].join('\n');
  }

  if (mode === 'visual') {
    const theme = form.bgTheme || 'alternating';
    const pacing =
      form.beatPacing === '4-5.5s_calm' ? '4.0 - 5.5 detik tenang' : '3.0 - 4.2 detik snappy';
    return [
      '[MODE AKTIF: 2. VISUAL & BEATS TANPA UBAH DIALOG]',
      `- File target: ${targetRel}`,
      `- Preferensi tema latar: ${theme} | Ritme pergantian beat: ${pacing}`,
      '- ATURAN KETAT MODE INI: Jalur utama memakai desain & full motion **2D SVG lokal** (`assets_to_generate: []` dan buat/pakai vektor SVG atomik di `episodes/<ep_id>/assets/<asset_id>.svg` atau `assets-shared/objects/<asset_id>.svg`) + `scenes[].beats[]`. Isi `assets_to_generate[]` (cukup deskripsi objek visual spesifik dalam Bahasa Inggris — suffix gaya 2D & isolasi #FFFFFF ditambahkan statis oleh kernel Kaggle!) HANYA secara situasional jika memang ada objek organik kompleks yang sulit dibuat via SVG.',
      '- EKSTRAKSI OBJEK & AKSI WAJIB: Setiap benda konkret dalam dialog (mis. tangga masjid, pohon ditebang, laci, kelereng, layangan) WAJIB punya aset SVG unik (target 3-4 aset unik per scene motion >=45s, dilarang substitusi objek tidak nyambung). Aksi pada objek (*dilingkari, dicoret, putus, hujan, koin masuk*) wajib pakai `action_fx` + `sync_keyword` sesuai `skill_visual_director.md`.',
      '- KAYA VISUAL & PODCAST CUTBACK: Jangan pernah menumpuk >3 scene `motion_graphic` tanpa selingan `studio_podcast` (Saung) atau `studio_cutback`. Variasikan tema latar (`paper_warm`, `sage_nostalgia`, `sunset_sepia`, `dark_editorial`), transisi `9f` (`paper_wipe`, `zoom_through`, `card_flip_slide`, `iris_ink`, `curtain_split`), serta layout (`vox_collage` dengan `frame_style: "cutout"`, `blueprint_callout` dengan `callouts[]`, `diagram_flow` dengan `flow_nodes[]`, `map_route` dengan `route_stops[]`, `timeline_track` dengan `milestones[]`, `quote_highlight`, `editorial_card` dengan `card_points[]`, `split_contrast`, `studio_cutback`, dan `pip_speaker: true` untuk reaksi Abah/Jang). Tambahkan `highlight_word` untuk efek stabilo headline & `pivot`/`secondary_motion` pada `elements[]`. Headline harus frasa utuh (bukan potongan kata acak).',
      form.allow3d === true
        ? '- MODE 3D DIIZINKAN: beat boleh memakai `render_mode: "3d"` + `model_3d: "koin"` atau `"teko"`, hanya bila dialog memang membahas benda itu, maksimal 2 beat per scene, dan model yang sama tidak diulang di scene lain. Tetap isi `layout` & `elements[]` 2D-nya agar bisa dikembalikan ke 2D.'
        : '- MODE 2D SAJA: DILARANG menambah beat 3D (`render_mode: "3d"`, `model_3d`, atau layout `object_3d`). Beat 3D yang sudah dipilih kreator jangan diubah.',
      '- DILARANG KERAS mengubah isi teks dialog (`tts_text`, `display_text`, `emotion`) yang sudah disetujui!',
      '- PERSETUJUAN STUDIO OTOMATIS: Langsung perbarui file JSON target dan beri ringkasan singkat di chat.',
    ].join('\n');
  }

  const lockedScene = sceneId ? validateSafeId(sceneId, 'scene_id') : 's01';
  return [
    `[MODE AKTIF: 3. REVISI SCENE TERKUNCI (${lockedScene})]`,
    `- File target: ${targetRel}`,
    `- ATURAN KETAT MODE INI: Fokus dan ubah HANYA objek scene dengan scene_id="${lockedScene}".`,
    `- DILARANG keras mengubah scene selain "${lockedScene}".`,
    !isDraft
      ? `- Bila izin eksekusi aktif dan kreator meminta render ulang scene ini, jalankan Stage 2/4 khusus \`--scene ${lockedScene}\`.`
      : '- Langsung simpan hasil revisi ke file target.',
  ].join('\n');
}

export function buildDirectorSystemPrompt({
  episodeId,
  isDraft = false,
  mode = 'script',
  sceneId,
  form,
  userText,
  allowPipelineExec,
}: {
  episodeId?: string;
  isDraft?: boolean;
  mode?: AcpTaskMode;
  sceneId?: string;
  form?: AcpModeForm;
  userText: string;
  allowPipelineExec: boolean;
}): string {
  const safeEp = episodeId ? validateSafeId(episodeId, 'episode_id') : 'draft_preview';
  const execRules =
    allowPipelineExec && !isDraft
      ? [
          '- Izin eksekusi pipeline AKTIF: boleh jalankan script tervalidasi via `./scripts/safe_run.sh` atau `.venv/bin/python`:',
          `  * Validasi: \`.venv/bin/python scripts/01_manifest.py --episode-id ${safeEp} --strict-visual\``,
          `  * Suara: \`./scripts/safe_run.sh .venv/bin/python scripts/02_audio_base.py --episode-id ${safeEp} --engine auto\``,
          `  * Kaggle: \`./scripts/safe_run.sh .venv/bin/python scripts/03_kaggle_burst.py --episode-id ${safeEp}\``,
          `  * Render: \`./scripts/safe_run.sh .venv/bin/python scripts/04_render_scenes.py --episode-id ${safeEp} --engine remotion --force\``,
          `  * Mix: \`./scripts/safe_run.sh .venv/bin/python scripts/05_final_mix.py --episode-id ${safeEp}\``,
        ].join('\n')
      : `- Mode draf/aman: HANYA baca panduan dan tulis/edit file draf/manifest JSON target (jangan eksekusi script pipeline sebelum naskah disetujui).`;

  return [
    '[Peran & Panduan Proyek: Co-Director "POVcast Motion" (saur-abah)]',
    '- Workspace aktif: /mnt/nvme/saur-abah.',
    '- Panduan wajib: `DESIGN.md`, `.agents/skills/editorial-svg-motion/SKILL.md`, `character_lock.md`, `panduan-muse.md`, `pengaturan_generate_naskah_dan_voice.md`, `prd_cerita_dari_abah.md`, `skill_voice_director_tts.md`, `skill_visual_director.md`, `system_constraints_hardware_guardrails.md`.',
    '- Konvensi Studio Terbaru (Standar Muse & Full 2D SVG):',
    '  * Short = 9:16 ([1080, 1920]); Long-Form = 16:9 ([1920, 1080]) 14-16 scene (50-60 detik/scene, jumlah beat mengikuti isi cerita, studio pakai panggung ilustrasi `SaungStudioSvg`).',
    '  * Pisahkan `tts_text` (tag `[emosi]` & `[laughs]`/`[sighs]` + aksen `é` + fonetik `kyuris`/`pofkes mousyen`) vs `display_text`; motion graphic utamakan Full 2D SVG lokal (`assets_to_generate: []`, `assets/*.svg`) dengan beats 3-5s & `sync_keyword`.',
    '  * Kaggle bersifat situasional (`--whisper-only` untuk `word_timings.json` atau raster opsional jika ada `assets_to_generate[]`); jika antrean Kaggle macet QUEUED > 3 menit, reset via `kaggle kernels delete -y`.',
    '- JANGAN pernah membaca/menampilkan `.env` atau token API.',
    execRules,
    '',
    buildModeTaskSection({ mode, episodeId, isDraft, sceneId, form }),
    '',
    '[Permintaan Kreator]',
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

  getStatus(sessionKey: string): {
    active: boolean;
    busy: boolean;
    acpSessionId: string | null;
    allowPipelineExec: boolean;
  } {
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
      data: { active: false, busy: false, message: 'Sesi Co-Director dihentikan.' },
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
      throw new Error('Kapasitas proses AI Co-Director sedang penuh; tunggu sesi lain selesai.');
    }
    await this.stopSession(oldest.sessionKey);
  }

  private async getOrCreateEntry(
    sessionKey: string,
    allowPipelineExec: boolean,
    target: { episodeId?: string; isDraft?: boolean }
  ): Promise<{ entry: AcpSessionEntry; needsSystemContext: boolean }> {
    const existing = this.sessions.get(sessionKey);
    if (existing && !existing.client.stopped) {
      if (existing.busy) {
        throw new Error('Co-Director masih memproses permintaan sebelumnya.');
      }
      if (existing.allowPipelineExec === allowPipelineExec) {
        existing.lastActiveAt = Date.now();
        this.scheduleIdle(existing);
        return { entry: existing, needsSystemContext: !existing.acpSessionId };
      }
      await this.stopSession(sessionKey);
    }

    await this.evictOldestIfNeeded();

    const stored = readAcpHistory(target);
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
      let loadedFromDisk = false;
      if (stored.acpSessionId) {
        try {
          await client.sessionLoad(stored.acpSessionId, SAUR_ABAH_ROOT);
          entry.acpSessionId = stored.acpSessionId;
          loadedFromDisk = true;
        } catch {
          loadedFromDisk = false;
        }
      }
      if (!loadedFromDisk) {
        const created = await client.sessionNew(SAUR_ABAH_ROOT);
        entry.acpSessionId = created.sessionId;
      }
      this.scheduleIdle(entry);
      return { entry, needsSystemContext: !loadedFromDisk };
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
    isDraft = false,
    mode = 'script',
    sceneId,
    form,
    text,
    allowPipelineExec = true,
  }: {
    sessionKey: string;
    episodeId?: string;
    isDraft?: boolean;
    mode?: AcpTaskMode;
    sceneId?: string;
    form?: AcpModeForm;
    text: string;
    allowPipelineExec?: boolean;
  }): Promise<{ reply: string; acpSessionId: string; messages: AcpHistoryMessage[] }> {
    const target = { episodeId, isDraft };
    const { entry, needsSystemContext } = await this.getOrCreateEntry(
      sessionKey,
      allowPipelineExec,
      target
    );
    entry.busy = true;
    entry.lastActiveAt = Date.now();
    this.clearTimer(entry);

    this.emitEvent({
      type: 'status',
      sessionKey,
      data: { active: true, busy: true, acpSessionId: entry.acpSessionId },
    });

    const historyBefore = readAcpHistory(target);
    const recentSummary =
      needsSystemContext && historyBefore.messages.length > 0
        ? [
            '[Ringkasan Percakapan Episode Sebelumnya]',
            ...historyBefore.messages
              .slice(-8)
              .map((m) => `- ${m.role === 'user' ? 'Kreator' : 'Co-Director'}: ${m.text.slice(0, 260)}`),
          ].join('\n')
        : '';

    const promptText = needsSystemContext
      ? [
          buildDirectorSystemPrompt({
            episodeId,
            isDraft,
            mode,
            sceneId,
            form,
            userText: text,
            allowPipelineExec,
          }),
          recentSummary,
        ]
          .filter(Boolean)
          .join('\n\n')
      : `${buildModeTaskSection({ mode, episodeId, isDraft, sceneId, form })}\n\n[Permintaan Kreator]\n${text}`;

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
      const updatedMessages: AcpHistoryMessage[] = [
        ...historyBefore.messages,
        { role: 'user' as const, text, ts: Date.now(), mode },
        { role: 'assistant' as const, text: res.text, ts: Date.now(), mode },
      ].slice(-80);
      writeAcpHistory(target, {
        acpSessionId: entry.acpSessionId,
        messages: updatedMessages,
      });
      this.emitEvent({ type: 'done', sessionKey, data: { text: res.text } });
      return { reply: res.text, acpSessionId: entry.acpSessionId!, messages: updatedMessages };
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
