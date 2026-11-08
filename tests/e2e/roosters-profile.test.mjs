import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { roostersPlaybook } from '../../lib/roosters-playbook.mjs';
let server, folder, origin, mode = 'correct', codeRequests = 0, createRun, executeRun;
before(async () => {
  await mkdir('.qatt', { recursive: true }); folder = await mkdtemp(join(process.cwd(), '.qatt', 'roosters-profile-'));
  process.env.QATT_DATA_DIR = folder; delete process.env.QATT_HEADED;
  ({ createRun } = await import('../../lib/store.mjs')); ({ executeRun } = await import('../../lib/runner.mjs'));
  server = createServer((request, response) => {
    if (request.url === '/send-code') { codeRequests++; response.end('not-used'); return; }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (request.url === '/cart') {
      response.end(`<!doctype html><html lang="ru"><body><main id="cart" hidden><p>Самовывоз Пиццерия на Жилгородке</p><p>1 товар на сумму 225 ₽</p><p>Тестовый товар</p><p>Маленькая 24 см</p><p>Фирменный красный соус</p><p>Стоимость товаров 225 ₽</p><p>В том числе упаковка (1) 25 ₽</p><p>Доставка 0 ₽</p><p>Итого ${mode === 'wrong-total' ? '226' : '225'} ₽</p><button onclick="document.querySelector('#auth').showModal()">Оформить</button></main><dialog id="auth"><h2>Вход</h2><input id="phone" type="tel"><button onclick="fetch('/send-code')">Отправить код</button></dialog><script>if(sessionStorage.getItem('has-cart')==='yes')document.querySelector('#cart').hidden=false;</script></body></html>`); return;
    }
    response.end(`<!doctype html><html lang="ru"><body>
      <section id="picca"><h2>Пицца</h2><img alt="Тестовый товар" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80'%3E%3Crect width='80' height='80' fill='orange'/%3E%3C/svg%3E" onclick="document.querySelector('#product').hidden=false"></section>
      <div id="product" hidden><h2>Тестовый товар</h2><p>Маленькая 24 см</p><p>Фирменный красный соус</p><button class="product__add-btn" onclick="add()">В корзину за 225 ₽</button></div>
      <dialog id="delivery"><h2>Выберите тип доставки</h2><button class="dialog__close-btn" onclick="this.parentElement.close()">×</button><span onclick="document.querySelector('#shops').hidden=false">Самовывоз</span><div id="shops" hidden><span onclick="picked=true;document.querySelector('#delivery').close()">Краснополянская, 46б</span></div></dialog>
      ${mode === 'no-optional' ? '' : '<button class="cookie-banner__btn" onclick="this.remove()">ОК</button>'}
      <a id="cart-link" href="/cart" hidden>В корзине 225 ₽</a><script>let picked=false;function add(){if(!picked){document.querySelector('#delivery').showModal();return}sessionStorage.setItem('has-cart','yes');document.querySelector('#product').hidden=true;document.querySelector('#cart-link').hidden=false}${mode === 'no-optional' ? '' : "document.querySelector('#delivery').showModal();"}</script>
      </body></html>`);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); if (folder) await rm(folder, { recursive: true, force: true }); });
async function runProfile(variant) {
  mode = variant;
  const p = roostersPlaybook(); p.execution.step_timeout_seconds = 3;
  const run = await createRun(p, { id: 'fixture', name: 'Локальный стенд, повторяющий переходы из записи', baseUrl: origin, basePath: '', allowedOrigins: [origin] }, { status: 'running', ownerPid: process.pid });
  return executeRun(run);
}
test('Плейбук самостоятельно проходит записанную последовательность до входа', async () => {
  const run = await runProfile('correct'); assert.equal(run.status, 'passed', run.message);
  assert.equal(run.steps.length, 10); assert.ok(run.steps.at(-1).checks.some(c => c.id === 'phone-requested' && c.status === 'passed'));
  assert.equal(codeRequests, 0); assert.ok(run.artifacts.some(a => a.kind === 'video'));
});
test('Отсутствующие начальные окна пропускаются, основной путь остаётся обязательным', async () => {
  const run = await runProfile('no-optional'); assert.equal(run.status, 'passed', run.message);
  assert.equal(run.steps[1].status, 'skipped'); assert.equal(run.steps[2].status, 'skipped'); assert.equal(codeRequests, 0);
});
test('Неверный итог корзины обнаруживается до оформления', async () => {
  const run = await runProfile('wrong-total'); assert.equal(run.status, 'failed', run.message);
  assert.match(run.message, /cart-total/); assert.ok(!run.steps.some(s => s.id === 'request-checkout')); assert.equal(codeRequests, 0);
});
