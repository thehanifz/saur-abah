import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import {
  EPISODES_DIR,
  SAUR_ABAH_ROOT,
  isPathInsideDir,
  isSensitiveWorkspacePath,
  validateSafeId,
} from '../config';
import { evaluatePermissionRequest, isAllowedPipelineCommand } from '../acp/acpClient';
import { buildModeTaskSection } from '../acp/acpManager';
import { createStudioApp } from '../index';
import { applyBeatRenderMode } from '../pipelineRunner';
import { effectiveBeatLayout } from '../../../remotion-studio/src/beatMode';

test('validateSafeId and strict path boundary containment', () => {
  assert.equal(validateSafeId('ep002_pos_ronda'), 'ep002_pos_ronda');
  assert.throws(() => validateSafeId('../evil'));
  assert.throws(() => validateSafeId('foo/bar'));

  assert.equal(isPathInsideDir('/mnt/nvme/saur-abah', '/mnt/nvme/saur-abah/episodes/ep002_pos_ronda'), true);
  assert.equal(isPathInsideDir('/mnt/nvme/saur-abah', '/mnt/nvme/saur-abah-evil/x'), false);
  assert.equal(isPathInsideDir('/mnt/nvme/saur-abah', '/etc/passwd'), false);
  assert.equal(isSensitiveWorkspacePath(SAUR_ABAH_ROOT, path.join(SAUR_ABAH_ROOT, '.env')), true);
  assert.equal(isSensitiveWorkspacePath(SAUR_ABAH_ROOT, path.join(SAUR_ABAH_ROOT, 'skill_visual_director.md')), false);
});

test('ACP fail-closed permission interceptor enforces workspace & pipeline allowlist', () => {
  // 1. Safe read inside workspace allowed, .env and outside denied
  assert.equal(
    evaluatePermissionRequest(
      { toolCall: { toolName: 'read_file', kind: 'read', rawInput: { Path: path.join(SAUR_ABAH_ROOT, 'skill_visual_director.md') } } },
      { allowPipelineExec: true }
    ).allow,
    true
  );
  assert.equal(
    evaluatePermissionRequest(
      { toolCall: { toolName: 'read_file', kind: 'read', rawInput: { Path: path.join(SAUR_ABAH_ROOT, '.env') } } },
      { allowPipelineExec: true }
    ).allow,
    false
  );
  assert.equal(
    evaluatePermissionRequest(
      { toolCall: { toolName: 'read_file', kind: 'read', rawInput: { Path: '/etc/passwd' } } },
      { allowPipelineExec: true }
    ).allow,
    false
  );

  // 2. Write confined strictly to episodes/ and studio-web/.draft/
  assert.equal(
    evaluatePermissionRequest(
      {
        toolCall: {
          toolName: 'write_file',
          kind: 'edit',
          rawInput: { Path: path.join(SAUR_ABAH_ROOT, 'episodes', 'ep002_pos_ronda', 'episode_manifest.json') },
        },
      },
      { allowPipelineExec: true }
    ).allow,
    true
  );
  assert.equal(
    evaluatePermissionRequest(
      {
        toolCall: {
          toolName: 'write_file',
          kind: 'edit',
          rawInput: { Path: path.join(SAUR_ABAH_ROOT, 'studio-web', '.draft', 'draft_manifest.json') },
        },
      },
      { allowPipelineExec: false }
    ).allow,
    true
  );
  assert.equal(
    evaluatePermissionRequest(
      {
        toolCall: {
          toolName: 'write_file',
          kind: 'edit',
          rawInput: { Path: path.join(SAUR_ABAH_ROOT, 'scripts', '01_manifest.py') },
        },
      },
      { allowPipelineExec: true }
    ).allow,
    false
  );

  // 3. Pipeline execution allowlist vs injection/forbidden commands
  assert.equal(
    isAllowedPipelineCommand('./scripts/safe_run.sh .venv/bin/python scripts/04_render_scenes.py --episode-id ep002_pos_ronda --engine fast').ok,
    true
  );
  assert.equal(
    isAllowedPipelineCommand('.venv/bin/python scripts/01_manifest.py --episode-id ep002_pos_ronda --strict-visual').ok,
    true
  );
  assert.equal(isAllowedPipelineCommand('pytest tests/').ok, true);
  assert.equal(isAllowedPipelineCommand('./scripts/safe_run.sh .venv/bin/python scripts/01_manifest.py && cat .env').ok, false);
  assert.equal(isAllowedPipelineCommand('python3 -c "import os; print(os.environ)"').ok, false);
  assert.equal(isAllowedPipelineCommand('curl https://example.com').ok, false);

  assert.equal(
    evaluatePermissionRequest(
      {
        toolCall: {
          toolName: 'run_command',
          kind: 'execute',
          rawInput: { CommandLine: './scripts/safe_run.sh .venv/bin/python scripts/05_final_mix.py --episode-id ep002_pos_ronda' },
        },
      },
      { allowPipelineExec: false }
    ).allow,
    false
  );
  assert.equal(
    evaluatePermissionRequest(
      {
        toolCall: {
          toolName: 'run_command',
          kind: 'execute',
          rawInput: { CommandLine: './scripts/safe_run.sh .venv/bin/python scripts/05_final_mix.py --episode-id ep002_pos_ronda' },
        },
      },
      { allowPipelineExec: true }
    ).allow,
    true
  );
});

