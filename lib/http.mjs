import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cancelRun, createRun, listRuns, readRun, runDir, validRunId } from './store.mjs';
import { validatePlaybook, resolvePlaybook } from './playbook.mjs';

const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
export async function handleApi(request) {
  const url = new URL(request.url);
  try {
    if (request.method === 'POST') {
      if (request.headers.get('origin') !== url.origin) return json({ error: 'Запрос должен исходить из qatt' }, 403);
    }
    if (url.pathname === '/api/runs' && request.method === 'GET') {
      const runs = await listRuns();
      return json(runs.map(({ id, name, status, createdAt, startedAt, finishedAt, environment, message, engine }) => ({ id, name, status, createdAt, startedAt, finishedAt, environment, message, engine })));
    }
    if (url.pathname === '/api/runs' && request.method === 'POST') {
      const raw = await request.text();
      if (raw.length > 100000) return json({ error: 'Плейбук слишком большой' }, 413);
      let body;
      try { body = JSON.parse(raw); } catch { return json({ error: 'Неверный JSON' }, 400); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Ожидается объект запроса' }, 400);
      const issues = validatePlaybook(body.playbook);
      if (issues.length) return json({ error: issues.join('; ') }, 422);
      if (body.playbook.project_id !== 'demo-tasks') return json({ error: 'Сейчас настроен только учебный проект demo-tasks' }, 422);
      if (body.playbook.execution.engine !== 'scripted') return json({ error: 'AI API пока не подключён. Выберите сценарный движок.' }, 422);
      if (!['fixed', 'buggy'].includes(body.variant)) return json({ error: 'Выберите fixed или buggy' }, 422);
      const baseUrl = process.env.QATT_APP_URL || url.origin;
      const environment = { name: body.variant === 'fixed' ? 'Исправленная версия' : 'Ошибка сохранения', baseUrl, basePath: `/demo/${body.variant}`, variant: body.variant };
      try { resolvePlaybook(body.playbook, { runId: 'validation', baseUrl }); } catch (e) { return json({ error: e.message }, 422); }
      const run = await createRun(body.playbook, environment);
      return json({ id: run.id, status: run.status }, 201);
    }
    const match = url.pathname.match(/^\/api\/runs\/([^/]+)(?:\/(cancel|artifacts)(?:\/([^/]+))?)?$/);
    if (!match || !validRunId(match[1])) return json({ error: 'Не найдено' }, 404);
    const [, id, operation, encodedName] = match;
    if (operation === 'cancel' && request.method === 'POST') { await cancelRun(id); return json({ accepted: true }); }
    if (!operation && request.method === 'GET') return json(await readRun(id));
    if (operation === 'artifacts' && encodedName && request.method === 'GET') {
      const name = decodeURIComponent(encodedName);
      if (!/^[a-zA-Z0-9_-]+\.(png|webm|zip|json|md)$/.test(name)) return json({ error: 'Неверный файл' }, 400);
      const run = await readRun(id);
      if (!run.artifacts.some(a => a.name === name)) return json({ error: 'Файл отсутствует в отчёте' }, 404);
      const bytes = await readFile(join(runDir(id), name));
      const contentType = { png: 'image/png', webm: 'video/webm', zip: 'application/zip', json: 'application/json', md: 'text/markdown; charset=utf-8' }[name.split('.').pop()];
      return new Response(bytes, { headers: { 'Content-Type': contentType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `${name.endsWith('.png') || name.endsWith('.webm') ? 'inline' : 'attachment'}; filename="${name}"` } });
    }
    return json({ error: 'Метод не поддерживается' }, 405);
  } catch (e) { return json({ error: e.code === 'ENOENT' ? 'Запуск или файл не найден' : e.message }, e.code === 'ENOENT' ? 404 : 500); }
}
