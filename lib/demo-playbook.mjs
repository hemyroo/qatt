export function demoPlaybook() {
  const title = 'Задача qatt ${run.id}';
  const item = { role: 'listitem', name: title };
  return {
    schema_version: '1.0', id: 'create-task', revision: 1, name: 'Создание и сохранение задачи', project_id: 'demo-tasks',
    goal: 'Созданная задача остаётся в списке после обновления страницы.', tags: ['e2e', 'smoke', 'regression'], preconditions: [],
    execution: { engine: 'scripted', mode: 'strict', allowed_actions: ['navigate', 'fill', 'click'], max_duration_seconds: 60, step_timeout_seconds: 3, max_actions: 10, max_model_calls: 0 },
    steps: [
      { id: 'open', intent: 'Открыть список задач', action: { type: 'navigate', path: '/tasks' }, checks: [{ id: 'opened', type: 'visible', target: { role: 'heading', name: 'Задачи' } }] },
      { id: 'fill', intent: 'Ввести уникальное название', action: { type: 'fill', target: { label: 'Название задачи' }, value: title }, checks: [{ id: 'filled', type: 'input_value_equals', target: { label: 'Название задачи' }, value: title }] },
      { id: 'submit', intent: 'Создать задачу', action: { type: 'click', target: { role: 'button', name: 'Создать задачу' } }, checks: [{ id: 'created', type: 'visible', target: item }] },
      { id: 'reload', intent: 'Обновить страницу и проверить сохранение', action: { type: 'navigate', path: '/tasks' }, checks: [{ id: 'persisted', type: 'visible', target: item }] },
    ], success: { required_checks: ['created', 'persisted'] }, cleanup: { policy: 'none', reason: 'Изолированная браузерная сессия; данные исчезают при её закрытии.' },
  };
}