test('Express Studio API serves health, preview data, and blocks traversal on 127.0.0.1', async () => {
  const app = createStudioApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const h = await fetch(`${base}/api/health`).then((r) => r.json());
    assert.equal(h.ok, true);
    assert.equal(h.workspace, 'saur-abah');

    const eps = await fetch(`${base}/api/episodes`).then((r) => r.json());
    assert.ok(eps.episodes.some((e: { episodeId: string }) => e.episodeId === 'ep008_jebakan_niat_baik_short'));

    const prev = await fetch(`${base}/api/episodes/ep008_jebakan_niat_baik_short/preview`).then((r) => r.json());
    assert.equal(prev.scenes.length, 6);
    assert.equal(prev.hasTimings, true);
    assert.equal(typeof prev.hasVideo, 'boolean');
    assert.equal(prev.stageStates.manifest, 'done');
    assert.equal(prev.stageStates.audio, 'done');
    assert.ok(
      prev.scenes[0].segments[0].audioPublicPath.startsWith(
        '/api/episodes/ep008_jebakan_niat_baik_short/media/'
      )
    );

    const traversal = await fetch(`${base}/api/episodes/ep008_jebakan_niat_baik_short/media/..%2f.env`);
    assert.ok(traversal.status >= 400);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('3-mode ACP prompts lock context accurately, support 9:16/Hook, & draft approve + upload work cleanly', async () => {
  const pScript = buildModeTaskSection({
    mode: 'script',
    episodeId: 'ep_demo_long',
    form: { durationMode: 'long_13m_20scenes', tone: 'Hangat' },
  });
  assert.ok(pScript.includes('14-16 scene'));
  assert.ok(pScript.includes('SaungStudioSvg'));
  assert.ok(pScript.includes('JANGAN membuat detail `beats[]`'));

  const pShort = buildModeTaskSection({
    mode: 'script',
    isDraft: true,
    form: { durationMode: 'short_90s', tone: 'Komedi' },
  });
  assert.ok(pShort.includes('1080, 1920'));

  const pVisual = buildModeTaskSection({
    mode: 'visual',
    episodeId: 'ep_demo_long',
    form: { bgTheme: 'dark_editorial', beatPacing: '3-4s_snappy' },
  });
  assert.ok(pVisual.includes('dark_editorial'));
  assert.ok(pVisual.includes('DILARANG KERAS mengubah isi teks dialog'));

  assert.ok(pVisual.includes('MODE 2D SAJA'));
  const pVisual3d = buildModeTaskSection({
    mode: 'visual',
    episodeId: 'ep_demo_long',
    form: { allow3d: true },
  });
  assert.ok(pVisual3d.includes('MODE 3D DIIZINKAN'));
  assert.ok(!pVisual3d.includes('MODE 2D SAJA'));

  const pRev = buildModeTaskSection({
    mode: 'scene_revision',
    episodeId: 'ep_demo_long',
    sceneId: 's07',
  });
  assert.ok(pRev.includes('scene_id="s07"'));
  assert.ok(pRev.includes('--scene s07'));

  const tmpEp = `tmp_unit_${Date.now()}`;
  const tmpDir = path.join(EPISODES_DIR, tmpEp);
  const createdApprovedDirs: string[] = [];
  const draftDir = path.join(SAUR_ABAH_ROOT, 'studio-web', '.draft');
  const draftBackup = fs.existsSync(path.join(draftDir, 'acp_history.json'))
    ? fs.readFileSync(path.join(draftDir, 'acp_history.json'), 'utf-8')
    : null;

  const app = createStudioApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const createRes = await fetch(`${base}/api/episodes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ episodeId: tmpEp, title: 'Uji Inspector' }),
    });
    assert.equal(createRes.status, 201);

    const updRes = await fetch(`${base}/api/episodes/${tmpEp}/scenes/s01`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dialogues: [
          {
            line_id: 'd001',
            display_text: 'Halo Wi-Fi baru!',
            tts_text: 'Halo waifai baru!',
            emotion: 'punchline',
          },
        ],
      }),
    });
    assert.equal(updRes.status, 200);
    const updJson = await updRes.json();
    assert.equal(updJson.ok, true);
    assert.equal(updJson.preview.scenes[0].segments[0].displayText, 'Halo Wi-Fi baru!');
    assert.equal(updJson.preview.scenes[0].segments[0].emotion, 'punchline');

    // Upload valid 1x1 PNG via upload endpoint and verify re-encoded PNG exists + bad ID blocked
    const tinyPngB64 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
    const uploadRes = await fetch(`${base}/api/episodes/${tmpEp}/assets/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assetId: 'ikon_kopi',
        filename: 'kopi.png',
        base64Data: tinyPngB64,
        removeBg: false,
      }),
    });
    assert.equal(uploadRes.status, 201);
    const uploadJson = await uploadRes.json();
    assert.equal(uploadJson.ok, true);
    assert.ok(fs.existsSync(path.join(tmpDir, 'assets', 'ikon_kopi.png')));

    const badUpload = await fetch(`${base}/api/episodes/${tmpEp}/assets/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assetId: '../evil',
        filename: 'evil.png',
        base64Data: tinyPngB64,
      }),
    });
    assert.equal(badUpload.status, 400);

    // Upload valid 0.1s WAV audio for d001 and verify timings & invalid extension blocking
    const sampleCount = 2400; // 0.1s at 24kHz
    const wavBuf = Buffer.alloc(44 + sampleCount * 2);
    wavBuf.write('RIFF', 0);
    wavBuf.writeUInt32LE(36 + sampleCount * 2, 4);
    wavBuf.write('WAVE', 8);
    wavBuf.write('fmt ', 12);
    wavBuf.writeUInt32LE(16, 16);
    wavBuf.writeUInt16LE(1, 20);
    wavBuf.writeUInt16LE(1, 22);
    wavBuf.writeUInt32LE(24000, 24);
    wavBuf.writeUInt32LE(48000, 28);
    wavBuf.writeUInt16LE(2, 32);
    wavBuf.writeUInt16LE(16, 34);
    wavBuf.write('data', 36);
    wavBuf.writeUInt32LE(sampleCount * 2, 40);

    const audioUpRes = await fetch(`${base}/api/episodes/${tmpEp}/audio/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sceneId: 's01',
        lineId: 'd001',
        filename: 'suara_studio.wav',
        base64Data: `data:audio/wav;base64,${wavBuf.toString('base64')}`,
      }),
    });
    assert.equal(audioUpRes.status, 201);
    const audioUpJson = await audioUpRes.json();
    assert.equal(audioUpJson.ok, true);
    assert.ok(fs.existsSync(path.join(tmpDir, 'audio', 'raw', 's01_d001.wav')));
    assert.ok(audioUpJson.preview.scenes[0].segments[0].audioPublicPath.includes('s01_d001.wav'));
    // Second line without WAV yet remains visible in segments[] and stageStates.audio stays pending
    assert.equal(audioUpJson.preview.scenes[0].segments.length, 2);
    assert.equal(audioUpJson.preview.stageStates.audio, 'pending');

    const badAudioExt = await fetch(`${base}/api/episodes/${tmpEp}/audio/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sceneId: 's01',
        lineId: 'd001',
        filename: 'evil.exe',
        base64Data: `data:application/octet-stream;base64,${wavBuf.toString('base64')}`,
      }),
    });
    assert.equal(badAudioExt.status, 400);

    // Approve draft script with 9:16 portrait resolution & draft ACP history migration
    fs.mkdirSync(draftDir, { recursive: true });
    fs.writeFileSync(
      path.join(draftDir, 'acp_history.json'),
      JSON.stringify({ acpSessionId: 'sess_test_1', messages: [{ role: 'user', text: 'Ide kopi', ts: 1 }] }),
      'utf-8'
    );
    const approveRes = await fetch(`${base}/api/episodes/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `Uji Approve Short ${Date.now()}`,
        resolution: [1080, 1920],
        startAudio: false,
        scenes: [
          {
            scene_id: 's01',
            scene_role: 'hook',
            type: 'studio_podcast',
            dialogues: [
              {
                line_id: 's01_d01',
                speaker: 'abah',
                emotion: 'punchline',
                tts_text: 'Halo semua!',
                display_text: 'Halo semua!',
              },
            ],
          },
        ],
      }),
    });
    assert.equal(approveRes.status, 201);
    const approveJson = await approveRes.json();
    createdApprovedDirs.push(path.join(EPISODES_DIR, approveJson.episodeId));
    assert.deepEqual(approveJson.preview.manifest.resolution, [1080, 1920]);
    const histRes = await fetch(
      `${base}/api/acp/history?episodeId=${encodeURIComponent(approveJson.episodeId)}&isDraft=0`
    ).then((r) => r.json());
    assert.equal(histRes.acpSessionId, 'sess_test_1');
    assert.equal(histRes.messages.length, 1);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
    for (const d of createdApprovedDirs) {
      fs.rmSync(d, { recursive: true, force: true });
    }
    if (draftBackup !== null) {
      fs.mkdirSync(draftDir, { recursive: true });
      fs.writeFileSync(path.join(draftDir, 'acp_history.json'), draftBackup, 'utf-8');
    } else if (fs.existsSync(path.join(draftDir, 'acp_history.json'))) {
      fs.unlinkSync(path.join(draftDir, 'acp_history.json'));
    }
  }
});

