import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { demoPlaybook } from '../../lib/demo-playbook.mjs';
const base = 'http://127.0.0.1:3117';
let server, worker, browser, dataDir;
let output = '';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(check, timeout = 30000) { const end = Date.now() + timeout; do { const value = await check(); if (value) return value; await delay(150); } while (Date.now() < end); throw Error(`Ожидание истекло\n${output}`); }
async function create(variant, p = demoPlaybook()) { const response = await fetch(`${base}/api/runs`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ playbook: p, variant }) }); assert.equal(response.status, 201, await response.clone().text()); return (await response.json()).id; }
async function complete(id) { return waitFor(async () => { const run = await (await fetch(`${base}/api/runs/${id}`)).json(); return !['queued','running'].includes(run.status) && run; }); }
before(async () => {
  await mkdir('.qatt', { recursive: true }); dataDir = await mkdtemp(join(process.cwd(), '.qatt', 'e2e-'));
  const env = { ...process.env, PORT: '3117', QATT_APP_URL: base, QATT_DATA_DIR: dataDir };
  for (const script of ['scripts/preview.mjs', 'scripts/worker.mjs']) {
    const child = spawn(process.execPath, [script], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', d => { output += d; }); child.stderr.on('data', d => { output += d; });
    if (script.includes('preview')) server = child; else worker = child;
  }
  await waitFor(async () => { try { return (await fetch(base)).ok; } catch { return false; } });
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await Promise.all([server, worker].filter(Boolean).map(child => new Promise(resolve => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill(); })));
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});
test('Исправленное приложение проходит четыре шага и сохраняет доказательства', async () => {
  const run = await complete(await create('fixed'));
  assert.equal(run.status, 'passed', run.message); assert.equal(run.steps.length, 4);
  for (const kind of ['screenshot', 'trace', 'video', 'logs']) assert.ok(run.artifacts.some(a => a.kind === kind), `Нет ${kind}: ${run.warnings}`);
  const image = run.artifacts.find(a => a.kind === 'screenshot'); assert.equal((await fetch(base + image.url)).status, 200);
});
test('Ошибка сохранения даёт failed на обновлении и воспроизводимый баг-репорт', async () => {
  const run = await complete(await create('buggy'));
  assert.equal(run.status, 'failed', run.message); assert.equal(run.steps[2].status, 'passed'); assert.equal(run.steps[3].status, 'failed');
  assert.match(run.message, /persisted/);
  const report = run.artifacts.find(a => a.kind === 'bug-report'); assert.ok(report);
  const text = await (await fetch(base + report.url)).text(); assert.match(text, /Шаги воспроизведения/); assert.match(text, /persisted/);
});
test('Невыполненное начальное условие даёт blocked', async () => {
  const p = demoPlaybook(); p.preconditions_entry_path = '/tasks'; p.preconditions = [{ id: 'must-login', type: 'visible', target: { role: 'heading', name: 'Несуществующий аккаунт' } }]; p.execution.step_timeout_seconds = 1;
  const run = await complete(await create('fixed', p)); assert.equal(run.status, 'blocked', run.message);
});
test('Невозможное действие даёт inconclusive, не баг приложения', async () => {
  const p = demoPlaybook(); p.steps[2].action.target.name = 'Несуществующая кнопка'; p.execution.step_timeout_seconds = 1;
  assert.equal((await complete(await create('fixed', p))).status, 'inconclusive');
});
test('Работающий запуск можно отменить', async () => {
  const p = demoPlaybook(); p.steps[0].checks[0].target.name = 'Не появится'; p.execution.step_timeout_seconds = 30;
  const id = await create('fixed', p);
  await waitFor(async () => (await (await fetch(`${base}/api/runs/${id}`)).json()).status === 'running');
  const response = await fetch(`${base}/api/runs/${id}/cancel`, { method: 'POST', headers: { Origin: base } }); assert.equal(response.status, 200);
  assert.equal((await complete(id)).status, 'cancelled');
});
test('Конструктор сохраняет сценарий, экспортирует YAML и открывает запуск', async () => {
  const context = await browser.newContext({ acceptDownloads: true }); const page = await context.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); await page.goto(base);
  await page.getByRole('button', { name: 'Загрузить учебный сценарий', exact: true }).click();
  assert.equal(await page.locator('article.step').count(), 4);
  await page.getByRole('button', { name: /Режим и экспорт/ }).click();
  const downloadPromise = page.waitForEvent('download'); await page.getByRole('button', { name: '↓ Скачать YAML' }).click(); const download = await downloadPromise; assert.equal(download.suggestedFilename(), 'create-task.yaml');
  await page.getByRole('button', { name: 'Сохранить плейбук', exact: true }).click(); await page.getByRole('status').filter({ hasText: 'Сохранено' }).waitFor();
  await page.reload(); await page.getByRole('button', { name: /Создание и сохранение задачи.*редакция/ }).click();
  await page.getByRole('button', { name: /Шаги проверки/ }).click(); assert.equal(await page.locator('article.step').count(), 4);
  await page.getByLabel('Окружение', { exact: true }).selectOption('fixed'); await page.getByRole('button', { name: '▶ Запустить плейбук' }).click(); await page.waitForURL(/\/runs\?id=/);
  const id = new URL(page.url()).searchParams.get('id'); const run = await complete(id); assert.equal(run.status, 'passed', run.message);
  await page.getByRole('heading', { name: 'Создание и сохранение задачи', exact: true }).last().waitFor();
  await page.locator('.result-heading .status').filter({ hasText: /^Пройдено$/ }).waitFor();
  await page.getByRole('link', { name: '↓ Видео', exact: true }).waitFor();
  await page.screenshot({ path: '.qatt/runs-preview.png', fullPage: true }); assert.deepEqual(errors, []); await context.close();
});
test('Повреждённый сохранённый черновик не ломает редактор', async () => {
  const context = await browser.newContext(); const page = await context.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('qatt.playbooks.v1', JSON.stringify([{ id: 'broken', goal: 'Цель', steps: [], tags: 123 }])));
  await page.goto(base); await page.getByRole('status').filter({ hasText: 'неизвестный формат' }).waitFor();
  await page.getByRole('heading', { name: 'Что проверяем?' }).waitFor(); assert.deepEqual(errors, []); await context.close();
});
