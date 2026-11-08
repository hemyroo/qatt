import { mkdir, readdir, readFile, rename, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
export const dataRoot = process.env.QATT_DATA_DIR || join(process.cwd(), '.qatt', 'runs');
export const validRunId = id => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
export function runDir(id) { if (!validRunId(id)) throw Error('Неверный id запуска'); return join(dataRoot, id); }
export async function exists(path) { try { await access(path); return true; } catch { return false; } }
export async function writeJson(path, value) {
  const tmp = `${path}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
  // Windows can briefly lock the destination while another process reads it.
  // Keep atomic replacement; retry transient locks rather than truncating the report.
  for (let attempt = 0; ; attempt++) {
    try { await rename(tmp, path); return; }
    catch (e) { if (!['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || attempt >= 12) throw e; await new Promise(resolve => setTimeout(resolve, 20 * (attempt + 1))); }
  }
}
export async function readRun(id) { return JSON.parse(await readFile(join(runDir(id), 'result.json'), 'utf8')); }
export async function writeRun(run) { await writeJson(join(runDir(run.id), 'result.json'), run); }
export async function createRun(playbook, environment, { status = 'queued', ownerPid } = {}) {
  if (!['queued', 'running'].includes(status)) throw Error('Неверный начальный статус запуска');
  const id = randomUUID(); const dir = runDir(id);
  await mkdir(dir, { recursive: true });
  const run = { id, name: playbook.name, status, ...(ownerPid ? { ownerPid } : {}), createdAt: new Date().toISOString(), engine: playbook.execution.engine, environment, playbook, steps: [], artifacts: [], warnings: [] };
  await writeRun(run); return run;
}
export async function listRuns() {
  await mkdir(dataRoot, { recursive: true });
  const ids = (await readdir(dataRoot)).filter(validRunId);
  const runs = await Promise.all(ids.map(id => readRun(id).catch(() => null)));
  return runs.filter(Boolean).sort((a,b) => b.createdAt.localeCompare(a.createdAt));
}
export async function cancelRun(id) { const run = await readRun(id); if (['queued', 'running'].includes(run.status)) await writeFile(join(runDir(id), 'cancel'), 'cancel'); return run; }