test('host pose: selingan minum teh, jendela tawa, dan ekspresi mengikuti baris dialog', async () => {
  const { computeSipReactions, getHostPose, getLaughWindow } = await import(
    '../../../remotion-studio/src/components/studio/hostPose'
  );
  const words = Array.from({ length: 10 }, (_, i) => ({ word: `w${i}`, startSec: i, endSec: i + 0.8 }));
  const line = {
    speaker: 'abah' as const,
    startSec: 6,
    endSec: 16,
    emotion: 'mischievous',
    gimmick: 'explain' as const,
    words,
    rawText: '[playful, chuckling] satu dua! [laughs] tiga empat lima enam tujuh delapan sembilan sepuluh',
  };
  const reactions = computeSipReactions([line]);
  assert.equal(reactions.length, 1);
  assert.equal(reactions[0].host, 'cucu');
  assert.ok(reactions[0].endSec <= line.endSec - 1.2 + 1e-6);
  const mid = reactions[0].startSec + 1;
  assert.equal(getHostPose('cucu', line, reactions, mid, true).body, 'seruput');
  assert.notEqual(getHostPose('abah', line, reactions, mid, true).body, 'seruput');

  const laugh = getLaughWindow(line);
  assert.ok(laugh && laugh[1] === 2 && laugh[0] < laugh[1]);
  assert.equal(getHostPose('abah', line, reactions, 6 + laugh![0] + 0.1, true).head, 'tawa');

  // camera_focus eksplisit & baris pendek tidak pernah disela.
  assert.equal(computeSipReactions([{ ...line, camera_focus: 'wide' as const }]).length, 0);
  assert.equal(computeSipReactions([{ ...line, endSec: 10 }]).length, 0);

  const complaint = { ...line, speaker: 'cucu' as const, emotion: 'complaining', rawText: '' };
  assert.equal(getHostPose('cucu', complaint, [], 7, true).head, 'keluh');

  // look_at_camera: hanya pembicara, ditutup kedipan di kedua ujung, kalah oleh tawa, tanpa selingan teh.
  const look = { ...line, look_at_camera: true };
  assert.equal(getHostPose('abah', look, [], 12, true).head, 'kamera');
  assert.equal(getHostPose('cucu', look, [], 12, true).head, 'netral');
  assert.equal(getHostPose('abah', look, [], 6 + laugh![0] + 0.1, true).head, 'tawa');
  for (const edge of [0.05, 0.12]) {
    const head = edge < 0.09 ? 'netral' : 'kamera';
    for (const t of [look.startSec + edge, look.endSec - edge]) {
      const pose = getHostPose('abah', look, [], t, true);
      assert.equal(pose.head, head);
      assert.equal(pose.eyesClosed, true);
    }
  }
  assert.equal(computeSipReactions([look]).length, 0);
});

