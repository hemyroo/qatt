const actions = ['navigate', 'click', 'fill', 'manual_pause'];
const checks = ['visible', 'hidden', 'disabled', 'enabled', 'text_contains', 'text_equals', 'input_value_equals', 'url_path_equals'];
const roles = ['button', 'link', 'heading', 'listitem', 'status', 'textbox', 'checkbox', 'row', 'cell', 'dialog', 'alert'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const integer = (value, max) => Number.isInteger(value) && value > 0 && value <= max;
export const relativePath = value => typeof value === 'string' && /^\/(?!\/)/.test(value) && !/[\\\x00-\x20]/.test(value);

/** Validate untrusted API/import input before opening a browser. */
export function validatePlaybook(p) {
  const errors = [];
  function fields(value, allowed, at) {
    if (!object(value)) { errors.push(`${at}: ожидается объект`); return false; }
    for (const key of Object.keys(value)) if (!allowed.includes(key)) errors.push(`${at}: неизвестное поле ${key}`);
    return true;
  }
  const ids = new Set();
  function id(value, at) { if (!text(value) || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(value) || ids.has(value)) errors.push(`${at}: неверный или повторяющийся id`); else ids.add(value); }
  function target(t, at, labelOnly = false, depth = 0) {
    if (depth > 3) { errors.push(`${at}: слишком глубокая вложенность scope`); return; }
    if (!fields(t, ['role', 'name', 'label', 'css', 'text', 'has_text', 'index', 'scope'], at)) return;
    const strategies = ['role', 'label', 'css', 'text'].filter(k => t[k] !== undefined);
    if (strategies.length !== 1) errors.push(`${at}: выберите один способ поиска: role/name, label, css или text`);
    if (t.role !== undefined && (!roles.includes(t.role) || !text(t.name))) errors.push(`${at}: неверные role/name`);
    if (t.name !== undefined && t.role === undefined) errors.push(`${at}: name используется с role`);
    for (const key of ['label', 'css', 'text', 'has_text']) if (t[key] !== undefined && (!text(t[key]) || t[key].length > 2000)) errors.push(`${at}: неверный ${key}`);
    if (t.index !== undefined && (!Number.isInteger(t.index) || t.index < 0 || t.index > 1000)) errors.push(`${at}: index должен быть целым от 0 до 1000`);
    if (t.scope !== undefined) target(t.scope, `${at}.scope`, false, depth + 1);
    if (labelOnly && t.role !== undefined && t.role !== 'textbox') errors.push(`${at}: действие требует поле ввода`);
  }
  const checkIds = new Set();
  const optionalCheckIds = new Set();
  function check(c, at, precondition = false) {
    if (!fields(c, ['id', 'type', 'target', 'value'], at)) return;
    id(c.id, at); if (!precondition) checkIds.add(c.id);
    if (!checks.includes(c.type)) errors.push(`${at}: неизвестная проверка`);
    if (c.type === 'url_path_equals') { if (!relativePath(c.value) || c.target !== undefined) errors.push(`${at}: нужен относительный путь без target`); }
    else target(c.target, `${at}.target`, c.type === 'input_value_equals');
    if (c.type === 'input_value_equals' ? typeof c.value !== 'string' : !['visible', 'hidden', 'disabled', 'enabled'].includes(c.type) && !text(c.value)) errors.push(`${at}: нужно ожидаемое значение`);
    if (['visible', 'hidden', 'disabled', 'enabled'].includes(c.type) && c.value !== undefined) errors.push(`${at}: ${c.type} не использует value`);
  }
  if (!fields(p, ['schema_version', 'id', 'revision', 'name', 'goal', 'project_id', 'tags', 'notes', 'inputs', 'preconditions', 'preconditions_entry_path', 'execution', 'steps', 'success', 'cleanup'], 'playbook')) return errors;
  if (p.schema_version !== '1.0') errors.push('Поддерживается schema_version 1.0');
  if (!text(p.id) || !/^[a-z][a-z0-9-]*$/.test(p.id)) errors.push('Неверный id плейбука');
  if (!integer(p.revision, 1000000)) errors.push('Неверная revision');
  for (const key of ['name', 'goal', 'project_id']) if (!text(p[key])) errors.push(`Заполните ${key}`);
  if (p.notes !== undefined && typeof p.notes !== 'string') errors.push('notes должна быть строкой');
  if (p.tags !== undefined && (!Array.isArray(p.tags) || !p.tags.every(text))) errors.push('tags должен быть массивом строк');
  if (p.inputs !== undefined && fields(p.inputs, Object.keys(p.inputs ?? {}), 'inputs')) {
    for (const [key, input] of Object.entries(p.inputs)) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key)) errors.push('Неверное имя параметра');
      if (fields(input, ['type', 'default'], `inputs.${key}`) && (input.type !== 'string' || (input.default !== undefined && typeof input.default !== 'string'))) errors.push(`inputs.${key}: нужен тип string`);
    }
  }
  if (!Array.isArray(p.preconditions)) errors.push('preconditions должен быть массивом');
  else { p.preconditions.forEach((c, i) => check(c, `preconditions.${i}`, true)); if (p.preconditions.length && !relativePath(p.preconditions_entry_path)) errors.push('Нужен preconditions_entry_path'); }
  if (fields(p.execution, ['engine', 'mode', 'allowed_actions', 'max_duration_seconds', 'step_timeout_seconds', 'max_actions', 'max_model_calls'], 'execution')) {
    const e = p.execution;
    if (!['scripted', 'ai'].includes(e.engine) || !['strict', 'adaptive'].includes(e.mode)) errors.push('Неверный движок или режим');
    if (e.engine === 'scripted' && (e.mode !== 'strict' || e.max_model_calls !== 0)) errors.push('Сценарный движок требует strict и max_model_calls=0');
    if (e.engine === 'ai' && !integer(e.max_model_calls, 100)) errors.push('AI требует положительный max_model_calls, не более 100');
    if (!Array.isArray(e.allowed_actions) || !e.allowed_actions.length || e.allowed_actions.some(a => !actions.includes(a))) errors.push('Неверный allowed_actions');
    for (const [key, max] of [['max_duration_seconds', 600], ['step_timeout_seconds', 60], ['max_actions', 200]]) if (!integer(e[key], max)) errors.push(`Неверный лимит ${key}, максимум ${max}`);
  }
  if (!Array.isArray(p.steps) || p.steps.length < 1 || p.steps.length > 100) errors.push('Нужно от 1 до 100 шагов');
  else p.steps.forEach((s, i) => {
    const at = `steps.${i + 1}`;
    if (!fields(s, ['id', 'intent', 'action', 'checks', 'optional'], at)) return;
    if (s.optional !== undefined && typeof s.optional !== 'boolean') errors.push(`${at}: optional должен быть boolean`);
    if (s.optional && s.action?.type !== 'click') errors.push(`${at}: optional поддерживается только для click`);
    id(s.id, at); if (!text(s.intent)) errors.push(`${at}: нужен intent`);
    if (fields(s.action, ['type', 'path', 'target', 'value'], `${at}.action`)) {
      const a = s.action;
      if (!actions.includes(a.type) || !Array.isArray(p.execution?.allowed_actions) || !p.execution.allowed_actions.includes(a.type)) errors.push(`${at}: действие не разрешено`);
      if (a.type === 'navigate') { if (!relativePath(a.path) || a.target !== undefined || a.value !== undefined) errors.push(`${at}: неверная навигация`); }
      else if (a.type === 'manual_pause') { if (a.target !== undefined || a.path !== undefined || !text(a.value)) errors.push(`${at}: manual_pause требует только текстовое value`); }
      else { target(a.target, `${at}.target`, a.type === 'fill'); if (a.path !== undefined) errors.push(`${at}: path только для navigate`); }
      if (a.type === 'fill' && typeof a.value !== 'string') errors.push(`${at}: нужен value для fill`);
      if (a.type === 'click' && a.value !== undefined) errors.push(`${at}: click не использует value`);
    }
    if (!Array.isArray(s.checks) || !s.checks.length) errors.push(`${at}: нужна хотя бы одна проверка`);
    else s.checks.forEach(c => { check(c, `${at}.checks`); if (s.optional && c?.id) optionalCheckIds.add(c.id); });
  });
  if (fields(p.success, ['required_checks'], 'success') && (!Array.isArray(p.success.required_checks) || !p.success.required_checks.length || p.success.required_checks.some(id => !checkIds.has(id)))) errors.push('success должен ссылаться на существующие проверки шагов');
  if (Array.isArray(p.success?.required_checks) && p.success.required_checks.some(id => optionalCheckIds.has(id))) errors.push('Итоговые проверки не могут ссылаться на optional-шаги');
  if (fields(p.cleanup, ['policy', 'reason'], 'cleanup') && (p.cleanup.policy !== 'none' || !text(p.cleanup.reason))) errors.push('В текущем исполнителе cleanup поддерживает только none с reason');
  return errors;
}

