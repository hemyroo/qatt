import { roostersOrigins } from '../lib/roosters-playbook.mjs';
import { createRoostersSuite, roostersSuites } from '../lib/roosters-suites.mjs';
import { ensureWorkspace, getEnvironment, saveEnvironment, closeWorkspace } from '../lib/workspace.mjs';
import { createRun } from '../lib/store.mjs';
import { executeRun } from '../lib/runner.mjs';

const suiteName = process.argv[2] || 'smoke';
if (!roostersSuites[suiteName]) {
  console.error(`Неизвестный набор: ${suiteName}. Доступны: ${Object.keys(roostersSuites).join(', ')}`);
  process.exitCode = 2;
} else {
  try {
    ensureWorkspace(process.env.QATT_APP_URL || 'http://127.0.0.1:3000');
    const existing = getEnvironment('roosters-stage', 'roosters');
    if (existing.baseUrl !== 'https://stage.roosters-dev.ru') throw Error('Адрес roosters-stage изменён. Проверьте окружение перед запуском.');
    const environment = saveEnvironment({ ...existing, allowedOrigins: [...new Set([...existing.allowedOrigins, ...roostersOrigins])] });
    const results = [];
    for (const { id: label, playbook } of createRoostersSuite(suiteName)) {
      const run = await createRun(playbook, environment, { status: 'running', ownerPid: process.pid });
      console.log(`\n[${label}] запуск ${run.id}`);
      await executeRun(run);
      results.push({ label, id: run.id, status: run.status });
      console.log(`[${label}] ${run.status}`);
    }
    console.log(`\nНабор ${suiteName}:`);
    for (const result of results) console.log(`- ${result.label}: ${result.status} (.qatt/runs/${result.id})`);
    if (results.some(result => result.status !== 'passed')) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
  finally { closeWorkspace(); }
}
