import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { dataRoot } from './store.mjs';
import { validatePlaybook } from './playbook.mjs';

let connection;
let initialized = false;
export function closeWorkspace() { connection?.close(); connection = undefined; initialized = false; }
export class WorkspaceError extends Error {
  constructor(message, status = 422) { super(message); this.status = status; }
}
const slug = value => typeof value === 'string' && /^[a-z][a-z0-9-]{0,79}$/.test(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
function db() {
  if (connection) return connection;
  mkdirSync(dataRoot, { recursive: true });
  connection = new DatabaseSync(join(dataRoot, 'workspace.sqlite'));
  connection.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS environments(id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL, base_url TEXT NOT NULL, base_path TEXT NOT NULL, allowed_origins TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS playbook_revisions(project_id TEXT NOT NULL REFERENCES projects(id), id TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL, editor_draft TEXT, created_at TEXT NOT NULL, PRIMARY KEY(project_id,id,revision));
    PRAGMA user_version=1;`);
  return connection;
}
function transaction(fn) {
  const database = db(); database.exec('BEGIN IMMEDIATE');
  try { const value = fn(database); database.exec('COMMIT'); return value; }
  catch (error) { database.exec('ROLLBACK'); throw error; }
}
export function ensureWorkspace(appUrl) {
  if (initialized) return;
  const baseUrl = origin(appUrl);
  transaction(database => {
    const insertProject = database.prepare('INSERT OR IGNORE INTO projects VALUES(?,?,?,?)');
    const now = new Date().toISOString();
    insertProject.run('demo-tasks', 'Учебный проект', 'Проверки самого qatt: сохранение задачи после обновления.', now);
    insertProject.run('roosters', 'Roosters', 'Внутренний пилот: выбор получения, каталог и корзина. Codex готовит плейбуки, Playwright выполняет проверки. Оплата вне первого сценария.', now);
    const insertEnvironment = database.prepare('INSERT OR IGNORE INTO environments VALUES(?,?,?,?,?,?,?)');
    insertEnvironment.run('demo-fixed', 'demo-tasks', 'Исправленная версия', baseUrl, '/demo/fixed', JSON.stringify([baseUrl]), now);
    insertEnvironment.run('demo-buggy', 'demo-tasks', 'Ошибка сохранения', baseUrl, '/demo/buggy', JSON.stringify([baseUrl]), now);
    insertEnvironment.run('roosters-stage', 'roosters', 'Stage', 'https://stage.roosters-dev.ru', '', JSON.stringify(['https://stage.roosters-dev.ru']), now);
  });
  initialized = true;
}
function origin(value) {
  let url;
  try { url = new URL(value); } catch { throw new WorkspaceError('Нужен полный адрес http:// или https://'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new WorkspaceError('Адрес должен содержать только origin: протокол, сервер и при необходимости порт');
  return url.origin;
}
function environment(row) {
  return { id: row.id, projectId: row.project_id, name: row.name, baseUrl: row.base_url, basePath: row.base_path, allowedOrigins: JSON.parse(row.allowed_origins), updatedAt: row.updated_at };
}
export function listProjects() {
  return db().prepare('SELECT * FROM projects ORDER BY created_at, id').all().map(p => ({ id: p.id, name: p.name, description: p.description, environments: db().prepare('SELECT * FROM environments WHERE project_id=? ORDER BY name').all(p.id).map(environment) }));
}
export function saveProject(value) {
  if (!value || !slug(value.id) || !text(value.name) || value.name.length > 160 || (value.description !== undefined && typeof value.description !== 'string')) throw new WorkspaceError('Укажите ID проекта латиницей и название до 160 символов');
  db().prepare('INSERT INTO projects VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description').run(value.id, value.name.trim(), value.description ?? '', new Date().toISOString());
  return listProjects().find(p => p.id === value.id);
}
export function saveEnvironment(value) {
  if (!value || !slug(value.id) || !slug(value.projectId) || !text(value.name)) throw new WorkspaceError('Заполните ID окружения, проект и название');
  if (!db().prepare('SELECT id FROM projects WHERE id=?').get(value.projectId)) throw new WorkspaceError('Проект не найден', 404);
  const baseUrl = origin(value.baseUrl);
  const basePath = value.basePath ?? '';
  if (typeof basePath !== 'string' || (basePath !== '' && (!/^\/[a-zA-Z0-9_/-]+$/.test(basePath) || basePath.endsWith('/') || basePath.includes('//')))) throw new WorkspaceError('Префикс пути должен быть пустым или иметь вид /test без завершающего слеша');
  if (!Array.isArray(value.allowedOrigins) || value.allowedOrigins.length < 1 || value.allowedOrigins.length > 30) throw new WorkspaceError('Укажите от 1 до 30 разрешённых origin');
  const allowedOrigins = [...new Set(value.allowedOrigins.map(origin))];
  if (!allowedOrigins.includes(baseUrl)) throw new WorkspaceError('Основной адрес должен входить в разрешённые origin');
  const existing = db().prepare('SELECT project_id FROM environments WHERE id=?').get(value.id);
  if (existing && existing.project_id !== value.projectId) throw new WorkspaceError('ID окружения уже принадлежит другому проекту', 409);
  db().prepare('INSERT INTO environments VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,base_url=excluded.base_url,base_path=excluded.base_path,allowed_origins=excluded.allowed_origins,updated_at=excluded.updated_at').run(value.id, value.projectId, value.name.trim(), baseUrl, basePath, JSON.stringify(allowedOrigins), new Date().toISOString());
  return getEnvironment(value.id, value.projectId);
}
export function getEnvironment(id, projectId) {
  const row = db().prepare('SELECT * FROM environments WHERE id=? AND project_id=?').get(id, projectId);
  if (!row) throw new WorkspaceError('Окружение не найдено в выбранном проекте', 404);
  return environment(row);
}
export function savePlaybook(playbook, editorDraft) {
  const issues = validatePlaybook(playbook);
  if (issues.length) throw new WorkspaceError(issues.join('; '));
  if (!db().prepare('SELECT id FROM projects WHERE id=?').get(playbook.project_id)) throw new WorkspaceError('Проект не найден', 404);
  return transaction(database => {
    const latest = database.prepare('SELECT MAX(revision) as revision FROM playbook_revisions WHERE project_id=? AND id=?').get(playbook.project_id, playbook.id);
    // revision is assigned by the server; snapshots in older runs stay immutable.
    const revision = (latest.revision ?? 0) + 1;
    const body = { ...playbook, revision };
    const draft = editorDraft && typeof editorDraft === 'object' ? { ...editorDraft, revision } : null;
    database.prepare('INSERT INTO playbook_revisions VALUES(?,?,?,?,?,?)').run(body.project_id, body.id, revision, JSON.stringify(body), draft ? JSON.stringify(draft) : null, new Date().toISOString());
    return { playbook: body, editorDraft: draft };
  });
}
export function listPlaybooks() {
  return db().prepare(`SELECT r.* FROM playbook_revisions r JOIN (SELECT project_id,id,MAX(revision) as revision FROM playbook_revisions GROUP BY project_id,id) latest USING(project_id,id,revision) ORDER BY r.created_at DESC`).all().map(row => ({ playbook: JSON.parse(row.body), editorDraft: row.editor_draft ? JSON.parse(row.editor_draft) : null }));
}
export function playbookHistory(projectId, id) {
  return db().prepare('SELECT body,created_at FROM playbook_revisions WHERE project_id=? AND id=? ORDER BY revision DESC').all(projectId, id).map(row => ({ playbook: JSON.parse(row.body), createdAt: row.created_at }));
}