export function resolvePlaybook(playbook, { runId, baseUrl, inputs = {} }) {
  const definitions = playbook.inputs ?? {};
  for (const name of Object.keys(inputs)) if (!Object.hasOwn(definitions, name) || typeof inputs[name] !== 'string') throw Error(`Неизвестный или неверный параметр ${name}`);
  for (const [name, definition] of Object.entries(definitions)) if (typeof (inputs[name] ?? definition.default) !== 'string') throw Error(`Не задан параметр ${name}`);
  function expand(value, stack = []) {
    return value.replace(/\$\{([^}]+)\}/g, (_, ref) => {
      if (ref === 'run.id') return runId;
      if (ref === 'env.base_url') return baseUrl;
      if (!ref.startsWith('inputs.')) throw Error(`Неизвестная или недоступная ссылка ${ref}`);
      const name = ref.slice(7);
      if (!Object.hasOwn(definitions, name) || stack.includes(name)) throw Error(`Неизвестный или циклический параметр ${name}`);
      const raw = inputs[name] ?? definitions[name].default;
      if (typeof raw !== 'string') throw Error(`Не задан параметр ${name}`);
      return expand(raw, [...stack, name]);
    });
  }
  function walk(value) { if (typeof value === 'string') return expand(value); if (Array.isArray(value)) return value.map(walk); if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v)])); return value; }
  return walk(playbook);
}

export function targetUrl(baseUrl, basePath, path) {
  if (!relativePath(path)) throw Error('Недопустимый путь');
  const base = new URL(baseUrl);
  const result = new URL(`${basePath}${path}`, base.origin);
  if (result.origin !== base.origin || !result.pathname.startsWith(`${basePath}/`)) throw Error('Путь выходит за пределы окружения');
  return result.href;
}

export const normalizeText = value => value.trim().replace(/\s+/g, ' ');
