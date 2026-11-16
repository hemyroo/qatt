import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { demoPlaybook } from '../lib/demo-playbook.mjs';
await mkdir('.qatt', { recursive: true });
const dir = await mkdtemp(join(process.cwd(), '.qatt', 'api-test-'));
process.env.QATT_DATA_DIR = dir;
const { handleApi } = await import('../lib/http.mjs');
const { readRun, writeRun, runDir } = await import('../lib/store.mjs');
const { closeWorkspace } = await import('../lib/workspace.mjs');
after(async () => { closeWorkspace(); await rm(dir, { recursive: true, force: true }); });
const url = 'http://127.0.0.1:3000/api/runs';
function request(body, origin = 'http://127.0.0.1:3000') { return new Request(url, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
test('API сохраняет плейбук и окружение до постановки в очередь', async () => {
  const p = demoPlaybook(); const response = await handleApi(request({ playbook: p, variant: 'fixed' }));
  assert.equal(response.status, 201); const result = await response.json(); const saved = await readRun(result.id);
  assert.equal(saved.status, 'queued'); assert.deepEqual(saved.playbook, p); assert.equal(saved.environment.basePath, '/demo/fixed');
  const list = await (await handleApi(new Request(url))).json(); assert.ok(list.some(run => run.id === result.id));
  assert.equal((await handleApi(new Request(`${url}/${result.id}/cancel`, { method: 'POST', headers: { Origin: 'http://127.0.0.1:3000' } }))).status, 200);
});
test('API отвергает чужой origin и невалидные плейбуки', async () => {
  assert.equal((await handleApi(request(null))).status, 400);
  assert.equal((await handleApi(request({ playbook: demoPlaybook(), variant: 'fixed' }, 'http://other.test'))).status, 403);
  for (const playbook of [null, {}, { ...demoPlaybook(), steps: [] }]) assert.equal((await handleApi(request({ playbook, variant: 'fixed' }))).status, 422);
});
test('Неподдерживаемый движок не создаёт запуск в очереди', async () => {
  const before = await (await handleApi(new Request(url))).json();
  const p = demoPlaybook(); p.execution.engine = 'ai'; p.execution.max_model_calls = 10;
  const response = await handleApi(request({ playbook: p, variant: 'fixed' }));
  assert.equal(response.status, 422);
  assert.ok((await response.json()).error);
  const after = await (await handleApi(new Request(url))).json();
  assert.equal(after.length, before.length);
});
test('API не принимает произвольные проекты и неверное окружение', async () => {
  const p = demoPlaybook(); p.project_id = 'other'; assert.equal((await handleApi(request({ playbook: p, variant: 'fixed' }))).status, 422);
  assert.equal((await handleApi(request({ playbook: demoPlaybook(), variant: '../../' }))).status, 422);
});
test('Артефакты требуют валидный run id и присутствие в манифесте', async () => {
  assert.equal((await handleApi(new Request(`${url}/unknown/artifacts/result.json`))).status, 404);
  const result = await (await handleApi(request({ playbook: demoPlaybook(), variant: 'fixed' }))).json();
  assert.equal((await handleApi(new Request(`${url}/${result.id}/artifacts/result.json`))).status, 404);
});
test('Видео Playwright с @ в имени доступно через API без ослабления проверки пути', async () => {
  const created = await (await handleApi(request({ playbook: demoPlaybook(), variant: 'fixed' }))).json();
  const run = await readRun(created.id);
  const name = 'page@recording.webm';
  run.artifacts.push({ name, kind: 'video' });
  await writeFile(join(runDir(run.id), name), Buffer.from([1, 2, 3])); await writeRun(run);
  const response = await handleApi(new Request(`${url}/${run.id}/artifacts/${encodeURIComponent(name)}`));
  assert.equal(response.status, 200); assert.equal(response.headers.get('Content-Type'), 'video/webm');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from([1, 2, 3]));
  assert.equal((await handleApi(new Request(`${url}/${run.id}/artifacts/${encodeURIComponent('../result.json')}`))).status, 400);
});
