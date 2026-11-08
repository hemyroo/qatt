import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { startRecorder } from '../../lib/recorder.mjs';

let fixture, base, folder;
const recorders = [];
before(async () => {
  await mkdir('.qatt', { recursive: true }); folder = await mkdtemp(join(process.cwd(), '.qatt', 'recorder-tests-'));
  fixture = createServer((request, response) => {
    response.writeHead(request.url === '/http-error' ? 503 : 200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (request.url?.startsWith('/cart')) response.end('<html lang="ru"><body><h1>Корзина</h1><button onclick="document.querySelector(\'dialog\').showModal()">Оформить</button><dialog><h2>Вход</h2><label>Телефон<input type="tel"></label><button>Отправить код</button></dialog></body></html>');
    else if (request.url === '/frame') response.end('<label>Внутреннее поле<input id="frame-input" value="FRAME_PRIVATE_VALUE"></label>');
    else response.end('<!doctype html><html lang="ru"><head><title>Каталог</title></head><body><article data-product-id="pizza-42"><h2>Тестовый товар</h2><button id="choose" onclick="document.querySelector(\'#result\').textContent=\'В корзине 225 ₽\'">Выбрать</button><p id="result"></p></article><article data-product-id="pizza-43"><h2>Тестовый товар</h2><button>Выбрать</button></article><label>Логин<input id="login" value="INITIAL_PRIVATE_VALUE"></label><label>Пароль<input id="password" type="password" value="PASSWORD_PRIVATE_VALUE"></label><textarea id="comment">TEXTAREA_PRIVATE_VALUE</textarea><div contenteditable="true" data-testid="editable">EDITABLE_PRIVATE_VALUE</div><a href="/cart?token=PRIVATE_QUERY#PRIVATE_FRAGMENT">Корзина</a><a href="/cart" target="_blank">Новая вкладка</a><iframe src="/frame" title="Вложенная форма"></iframe></body></html>');
  });
  await new Promise((resolve, reject) => { fixture.once('error', reject); fixture.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${fixture.address().port}`;
});
after(async () => {
  for (const recorder of recorders) { await recorder.stop().catch(() => {}); await recorder.browser.close().catch(() => {}); }
  if (fixture) await new Promise(resolve => fixture.close(resolve));
  if (folder) await rm(folder, { recursive: true, force: true });
});
async function record(path = '/', options = {}) {
  const recorder = await startRecorder({ url: base + path, outputRoot: folder, headless: true, ...options }); recorders.push(recorder); return recorder;
}
test('Записывает клики, контекст карточки, навигацию и остановку кнопкой', async () => {
  const recorder = await record(); const page = recorder.page;
  await page.locator('#choose').click();
  await page.getByRole('link', { name: 'Корзина', exact: true }).click();
  await page.getByRole('button', { name: 'Оформить', exact: true }).click();
  await page.getByRole('heading', { name: 'Вход', exact: true }).waitFor();
  await recorder.controlPage.getByRole('button', { name: 'Завершить запись', exact: true }).click();
  const result = await recorder.stopped; assert.equal(result.report.status, 'completed');
  const disk = JSON.parse(await readFile(join(result.outputDir, 'recording.json'), 'utf8'));
  assert.ok(disk.events.some(e => e.type === 'click' && e.target.attributes.id === 'choose' && e.target.scopes.some(s => s.attributes['data-product-id'] === 'pizza-42')));
  assert.ok(disk.events.some(e => e.type === 'navigate' && e.url === base + '/cart'));
  assert.ok(disk.snapshots.some(s => s.screenshot));
  const latest = JSON.parse(await readFile(join(result.outputDir, disk.snapshots.at(-1).data), 'utf8')); assert.match(latest.visibleText, /Вход/);
  assert.ok(!disk.events.some(e => e.target?.name?.includes('Завершить запись')));
  assert.deepEqual(disk.events.map(e => e.sequence), disk.events.map((_, i) => i + 1));
  await recorder.browser.close();
});
test('Значения input/password/textarea/contenteditable/iframe и query не попадают в JSON', async () => {
  const recorder = await record('/?secret=PRIVATE_START_QUERY'); const page = recorder.page;
  await page.locator('#login').fill('TYPED_PRIVATE_VALUE'); await page.locator('#password').fill('TYPED_PASSWORD_PRIVATE_VALUE');
  await page.locator('#comment').fill('TYPED_TEXTAREA_PRIVATE_VALUE');
  await page.getByTestId('editable').fill('TYPED_EDITABLE_PRIVATE_VALUE');
  await page.frameLocator('iframe').locator('#frame-input').fill('TYPED_FRAME_PRIVATE_VALUE');
  await page.locator('#choose').click();
  await page.getByRole('link', { name: 'Корзина', exact: true }).click();
  const result = await recorder.stop();
  const files = await readdir(result.outputDir); let text = '';
  for (const name of files.filter(f => /\.(json|jsonl)$/.test(f))) text += await readFile(join(result.outputDir, name), 'utf8');
  for (const secret of ['INITIAL_PRIVATE_VALUE', 'PASSWORD_PRIVATE_VALUE', 'TEXTAREA_PRIVATE_VALUE', 'EDITABLE_PRIVATE_VALUE', 'FRAME_PRIVATE_VALUE', 'TYPED_PRIVATE_VALUE', 'TYPED_PASSWORD_PRIVATE_VALUE', 'TYPED_TEXTAREA_PRIVATE_VALUE', 'TYPED_EDITABLE_PRIVATE_VALUE', 'TYPED_FRAME_PRIVATE_VALUE', 'PRIVATE_START_QUERY', 'PRIVATE_QUERY', 'PRIVATE_FRAGMENT']) assert.ok(!text.includes(secret), `В запись попало ${secret}`);
  assert.ok(result.report.events.some(e => e.type === 'field-change' && e.inputRecorded === false));
  assert.ok(result.report.networkOrigins.every(item => item.origin === base));
  await recorder.browser.close();
});
test('Запись продолжается в новой вкладке того же сайта', async () => {
  const recorder = await record();
  const opened = recorder.context.waitForEvent('page'); await recorder.page.getByRole('link', { name: 'Новая вкладка', exact: true }).click();
  const page = await opened; await page.waitForLoadState('domcontentloaded');
  await page.getByRole('button', { name: 'Оформить', exact: true }).click();
  await recorder.controlPage.getByRole('button', { name: 'Завершить запись', exact: true }).click();
  const result = await recorder.stopped;
  assert.ok(new Set(result.report.events.map(e => e.pageId)).size >= 2);
  await recorder.browser.close();
});
test('Закрытие браузера сохраняет частичную запись, повторная остановка безопасна', async () => {
  const recorder = await record(); await recorder.page.locator('#choose').click(); await recorder.browser.close();
  const result = await recorder.stopped; assert.equal(result.report.stopReason, 'browser-closed');
  assert.equal((await recorder.stop()).outputDir, result.outputDir);
  assert.ok(JSON.parse(await readFile(join(result.outputDir, 'recording.json'), 'utf8')).events.length);
});
test('Лимит действий завершает запись с явным статусом limited', async () => {
  const recorder = await record('/', { maxEvents: 2 });
  await recorder.page.locator('#choose').click(); await recorder.page.locator('#choose').click();
  const result = await recorder.stopped; assert.equal(result.report.status, 'limited'); assert.equal(result.report.stopReason, 'event-limit');
  await recorder.browser.close();
});
test('Ошибка HTTP сохраняется как наблюдение, а не успешная проверка продукта', async () => {
  const recorder = await record('/http-error'); const result = await recorder.stop();
  assert.equal(result.report.initialResponseStatus, 503); assert.ok(result.report.warnings.some(w => w.includes('503')));
  await recorder.browser.close();
});
test('Рекордер не добавляет DOM-элементы сайта и не меняет разметку модального окна', async () => {
  const viewport = { width: 1024, height: 600 };
  const recorder = await record('/cart', { viewport });
  const baselineContext = await recorder.browser.newContext({ viewport });
  const baseline = await baselineContext.newPage(); await baseline.goto(base + '/cart');
  await baseline.getByRole('button', { name: 'Оформить', exact: true }).click();
  await recorder.page.getByRole('button', { name: 'Оформить', exact: true }).click();
  await recorder.controlPage.getByRole('button', { name: 'Завершить запись', exact: true }).click();
  const result = await recorder.stopped;
  const layout = page => page.evaluate(() => ({ height: innerHeight, width: innerWidth, dialog: document.querySelector('dialog').outerHTML, stopButtons: [...document.querySelectorAll('button')].filter(b => b.textContent.includes('Завершить запись')).length, panels: document.querySelectorAll('[data-qatt-recorder]').length }));
  assert.deepEqual(await layout(recorder.page), await layout(baseline));
  assert.equal((await layout(recorder.page)).panels, 0);
  assert.deepEqual(await recorder.page.locator('dialog').boundingBox(), await baseline.locator('dialog').boundingBox());
  assert.ok(!result.report.events.some(e => e.url === 'about:blank'));
  await baselineContext.close(); await recorder.browser.close();
});
test('Режим обычного окна не задаёт принудительный viewport', async () => {
  const recorder = await record('/', { viewport: null });
  assert.equal(recorder.page.viewportSize(), null);
  const result = await recorder.stop(); assert.equal(result.report.viewportMode, 'native-window');
  await recorder.browser.close();
});