test('mode 2D/3D per beat: bolak-balik tanpa kehilangan layout & aset 2D', () => {
  const beat: Record<string, any> = { layout: 'vox_collage', elements: [{ asset_id: 'celengan_kaleng' }] };
  const original = structuredClone(beat);
  applyBeatRenderMode(beat, '2d', 'koin');
  assert.deepEqual(beat, original);

  applyBeatRenderMode(beat, '3d', 'teko');
  assert.equal(effectiveBeatLayout(beat), 'object_3d');
  assert.equal(beat.layout, 'vox_collage');
  assert.deepEqual(beat.elements, original.elements);

  applyBeatRenderMode(beat, '2d', 'teko');
  assert.equal(effectiveBeatLayout(beat), 'vox_collage');

  // Beat yang ditulis langsung sebagai object_3d mendapat SVG padanannya.
  for (const [model, asset] of [['koin', 'koin_500_perak'], ['teko', 'teko_teh']]) {
    const direct: Record<string, any> = { layout: 'object_3d', model_3d: model };
    applyBeatRenderMode(direct, '2d', model);
    assert.equal(effectiveBeatLayout(direct), 'center_callout');
    assert.equal(direct.elements[0].asset_id, asset);
    assert.ok(fs.existsSync(path.join(SAUR_ABAH_ROOT, 'assets-shared', 'objects', `${asset}.svg`)));
  }

  assert.throws(() => applyBeatRenderMode({ layout: 'vox_collage' }, '3d', 'mobil'));
  assert.throws(() => applyBeatRenderMode({ layout: 'studio_cutback' }, '3d', 'koin'));
});
