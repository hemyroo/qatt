import { roostersNegativeAuthPlaybook, roostersOrigins } from '../lib/roosters-playbook.mjs';
import { ensureWorkspace, getEnvironment, saveEnvironment, closeWorkspace } from '../lib/workspace.mjs';
import { createRun } from '../lib/store.mjs';
import { executeRun } from '../lib/runner.mjs';

try {
  ensureWorkspace(process.env.QATT_APP_URL || 'http://127.0.0.1:3000');
  const existing = getEnvironment('roosters-stage', 'roosters');
  if (existing.baseUrl !== 'https://stage.roosters-dev.ru') throw Error('Адрес roosters-stage изменён. Проверьте окружение перед запуском.');
  const environment = saveEnvironment({ ...existing, allowedOrigins: [...new Set([...existing.allowedOrigins, ...roostersOrigins])] });
  const run = await createRun(roostersNegativeAuthPlaybook(), environment, { status: 'running', ownerPid: process.pid });
  console.log('Запускаю негативную проверку Roosters: пустой телефон. Браузер действует самостоятельно.');
  console.log('Запуск:', run.id);
  process.env.QATT_HEADED = '1';
  await executeRun(run);
  console.log('\nРезультат:', run.status, '\n', run.message);
  console.log('Файлы отчёта: .qatt/runs/' + run.id);
  if (run.status !== 'passed') process.exitCode = 1;
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { closeWorkspace(); }
