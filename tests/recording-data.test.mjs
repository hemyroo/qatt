import test from 'node:test';
import assert from 'node:assert/strict';
import { safeUrl, scrubStructure, scrubText } from '../lib/recording-data.mjs';

test('Запись URL исключает логин, пароль, query и fragment', () => {
  assert.equal(safeUrl('https://login:password@stage.test/cart?phone=123&token=secret#code'), 'https://stage.test/cart');
  assert.equal(safeUrl('javascript:alert(1)'), '[non-http-url]');
  assert.equal(scrubText('Ошибка https://user:password@stage.test/cart?token=SECRET#code'), 'Ошибка https://stage.test/cart');
});
test('Из структуры исключаются значения полей, токены и тела запросов', () => {
  const result = scrubStructure({ type: 'click', target: { name: 'Корзина', value: 'SECRET', password: 'SECRET', cookie: 'SECRET' }, headers: { Authorization: 'SECRET' }, body: 'SECRET', href: 'https://stage.test/cart?secret=x' });
  assert.deepEqual(result, { type: 'click', target: { name: 'Корзина' }, href: 'https://stage.test/cart' });
});
test('Подписи скрывают распространённые телефоны, email и токены, сохраняя цены', () => {
  assert.equal(scrubText('225 ₽ + 25 ₽'), '225 ₽ + 25 ₽');
  assert.equal(scrubText('user@example.test +7 (999) 123-45-67'), '[email] [phone]');
  assert.equal(scrubText('Bearer abcd.123.efg'), 'Bearer [redacted]');
});
