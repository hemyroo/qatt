import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { dataRoot, exists, listRuns, runDir, writeRun } from '../lib/store.mjs';
import { executeRun } from '../lib/runner.mjs';

await mkdir(dataRoot, { recursive: true });
const lockPath = join(dataRoot, '.worker-lock');
let lock;
try { lock = await open(lockPath, 'wx'); }
catch (e) {
  if (e.code !== 'EEXIST') throw e;
  const pid = Number(await readFile(lockPath, 'utf8'));
  let alive = true;
  try { if (Number.isInteger(pid) && pid > 0) process.kill(pid, 0); else alive = false; } catch (error) { if (error.code === 'ESRCH') alive = false; }
  if (alive) throw Error('Worker уже запущен (или lock требует ручной проверки)');
  await unlink(lockPath); lock = await open(lockPath, 'wx');
}
await lock.writeFile(String(process.pid));
let stopping = false;
process.on('SIGINT', () => { stopping = true; });
process.on('SIGTERM', () => { stopping = true; });
console.log('qatt worker: готов, очередь —', dataRoot);
try {
  // No second worker can be running under this lock; interrupted jobs are explicit errors.
  for (const run of await listRuns()) if (run.status === 'running') {
    let ownerAlive = false;
    if (Number.isInteger(run.ownerPid) && run.ownerPid > 0) { try { process.kill(run.ownerPid, 0); ownerAlive = true; } catch (error) { ownerAlive = error.code !== 'ESRCH'; } }
    if (ownerAlive) continue;
    run.status = 'error'; run.message = 'Предыдущий исполнитель завершился во время прогона'; run.finishedAt = new Date().toISOString(); await writeRun(run);
  }
  while (!stopping) {
    const next = (await listRuns()).reverse().find(run => run.status === 'queued');
    if (!next) { await new Promise(resolve => setTimeout(resolve, 700)); continue; }
    if (await exists(join(runDir(next.id), 'cancel'))) { next.status = 'cancelled'; next.finishedAt = new Date().toISOString(); await writeRun(next); continue; }
    console.log('Запуск:', next.id, next.environment.name);
    try { await executeRun(next); }
    catch (e) { next.status = 'error'; next.message = e.message; next.finishedAt = new Date().toISOString(); await writeRun(next); }
    console.log('Результат:', next.status);
  }
} finally { await lock.close(); await unlink(lockPath).catch(() => {}); }
