import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { loadPlaybookFile } from '../lib/playbook-file.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const example = resolve(root, 'examples/playbooks/create-task.yaml');
async function scratch(t) {
  const prefix = join(tmpdir(), 'qatt-playbook-');
  const dir = await mkdtemp(prefix);
  assert.ok(dir.startsWith(prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('loads the real YAML example and its JSON equivalent as the same playbook', async t => {
  const dir = await scratch(t);
  const original = await loadPlaybookFile(example);
  const json = join(dir, 'scenario.json');
  await writeFile(json, JSON.stringify(original));
  assert.deepEqual(await loadPlaybookFile(json), original);
  assert.equal(original.execution.engine, 'scripted');
  const roosters = await loadPlaybookFile(resolve(root, 'examples/playbooks/roosters-guest-checkout.yaml'));
  assert.equal(roosters.project_id, 'roosters');
});

test('rejects ambiguous YAML, excessive aliases, schema errors, and unsupported execution engines', async t => {
  const dir = await scratch(t);
  const source = await readFile(example, 'utf8');
  const path = join(dir, 'invalid.yaml');
  await writeFile(path, `${source}\nid: duplicate-id\n`);
  await assert.rejects(loadPlaybookFile(path), /unique|duplicate/i);
  await writeFile(path, 'a: &a [x,x,x,x,x,x,x,x,x,x]\nb: &b [*a,*a,*a,*a,*a,*a,*a,*a,*a,*a]\nc: &c [*b,*b,*b,*b,*b,*b,*b,*b,*b,*b]\nd: [*c,*c,*c,*c,*c,*c,*c,*c,*c,*c]\n');
  await assert.rejects(loadPlaybookFile(path), /alias/i);
  const book = await loadPlaybookFile(example);
  book.success.required_checks = ['does-not-exist'];
  await writeFile(path, JSON.stringify(book));
  await assert.rejects(loadPlaybookFile(path), /success/);
  book.success.required_checks = ['task-created'];
  book.execution.engine = 'ai'; book.execution.max_model_calls = 1;
  await writeFile(path, JSON.stringify(book));
  await assert.rejects(loadPlaybookFile(path), /Codex/);
});

test('file loading never imports executable modules', async t => {
  const dir = await scratch(t);
  const path = join(dir, 'scenario.mjs');
  const marker = join(dir, 'executed');
  await writeFile(path, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(marker)}, 'unexpected');`);
  await assert.rejects(loadPlaybookFile(path), /yaml/);
  await assert.rejects(access(marker));
});

test('validation has no workspace side effects, and execution requires an explicit command flag', async t => {
  const dir = await scratch(t);
  const dataDir = join(dir, 'unused-data');
  const env = { ...process.env, QATT_DATA_DIR: dataDir };
  const validated = spawnSync(process.execPath, [resolve(root, 'scripts/validate-playbook.mjs'), example], { cwd: root, env, encoding: 'utf8' });
  assert.equal(validated.status, 0, validated.stderr);
  const refused = spawnSync(process.execPath, [resolve(root, 'scripts/run-playbook.mjs'), example, '--environment', 'demo-fixed'], { cwd: root, env, encoding: 'utf8' });
  assert.equal(refused.status, 2, refused.stderr);
  assert.match(refused.stderr, /--execute/);
  await assert.rejects(access(dataDir));
});
