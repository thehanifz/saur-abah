import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import {
  SAUR_ABAH_ROOT,
  isPathInsideDir,
  isSensitiveWorkspacePath,
  validateSafeId,
} from '../config';
import { evaluatePermissionRequest, isAllowedPipelineCommand } from '../acp/acpClient';
import { createStudioApp } from '../index';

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

  // 2. Write confined strictly to episodes/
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
    assert.ok(eps.episodes.some((e: { episodeId: string }) => e.episodeId === 'ep002_pos_ronda'));

    const prev = await fetch(`${base}/api/episodes/ep002_pos_ronda/preview`).then((r) => r.json());
    assert.equal(prev.scenes.length, 4);
    assert.equal(prev.hasTimings, true);
    assert.equal(prev.hasVideo, true);
    assert.ok(prev.scenes[0].segments[0].audioPublicPath.startsWith('/api/episodes/ep002_pos_ronda/media/'));

    const traversal = await fetch(`${base}/api/episodes/ep002_pos_ronda/media/..%2f.env`);
    assert.ok(traversal.status >= 400);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
