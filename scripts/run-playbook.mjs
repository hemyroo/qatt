import { loadPlaybookFile } from '../lib/playbook-file.mjs';

try {
  const [file, ...options] = process.argv.slice(2);
  const environmentAt = options.indexOf('--environment');
  const environmentId = environmentAt >= 0 ? options[environmentAt + 1] : undefined;
  const executeAt = options.indexOf('--execute');
  const expected = new Set([environmentAt, environmentAt + 1, executeAt]);
  if (!file || !environmentId || environmentId.startsWith('--') || executeAt < 0 || options.some((_, index) => !expected.has(index)) || options.length !== 3) {
    throw Error('После просмотра и одобрения сценария: npm run playbook:run -- путь/сценарий.yaml --environment ID --execute');
  }
  const playbook = await loadPlaybookFile(file);
  if (playbook.steps.some(step => step.action.type === 'manual_pause')) throw Error('Этот запуск не поддерживает ручные паузы. Используйте отдельный интерактивный сценарий; в pipeline ручные паузы запрещены.');
  const { ensureWorkspace, getEnvironment, closeWorkspace } = await import('../lib/workspace.mjs');
  try {
    ensureWorkspace(process.env.QATT_APP_URL || 'http://127.0.0.1:3000');
    const environment = getEnvironment(environmentId, playbook.project_id);
    const { resolvePlaybook } = await import('../lib/playbook.mjs');
    resolvePlaybook(playbook, { runId: 'validation', baseUrl: environment.baseUrl });
    const { createRun, runDir } = await import('../lib/store.mjs');
    const { executeRun } = await import('../lib/runner.mjs');
    const run = await createRun(playbook, environment, { status: 'running', ownerPid: process.pid });
    console.log(`Запуск: ${run.id}\nОкружение: ${environment.name} · ${environment.baseUrl}`);
    await executeRun(run);
    console.log(`Результат: ${run.status}\n${run.message}\nМатериалы: ${runDir(run.id)}`);
    if (run.status !== 'passed') process.exitCode = 1;
  } finally { closeWorkspace(); }
} catch (error) { console.error(error.message); process.exitCode = 2; }
