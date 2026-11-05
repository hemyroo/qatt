import { demoPlaybook } from '../lib/demo-playbook.mjs';

const base = process.env.QATT_APP_URL || 'http://127.0.0.1:3000';
for (const [variant, expected] of [['buggy', 'failed'], ['fixed', 'passed']]) {
  const response = await fetch(`${base}/api/runs`, {
    method: 'POST', headers: { Origin: new URL(base).origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ playbook: demoPlaybook(), variant }),
  });
  const value = await response.json();
  if (!response.ok) throw Error(value.error);
  console.log(`Запущено ${variant}: ${value.id}`);
  const deadline = Date.now() + 90000;
  let completed = false;
  while (Date.now() < deadline) {
    const result = await fetch(`${base}/api/runs/${value.id}`);
    if (!result.ok) throw Error(`Не удалось прочитать отчёт: ${result.status}`);
    const run = await result.json();
    if (!['queued', 'running'].includes(run.status)) {
      console.log(`${run.status}: ${run.message}`);
      if (run.status !== expected) throw Error(`Ожидался статус ${expected}`);
      for (const kind of ['screenshot', 'video', 'trace', 'logs']) if (!run.artifacts.some(a => a.kind === kind)) throw Error(`Не записан материал ${kind}`);
      if (variant === 'buggy' && !run.artifacts.some(a => a.kind === 'bug-report')) throw Error('Не создан баг-репорт');
      completed = true; break;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!completed) throw Error('Прогон не завершился за 90 секунд. Проверьте worker.');
}
console.log(`Два настоящих демонстрационных прогона сохранены: ${base}/runs`);
