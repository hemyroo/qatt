import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlaybook, resolvePlaybook, targetUrl, normalizeText } from '../lib/playbook.mjs';
import { demoPlaybook } from '../lib/demo-playbook.mjs';

test('Полный демонстрационный сценарий соответствует формату', () => assert.deepEqual(validatePlaybook(demoPlaybook()), []));
test('Некорректные входы дают ошибки валидации, не исключения', () => {
  for (const value of [null, [], true, 'playbook', {}, { steps: [null], execution: { allowed_actions: 3 } }]) assert.ok(validatePlaybook(value).length);
});
test('Повторяющиеся id и несуществующие итоговые проверки отклоняются', () => {
  const p = demoPlaybook(); p.steps[1].id = p.steps[0].id; p.success.required_checks = ['missing'];
  const issues = validatePlaybook(p); assert.ok(issues.some(e => e.includes('повторяющийся'))); assert.ok(issues.some(e => e.includes('success')));
});
test('Неразрешённое действие и некорректный движок не проходят проверку', () => {
  const p = demoPlaybook(); p.execution.allowed_actions = ['navigate']; p.execution.mode = 'adaptive';
  assert.ok(validatePlaybook(p).length >= 2);
});
test('Пропуск проверок и неизвестные поля отклоняются', () => {
  const p = demoPlaybook(); p.steps[0].checks = []; p.script = 'process.exit()';
  assert.ok(validatePlaybook(p).some(e => e.includes('проверка'))); assert.ok(validatePlaybook(p).some(e => e.includes('script')));
});
test('Навигация остаётся внутри выбранного окружения', () => {
  assert.equal(targetUrl('http://localhost:3000', '/demo/fixed', '/tasks'), 'http://localhost:3000/demo/fixed/tasks');
  for (const value of ['//evil.test', 'https://evil.test', '/../../api/runs', '/%2e%2e/%2e%2e/api/runs', '/\\evil.test', '/tasks\n']) assert.throws(() => targetUrl('http://localhost:3000', '/demo/fixed', value));
});
test('Параметры разрешаются рекурсивно и одинаково в действиях и проверках', () => {
  const p = demoPlaybook(); p.inputs = { title: { type: 'string', default: 'Задача ${run.id}' } };
  p.steps[1].action.value = '${inputs.title}'; p.steps[1].checks[0].value = '${inputs.title}';
  const result = resolvePlaybook(p, { runId: 'abc', baseUrl: 'http://localhost' });
  assert.equal(result.steps[1].action.value, 'Задача abc'); assert.equal(result.steps[1].checks[0].value, 'Задача abc');
  assert.equal(p.steps[1].action.value, '${inputs.title}');
});
test('Циклы, неизвестные ссылки и отсутствующие данные отклоняются', () => {
  for (const defaultValue of ['${inputs.title}', '${inputs.missing}', '${secrets.PASSWORD}']) {
    const p = demoPlaybook(); p.inputs = { title: { type: 'string', default: defaultValue } };
    assert.throws(() => resolvePlaybook(p, { runId: 'a', baseUrl: 'http://localhost' }));
  }
  const p = demoPlaybook(); p.inputs = { title: { type: 'string' } };
  assert.throws(() => resolvePlaybook(p, { runId: 'a', baseUrl: 'http://localhost' }));
});
test('Нормализация текста не скрывает различия содержания', () => {
  assert.equal(normalizeText('  Заказ\n  создан '), 'Заказ создан'); assert.notEqual(normalizeText('Заказ создан'), normalizeText('Заказ удалён'));
});
