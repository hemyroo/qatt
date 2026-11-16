import { loadPlaybookFile } from '../lib/playbook-file.mjs';

try {
  if (process.argv.length !== 3) throw Error('Использование: npm run playbook:validate -- путь/сценарий.yaml');
  const playbook = await loadPlaybookFile(process.argv[2]);
  console.log(`Формат корректен: ${playbook.id}, шагов: ${playbook.steps.length}. Браузер не запускался; селекторы и бизнес-ожидания не проверялись.`);
} catch (error) { console.error(error.message); process.exitCode = 2; }
