import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';
import { validatePlaybook } from '../lib/playbook.mjs';
import { roostersPlaybook, roostersOrigins } from '../lib/roosters-playbook.mjs';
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
