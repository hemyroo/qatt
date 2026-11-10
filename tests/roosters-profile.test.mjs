import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { validatePlaybook } from '../lib/playbook.mjs';
import { roostersPlaybook, roostersNegativeAuthPlaybook, roostersQuantityPlaybook, roostersDecrementPlaybook, roostersRemoveLastItemPlaybook, roostersManualAuthPlaybook, roostersOrigins } from '../lib/roosters-playbook.mjs';
test('Плейбук из записи соответствует схеме и опубликованному YAML', async () => {
  const p = roostersPlaybook(); assert.deepEqual(validatePlaybook(p), []);
  assert.deepEqual(parse(await readFile('examples/playbooks/roosters-guest-checkout.yaml', 'utf8')), p);
  assert.ok(roostersOrigins.includes('https://stage.api.roosters-dev.ru'));
});
test('Цель optional-шага нельзя сделать обязательным итогом прогона', () => {
  const p = roostersPlaybook(); p.success.required_checks.push('cookies-closed');
  assert.ok(validatePlaybook(p).some(e => e.includes('optional')));
});
test('Смешанные стратегии, отрицательные индексы и глубокие scope отклоняются', () => {
  for (const target of [{ css: 'button', role: 'button', name: 'Купить' }, { text: 'Купить', index: -1 }, { css: 'button', scope: { css: 'div', scope: { css: 'div', scope: { css: 'div', scope: { css: 'div' } } } } }]) {
    const p = roostersPlaybook(); p.steps[3].action.target = target; assert.ok(validatePlaybook(p).length);
  }
});
test('Точное ожидание пустого поля поддерживается без произвольного кода', () => {
  const p = roostersPlaybook(); p.steps.at(-1).checks.push({ id: 'empty', type: 'input_value_equals', target: { css: '#phone' }, value: '' }); assert.deepEqual(validatePlaybook(p), []);
  p.steps.at(-1).checks.at(-1).target.script = 'alert(1)'; assert.ok(validatePlaybook(p).length);
});
test('Сценарий не вводит телефон и не нажимает отправку кода', () => {
  const p = roostersPlaybook(); assert.ok(p.steps.every(s => s.action.type !== 'fill'));
  assert.ok(p.steps.every(s => s.action.target?.name !== 'Отправить код'));
  assert.equal(p.steps.at(-1).action.target.name, 'Оформить');
});
test('Негативный сценарий пустого телефона остаётся на форме входа', () => {
  const p = roostersNegativeAuthPlaybook();
  assert.deepEqual(validatePlaybook(p), []);
  assert.deepEqual(parse(readFileSync('examples/playbooks/roosters-negative-empty-phone.yaml', 'utf8')).success, p.success);
  assert.equal(p.tags.includes('negative'), true);
  assert.equal(p.steps.at(-1).action.target.name, 'Оформить');
  assert.ok(p.success.required_checks.includes('phone-still-empty'));
  assert.ok(p.success.required_checks.includes('send-code-disabled'));
  assert.ok(p.success.required_checks.includes('no-order-confirmation'));
});
test('Сценарий изменения количества проверяет новую сумму корзины', () => {
  const p = roostersQuantityPlaybook();
  assert.deepEqual(validatePlaybook(p), []);
  assert.equal(p.steps.find(s => s.id === 'increase-quantity').action.target.name, '+');
  assert.ok(p.success.required_checks.includes('quantity-two'));
  assert.ok(p.success.required_checks.includes('quantity-total'));
});
test('Сценарий уменьшения количества возвращает исходную сумму', () => {
  const p = roostersDecrementPlaybook();
  assert.deepEqual(validatePlaybook(p), []);
  assert.equal(p.steps.find(s => s.id === 'decrease-quantity').action.target.name, '-');
  assert.ok(p.success.required_checks.includes('quantity-one-again'));
  assert.ok(p.success.required_checks.includes('quantity-total-again'));
});
test('Сценарий уменьшения с одного товара проверяет пустую корзину', () => {
  const p = roostersRemoveLastItemPlaybook();
  assert.deepEqual(validatePlaybook(p), []);
  assert.equal(p.id, 'roosters-cart-remove-last-item');
  assert.equal(p.steps.find(s => s.id === 'remove-last-item-by-decrement').action.target.name, '-');
  assert.ok(p.success.required_checks.includes('empty-cart-message'));
  assert.ok(p.success.required_checks.includes('empty-cart-quantity'));
  assert.ok(p.success.required_checks.includes('empty-cart-total'));
  assert.equal(p.steps.some(s => s.id === 'request-checkout'), false);
  assert.equal(p.success.required_checks.includes('phone-requested'), false);
});
test('Ручная авторизация требует отдельный checkpoint запроса и завершения OTP', () => {
  const p = roostersManualAuthPlaybook();
  assert.deepEqual(validatePlaybook(p), []);
  assert.equal(p.steps.at(-2).action.type, 'manual_pause');
  assert.equal(p.steps.at(-1).action.type, 'manual_pause');
  assert.ok(p.success.required_checks.includes('auth-dialog-closed'));
});
