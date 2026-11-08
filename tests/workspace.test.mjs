import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { demoPlaybook } from '../lib/demo-playbook.mjs';
await mkdir('.qatt', { recursive: true });
const folder = await mkdtemp(join(process.cwd(), '.qatt', 'workspace-test-'));
process.env.QATT_DATA_DIR = folder;
const workspace = await import('../lib/workspace.mjs');
const { handleApi } = await import('../lib/http.mjs');
const { readRun } = await import('../lib/store.mjs');
const origin = 'http://127.0.0.1:3000';
const request = (path, body) => new Request(origin + path, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
workspace.ensureWorkspace(origin);
after(async () => { workspace.closeWorkspace(); await rm(folder, { recursive: true, force: true }); });
test('Roosters stage настроен отдельно от учебного проекта', () => {
  const p = workspace.listProjects().find(p => p.id === 'roosters');
  assert.equal(p.environments[0].baseUrl, 'https://stage.roosters-dev.ru');
  assert.deepEqual(p.environments[0].allowedOrigins, ['https://stage.roosters-dev.ru']);
});
test('Проект и окружение сохраняются и доступны после повторного открытия базы', () => {
  workspace.saveProject({ id: 'pilot', name: 'Пилот', description: 'Гостевая корзина' });
  workspace.saveEnvironment({ id: 'pilot-stage', projectId: 'pilot', name: 'Stage', baseUrl: 'https://stage.example.test', allowedOrigins: ['https://stage.example.test', 'https://api.example.test'] });
  workspace.closeWorkspace(); workspace.ensureWorkspace(origin);
  assert.equal(workspace.getEnvironment('pilot-stage', 'pilot').baseUrl, 'https://stage.example.test');
  assert.equal(workspace.listProjects().filter(p => p.id === 'roosters').length, 1);
});
test('Адреса с секретами, путями и неверными протоколами отклоняются', () => {
  for (const baseUrl of ['file:///test', 'https://user:password@example.test', 'https://stage.example.test/path', 'https://stage.example.test?secret=x']) {
    assert.throws(() => workspace.saveEnvironment({ id: 'invalid', projectId: 'pilot', name: 'Stage', baseUrl, allowedOrigins: [baseUrl] }));
  }
});
test('Нельзя присвоить окружение другому проекту или забыть основной origin', () => {
  assert.throws(() => workspace.saveEnvironment({ id: 'pilot-stage', projectId: 'roosters', name: 'Other', baseUrl: 'https://other.test', allowedOrigins: ['https://other.test'] }), /другому проекту/);
  assert.throws(() => workspace.saveEnvironment({ id: 'missing-origin', projectId: 'pilot', name: 'Stage', baseUrl: 'https://stage.test', allowedOrigins: ['https://api.test'] }), /Основной адрес/);
});
test('Сервер назначает редакции плейбука и не изменяет прошлые версии', () => {
  const p = demoPlaybook(); p.project_id = 'pilot'; p.revision = 999;
  const first = workspace.savePlaybook(p, null); p.name = 'Новая цель';
  const second = workspace.savePlaybook(p, null);
  assert.equal(first.playbook.revision, 1); assert.equal(second.playbook.revision, 2);
  const history = workspace.playbookHistory('pilot', p.id);
  assert.equal(history.length, 2); assert.notEqual(history[0].playbook.name, history[1].playbook.name);
  assert.equal(workspace.listPlaybooks().filter(b => b.playbook.project_id === 'pilot').length, 1);
});
test('API ставит произвольный настроенный проект в очередь и фиксирует настройки', async () => {
  const p = demoPlaybook(); p.project_id = 'pilot';
  const response = await handleApi(request('/api/runs', { playbook: p, environmentId: 'pilot-stage' }));
  assert.equal(response.status, 201, await response.clone().text());
  const run = await readRun((await response.json()).id);
  assert.equal(run.environment.baseUrl, 'https://stage.example.test');
  workspace.saveEnvironment({ ...workspace.getEnvironment('pilot-stage', 'pilot'), baseUrl: 'https://new.test', allowedOrigins: ['https://new.test'] });
  assert.equal((await readRun(run.id)).environment.baseUrl, 'https://stage.example.test');
});
test('Окружение одного проекта не принимается для другого', async () => {
  const response = await handleApi(request('/api/runs', { playbook: demoPlaybook(), environmentId: 'roosters-stage' }));
  assert.equal(response.status, 404);
});
test('API сохраняет плейбук и отдаёт историю редакций', async () => {
  const p = demoPlaybook(); p.id = 'api-book';
  const saved = await handleApi(request('/api/playbooks', { playbook: p })); assert.equal(saved.status, 201);
  const list = await (await handleApi(new Request(origin + '/api/playbooks'))).json(); assert.ok(list.some(b => b.playbook.id === 'api-book'));
  const history = await (await handleApi(new Request(origin + '/api/playbooks/history?project=demo-tasks&id=api-book'))).json(); assert.equal(history.length, 1);
});
