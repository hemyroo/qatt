import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { cancelRun, createRun, listRuns, readRun, runDir, validRunId } from './store.mjs';
import { validatePlaybook, resolvePlaybook } from './playbook.mjs';
import { ensureWorkspace, listProjects, saveProject, saveEnvironment, getEnvironment, savePlaybook, listPlaybooks, playbookHistory } from './workspace.mjs';
import { roostersOrigins } from './roosters-playbook.mjs';
import { createRoostersSuite, roostersSuites } from './roosters-suites.mjs';

const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
export async function handleApi(request) {
  const url = new URL(request.url);
  try {
    if (request.method === 'POST') {
      if (request.headers.get('origin') !== url.origin) return json({ error: 'Запрос должен исходить из qatt' }, 403);
    }
    ensureWorkspace(process.env.QATT_APP_URL || url.origin);
    if (request.method === 'GET' && url.pathname === '/api/projects') return json(listProjects());
    if (request.method === 'GET' && url.pathname === '/api/playbooks') return json(listPlaybooks());
    if (request.method === 'GET' && url.pathname === '/api/playbooks/history') return json(playbookHistory(url.searchParams.get('project'), url.searchParams.get('id')));
    if (request.method === 'POST' && ['/api/projects', '/api/environments', '/api/playbooks'].includes(url.pathname)) {
      const raw = await request.text();
      if (raw.length > 100000) return json({ error: 'Слишком большой запрос' }, 413);
      let body;
      try { body = JSON.parse(raw); } catch { return json({ error: 'Неверный JSON' }, 400); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Ожидается объект' }, 400);
      if (url.pathname === '/api/projects') return json(saveProject(body), 201);
      if (url.pathname === '/api/environments') return json(saveEnvironment(body), 201);
      return json(savePlaybook(body.playbook, body.editorDraft), 201);
    }
    if (request.method === 'POST' && url.pathname === '/api/suites') {
      const raw = await request.text();
      if (raw.length > 10000) return json({ error: 'Запрос слишком большой' }, 413);
      let body;
      try { body = JSON.parse(raw); } catch { return json({ error: 'Неверный JSON' }, 400); }
      if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.name !== 'string' || !Object.hasOwn(roostersSuites, body.name)) {
        return json({ error: `Выберите готовый набор: ${Object.keys(roostersSuites).join(', ')}` }, 422);
      }
      const existing = getEnvironment('roosters-stage', 'roosters');
      if (existing.baseUrl !== 'https://stage.roosters-dev.ru') return json({ error: 'Адрес пилотного окружения изменён. Проверьте настройки перед запуском.' }, 422);
      const environment = saveEnvironment({ ...existing, allowedOrigins: [...new Set([...existing.allowedOrigins, ...roostersOrigins])] });
      const planned = createRoostersSuite(body.name);
      if (!planned) return json({ error: 'Не удалось загрузить состав набора' }, 422);
      for (const { playbook } of planned) {
        const issues = validatePlaybook(playbook);
        if (issues.length) return json({ error: issues.join('; ') }, 422);
        try { resolvePlaybook(playbook, { runId: 'validation', baseUrl: environment.baseUrl }); }
        catch (error) { return json({ error: error.message }, 422); }
      }
      const runs = [];
      for (const { id, playbook } of planned) {
        const run = await createRun(playbook, environment);
        runs.push({ id: run.id, name: run.name, caseId: id, status: run.status });
      }
      return json({ suite: body.name, runs }, 201);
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
      if (body.playbook.execution.engine !== 'scripted') return json({ error: 'qatt выполняет сценарные проверки. Codex используется для подготовки плейбуков; выберите сценарный движок.' }, 422);
      // Legacy demo clients can still send variant; real projects select a persisted environment.
      const environmentId = body.environmentId ?? (body.playbook.project_id === 'demo-tasks' && ['fixed', 'buggy'].includes(body.variant) ? `demo-${body.variant}` : null);
      if (typeof environmentId !== 'string') return json({ error: 'Выберите окружение проекта' }, 422);
      const environment = getEnvironment(environmentId, body.playbook.project_id);
      try { resolvePlaybook(body.playbook, { runId: 'validation', baseUrl: environment.baseUrl }); } catch (e) { return json({ error: e.message }, 422); }
      const run = await createRun(body.playbook, environment);
      return json({ id: run.id, status: run.status }, 201);
    }
    const match = url.pathname.match(/^\/api\/runs\/([^/]+)(?:\/(cancel|artifacts)(?:\/([^/]+))?)?$/);
    if (!match || !validRunId(match[1])) return json({ error: 'Не найдено' }, 404);
    const [, id, operation, encodedName] = match;
    if (operation === 'cancel' && request.method === 'POST') { await cancelRun(id); return json({ accepted: true }); }
    if (!operation && request.method === 'GET') {
      const run = await readRun(id);
      const seenScreenshots = new Set();
      const artifacts = [];
      for (const artifact of run.artifacts) {
        if (artifact.kind === 'screenshot') {
          const bytes = await readFile(join(runDir(id), artifact.name));
          const hash = createHash('sha256').update(bytes).digest('hex');
          if (seenScreenshots.has(hash)) continue;
          seenScreenshots.add(hash);
        }
        artifacts.push(artifact);
      }
      return json({ ...run, artifacts });
    }
    if (operation === 'artifacts' && encodedName && request.method === 'GET') {
      const name = decodeURIComponent(encodedName);
      if (!/^[a-zA-Z0-9_@-]+\.(png|webm|zip|json|md)$/.test(name)) return json({ error: 'Неверный файл' }, 400);
      const run = await readRun(id);
      if (!run.artifacts.some(a => a.name === name)) return json({ error: 'Файл отсутствует в отчёте' }, 404);
      const bytes = await readFile(join(runDir(id), name));
      const contentType = { png: 'image/png', webm: 'video/webm', zip: 'application/zip', json: 'application/json', md: 'text/markdown; charset=utf-8' }[name.split('.').pop()];
      return new Response(bytes, { headers: { 'Content-Type': contentType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `${name.endsWith('.png') || name.endsWith('.webm') ? 'inline' : 'attachment'}; filename="${name}"` } });
    }
    return json({ error: 'Метод не поддерживается' }, 405);
  } catch (e) { return json({ error: e.code === 'ENOENT' ? 'Запуск или файл не найден' : e.message }, e.status ?? (e.code === 'ENOENT' ? 404 : 500)); }
}
