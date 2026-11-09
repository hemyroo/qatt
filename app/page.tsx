'use client';

import { useEffect, useState } from 'react';
import { stringify } from 'yaml';
import { demoPlaybook } from '../lib/demo-playbook.mjs';
import { validatePlaybook } from '../lib/playbook.mjs';

type Step = { id: string; intent: string; type: 'navigate' | 'click' | 'fill'; path: string; role: string; name: string; value: string; check: 'visible' | 'text_equals' | 'input_value_equals' | 'url_path_equals'; checkRole: string; checkName: string; expected: string };
type Draft = { id: string; revision: number; name: string; goal: string; project: string; tags: string; preconditions: string; engine: 'scripted' | 'ai'; mode: 'strict' | 'adaptive'; duration: number; actions: number; steps: Step[] };
type Environment = { id: string; name: string; baseUrl: string };
type Project = { id: string; name: string; environments: Environment[] };
const key = 'qatt.playbooks.v1';
function isDraft(value: unknown): value is Draft {
  if (!value || typeof value !== 'object') return false;
  const d = value as Record<string, unknown>;
  if (!['id', 'name', 'goal', 'project', 'tags', 'preconditions'].every(k => typeof d[k] === 'string')) return false;
  if (!['scripted', 'ai'].includes(String(d.engine)) || !['strict', 'adaptive'].includes(String(d.mode))) return false;
  if (![d.revision, d.duration, d.actions].every(v => typeof v === 'number' && Number.isInteger(v) && v > 0)) return false;
  return Array.isArray(d.steps) && d.steps.length <= 100 && d.steps.every(s => s && typeof s === 'object' && ['id', 'intent', 'path', 'role', 'name', 'value', 'checkRole', 'checkName', 'expected'].every(k => typeof s[k] === 'string') && ['navigate', 'click', 'fill'].includes(s.type) && ['visible', 'text_equals', 'input_value_equals', 'url_path_equals'].includes(s.check));
}
const newStep = (): Step => ({ id: crypto.randomUUID(), intent: '', type: 'click', path: '/tasks', role: 'button', name: '', value: '', check: 'visible', checkRole: 'heading', checkName: '', expected: '' });
const initial: Draft = { id: 'create-task', revision: 1, name: 'Открытие списка задач', goal: 'Пользователь открывает страницу списка задач.', project: 'demo-tasks', tags: 'e2e, smoke', preconditions: 'Учебное приложение доступно без авторизации.', engine: 'scripted', mode: 'strict', duration: 120, actions: 20, steps: [{ id: 'open-tasks', intent: 'Открыть список задач', type: 'navigate', path: '/tasks', role: 'button', name: '', value: '', check: 'visible', checkRole: 'heading', checkName: 'Задачи', expected: '' }] };
function errors(d: Draft) {
  const result: string[] = [];
  if (!/^[a-z][a-z0-9-]*$/.test(d.id)) result.push('ID: используйте латинские буквы, цифры и дефисы, начиная с буквы.');
  if (!d.name.trim() || !d.goal.trim() || !d.project.trim()) result.push('Заполните название, цель и проект.');
  if (!Number.isInteger(d.duration) || d.duration < 1 || !Number.isInteger(d.actions) || d.actions < 1) result.push('Лимиты должны быть положительными целыми числами.');
  if (!d.steps.length) result.push('Добавьте хотя бы один шаг.');
  d.steps.forEach((s, i) => {
    if (!s.intent.trim()) result.push(`Шаг ${i + 1}: опишите действие.`);
    if (s.type === 'navigate' ? !s.path.startsWith('/') || s.path.startsWith('//') || s.path.includes('\\') : !s.name.trim()) result.push(`Шаг ${i + 1}: укажите ${s.type === 'navigate' ? 'относительный путь, например /tasks' : 'название элемента'}.`);
    if (s.check !== 'url_path_equals' && !s.checkName.trim()) result.push(`Шаг ${i + 1}: укажите проверяемый элемент.`);
    if (s.check !== 'visible' && !s.expected.trim()) result.push(`Шаг ${i + 1}: укажите ожидаемое значение.`);
  });
  return result.length ? result : validatePlaybook(playbook(d));
}
function playbook(d: Draft) {
  return { schema_version: '1.0', id: d.id, revision: d.revision, name: d.name, goal: d.goal, project_id: d.project, tags: d.tags.split(',').map(t => t.trim()).filter(Boolean), preconditions: [], notes: d.preconditions, execution: { engine: d.engine, mode: d.mode, allowed_actions: ['navigate', 'fill', 'click'], max_duration_seconds: d.duration, step_timeout_seconds: 15, max_actions: d.actions, max_model_calls: d.engine === 'ai' ? 20 : 0 }, steps: d.steps.map((s, i) => ({ id: s.id, intent: s.intent, action: s.type === 'navigate' ? { type: s.type, path: s.path } : { type: s.type, target: s.type === 'fill' ? { label: s.name } : { role: s.role, name: s.name }, ...(s.type === 'fill' ? { value: s.value } : {}) }, checks: [{ id: `check-${i + 1}`, type: s.check, ...(s.check === 'url_path_equals' ? {} : { target: s.check === 'input_value_equals' ? { label: s.checkName } : { role: s.checkRole, name: s.checkName } }), ...(s.check === 'visible' ? {} : { value: s.expected }) }] })), success: { required_checks: d.steps.map((_, i) => `check-${i + 1}`) }, cleanup: { policy: 'none', reason: 'Данные сохраняются; очистка выполняется отдельно.' } };
}

export default function Page() {
  const [draft, setDraft] = useState<Draft>(initial);
  const [saved, setSaved] = useState<Draft[]>([]);
  const [stage, setStage] = useState(0);
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [environmentId, setEnvironmentId] = useState('demo-buggy');
  const [legacy, setLegacy] = useState<Draft[]>([]);
  const [launchBusy, setLaunchBusy] = useState(false);
  const environments = projects.find(p => p.id === draft.project)?.environments ?? [];
  function loadDemo() {
    const p = demoPlaybook();
    setDraft({ ...initial, name: p.name, goal: p.goal, duration: 60, steps: p.steps.map(s => {
      const a = s.action as { type: Step['type']; path?: string; target?: { label?: string; name?: string; role?: string }; value?: string };
      const c = s.checks[0] as { type: Step['check']; target?: { label?: string; name?: string; role?: string }; value?: string };
      return { id: s.id, intent: s.intent, type: a.type, path: a.path ?? '/tasks', role: a.target?.role ?? 'button', name: a.target?.label ?? a.target?.name ?? '', value: a.value ?? '', check: c.type, checkRole: c.target?.role ?? 'heading', checkName: c.target?.label ?? c.target?.name ?? '', expected: c.value ?? '' };
    }) }); setEnvironmentId('demo-buggy'); setStage(1); setMessage('Загружен полный учебный сценарий из четырёх шагов.');
  }
  async function launchRun() {
    setLaunchBusy(true); setMessage('');
    try { const response = await fetch('/api/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ playbook: playbook(draft), environmentId }) }); const result = await response.json(); if (!response.ok) throw Error(result.error); window.location.assign(`/runs?id=${result.id}`); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Не удалось создать запуск'); } finally { setLaunchBusy(false); }
  }
  useEffect(() => {
    let active = true;
    try { const raw = localStorage.getItem(key); if (raw) { const value = JSON.parse(raw); if (Array.isArray(value) && value.every(isDraft)) setLegacy(value); else setMessage('Сохранённые данные имеют неизвестный формат.'); } } catch { setMessage('Не удалось прочитать старые черновики браузера.'); }
    Promise.all([fetch('/api/projects').then(async r => { const value = await r.json(); if (!r.ok) throw Error(value.error); return value; }), fetch('/api/playbooks').then(async r => { const value = await r.json(); if (!r.ok) throw Error(value.error); return value; })]).then(([items, books]) => {
      if (!active) return;
      setProjects(items); setSaved(books.map((b: { editorDraft: unknown }) => b.editorDraft).filter(isDraft));
      const params = new URLSearchParams(window.location.search); const projectId = params.get('project');
      if (projectId) {
        const p = items.find((p: Project) => p.id === projectId);
        if (p) { setDraft({ ...initial, project: p.id, id: `scenario-${Date.now()}`, name: '', goal: '', preconditions: '', steps: [{ ...newStep(), type: 'navigate', path: '/' }] }); setEnvironmentId(p.environments.find((e: Environment) => e.id === params.get('environment'))?.id ?? p.environments[0]?.id ?? ''); }
        else setMessage('Проект из ссылки не найден.');
      }
      setReady(true);
    }).catch(e => { if (active) { setMessage(`Не удалось загрузить рабочее пространство: ${e.message}`); setReady(true); } });
    return () => { active = false; };
  }, []);
  const change = <K extends keyof Draft>(field: K, value: Draft[K]) => { setDraft(d => ({ ...d, [field]: value })); setMessage(''); };
  const updateStep = (id: string, patch: Partial<Step>) => change('steps', draft.steps.map(s => s.id === id ? { ...s, ...patch } : s));
  const problems = errors(draft);
  const yaml = stringify(playbook(draft));
  async function save() {
    if (problems.length) { setMessage(problems.join(' ')); return; }
    try {
      const response = await fetch('/api/playbooks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ playbook: playbook(draft), editorDraft: draft }) });
      const value = await response.json(); if (!response.ok) throw Error(value.error);
      const next: Draft = { ...draft, revision: value.playbook.revision };
      setSaved(items => [...items.filter(d => d.id !== next.id || d.project !== next.project), next]); setDraft(next); setMessage(`Сохранено на сервере · редакция ${next.revision}`);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Не удалось сохранить плейбук'); }
  }
  function download() { if (problems.length) { setMessage(problems.join(' ')); return; } const url = URL.createObjectURL(new Blob([yaml], { type: 'application/yaml;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = `${draft.id}.yaml`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  return <div className="shell">
    <aside><a className="brand" href="/">qatt<span>●</span></a><div className="workspace">QA WORKSPACE</div><nav><div className="nav-active">▤ &nbsp; Плейбуки <span>{saved.length}</span></div><a className="nav-link" href="/runs">◷ &nbsp; Запуски</a><a className="nav-link" href="/runs">▥ &nbsp; Отчёты</a></nav><div className="saved-title">СОХРАНЁННЫЕ СЦЕНАРИИ</div>{saved.map(d => <button className="saved-item" key={`${d.project}/${d.id}`} onClick={() => { setDraft(d); setEnvironmentId(projects.find(p => p.id === d.project)?.environments[0]?.id ?? ''); setStage(0); setMessage('Загружена сохранённая версия.'); }}>{d.name}<small>редакция {d.revision}</small></button>)}{!saved.length && <p className="empty">Сохраните первый плейбук — он появится здесь.</p>}<div className="aside-bottom"><span className="dot"/> Внутреннее рабочее пространство</div></aside>
    <main><header><span>Рабочее пространство / Плейбуки / <strong>Редактор</strong></span><span className="badge">ПРОТОТИП · v0.1</span></header><div className="page-top"><div><p className="eyebrow">ОТ ЦЕЛИ К ПРОВЕРКЕ</p><h1>Новый плейбук<span>.</span></h1><p className="subtitle">Опишите путь пользователя. Зафиксируйте, что значит «работает».</p></div><button className="secondary" onClick={() => { setDraft({ ...initial, project: draft.project, id: `scenario-${Date.now()}`, name: '', goal: '', preconditions: '', steps: [{ ...newStep(), type: 'navigate', path: '/' }] }); setStage(0); setMessage('Создан новый черновик.'); }}>+ Новый сценарий</button></div>
    <div className="mode-card"><span className="mode-icon">◐</span><div><strong>Полуавтоматический режим</strong><small>qatt сам управляет браузером и сохраняет доказательства. Ручные checkpoints — например, OTP — отмечаются отдельно и не маскируются под полностью автоматические проверки.</small></div></div><div className="notice"><span>i</span><div><strong>Плейбук → браузер → доказательства</strong><p>Проекты, окружения и плейбуки сохраняются на сервере. ChatGPT согласован, подключение ещё не реализовано.</p></div></div>
    <div className="editor-launch"><a className="secondary" href="/projects">Проекты и окружения</a><a className="secondary" href="/runs">Запуски и отчёты →</a><button className="secondary" onClick={loadDemo}>Загрузить учебный сценарий</button><label>Окружение<select aria-label="Окружение" value={environmentId} onChange={e => setEnvironmentId(e.target.value)}>{!environments.length && <option value="">Нет окружений</option>}{environments.map(e => <option key={e.id} value={e.id}>{e.name} · {e.baseUrl}</option>)}</select></label><button className="primary" disabled={!!problems.length || launchBusy || !ready || !environments.some(e => e.id === environmentId)} onClick={launchRun}>{launchBusy ? 'Создаём запуск…' : '▶ Запустить плейбук'}</button></div>
    {!!legacy.length && <div className="legacy-drafts"><strong>Черновики прежней версии в этом браузере</strong>{legacy.map((d, i) => <button className="secondary" key={i} onClick={() => { setDraft(d); setEnvironmentId(projects.find(p => p.id === d.project)?.environments[0]?.id ?? ''); setMessage('Загружен старый черновик. Нажмите «Сохранить плейбук», чтобы перенести его на сервер.'); }}>{d.name}</button>)}</div>}
    <div className="editor-layout"><section className="editor"><div className="tabs">{['Цель и контекст', 'Шаги проверки', 'Режим и экспорт'].map((label, i) => <button key={label} className={stage === i ? 'selected' : ''} onClick={() => setStage(i)}><b>0{i + 1}</b> {label}</button>)}</div>
    <div className="form-body">{stage === 0 && <><p className="eyebrow">01 / ОСНОВА СЦЕНАРИЯ</p><h2>Что проверяем?</h2><p className="help">Одна пользовательская цель — один плейбук.</p><label>Название сценария<input value={draft.name} onChange={e => change('name', e.target.value)} placeholder="Например, оформление заказа"/></label><div className="row"><label>ID сценария<input value={draft.id} onChange={e => change('id', e.target.value)}/></label><label>Проект<select aria-label="Проект плейбука" value={draft.project} onChange={e => { change('project', e.target.value); setEnvironmentId(projects.find(p => p.id === e.target.value)?.environments[0]?.id ?? ''); }}>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div><label>Цель пользователя<textarea value={draft.goal} onChange={e => change('goal', e.target.value)} placeholder="Какой результат должен получить пользователь?"/></label><label>Контекст и ручная подготовка<textarea value={draft.preconditions} onChange={e => change('preconditions', e.target.value)}/><small>Справочная заметка. Автоматическую проверку начальных условий добавим отдельно.</small></label><label>Теги<input value={draft.tags} onChange={e => change('tags', e.target.value)} placeholder="e2e, smoke, regression"/></label></>}
    {stage === 1 && <><p className="eyebrow">02 / ПУТЬ ПОЛЬЗОВАТЕЛЯ</p><h2>Действие → доказательство</h2><p className="help">У каждого шага есть наблюдаемый ожидаемый результат.</p>{draft.steps.map((s, i) => <article className="step" key={s.id}><div className="step-top"><strong>Шаг {String(i + 1).padStart(2, '0')}</strong><button className="text-button" onClick={() => change('steps', draft.steps.filter(x => x.id !== s.id))}>Удалить</button></div><label>Что нужно сделать?<input value={s.intent} onChange={e => updateStep(s.id, { intent: e.target.value })}/></label><label>Действие<select value={s.type} onChange={e => updateStep(s.id, { type: e.target.value as Step['type'] })}><option value="navigate">Открыть страницу</option><option value="click">Нажать элемент</option><option value="fill">Заполнить поле</option></select></label>{s.type === 'navigate' ? <label>Путь страницы<input value={s.path} onChange={e => updateStep(s.id, { path: e.target.value })}/></label> : <><label>{s.type === 'fill' ? 'Подпись поля' : 'Название элемента'}<input value={s.name} onChange={e => updateStep(s.id, { name: e.target.value })}/></label>{s.type === 'click' && <label>Роль элемента<select value={s.role} onChange={e => updateStep(s.id, { role: e.target.value })}><option value="button">Кнопка</option><option value="link">Ссылка</option></select></label>}{s.type === 'fill' && <label>Значение<input value={s.value} onChange={e => updateStep(s.id, { value: e.target.value })}/></label>}</>}<div className="check-heading">✓ ОЖИДАЕМЫЙ РЕЗУЛЬТАТ</div><label>Как проверяем?<select value={s.check} onChange={e => updateStep(s.id, { check: e.target.value as Step['check'] })}><option value="visible">Элемент виден</option><option value="text_equals">Текст совпадает</option><option value="input_value_equals">Значение поля совпадает</option><option value="url_path_equals">Путь страницы совпадает</option></select></label>{s.check !== 'url_path_equals' && <><label>{s.check === 'input_value_equals' ? 'Подпись поля' : 'Доступное имя проверяемого элемента'}<input value={s.checkName} onChange={e => updateStep(s.id, { checkName: e.target.value })}/></label>{s.check !== 'input_value_equals' && <label>Роль проверяемого элемента<select value={s.checkRole} onChange={e => updateStep(s.id, { checkRole: e.target.value })}>{[['heading','Заголовок'],['listitem','Элемент списка'],['button','Кнопка'],['status','Статус'],['link','Ссылка']].map(([v,l]) => <option value={v} key={v}>{l}</option>)}</select></label>}</>}{s.check !== 'visible' && <label>Ожидаемое значение<input value={s.expected} onChange={e => updateStep(s.id, { expected: e.target.value })}/></label>}</article>)}<button className="add-step" onClick={() => change('steps', [...draft.steps, newStep()])}>+ Добавить шаг</button></>}
    {stage === 2 && <><p className="eyebrow">03 / ПРАВИЛА ВЫПОЛНЕНИЯ</p><h2>Контроль остаётся у вас</h2><p className="help">Настройки сохраняются в плейбуке. Сценарий выполняется в выбранном окружении.</p><label>Движок<select value={draft.engine} onChange={e => { change('engine', e.target.value as Draft['engine']); if (e.target.value === 'scripted') change('mode', 'strict'); }}><option value="scripted">Сценарный</option><option value="ai">AI-агент · требуется API</option></select></label><label>Поведение<select value={draft.mode} onChange={e => change('mode', e.target.value as Draft['mode'])}><option value="strict">Строго по шагам</option><option value="adaptive" disabled={draft.engine === 'scripted'}>Адаптивный маршрут внутри шага</option></select></label><div className="row"><label>Лимит времени, сек.<input type="number" min="1" value={draft.duration} onChange={e => change('duration', Number(e.target.value))}/></label><label>Лимит действий<input type="number" min="1" value={draft.actions} onChange={e => change('actions', Number(e.target.value))}/></label></div><div className="summary"><strong>Критерий успеха</strong><p>Все {draft.steps.length} шагов и их проверки должны завершиться успешно. Очистка данных сценарием не запрошена.</p></div><h3>YAML плейбука</h3><pre>{yaml}</pre><button className="secondary" disabled={!!problems.length} onClick={download}>↓ Скачать YAML</button></>}
    </div><footer><button className="secondary" disabled={stage === 0} onClick={() => setStage(stage - 1)}>← Назад</button>{stage < 2 ? <button className="primary" onClick={() => setStage(stage + 1)}>Продолжить →</button> : <button className="primary" disabled={!ready || !!problems.length} onClick={save}>Сохранить плейбук</button>}</footer></section>
    <section className="context-panel"><span className="context-icon">▤</span><p className="eyebrow">ВАШ СЦЕНАРИЙ</p><h2>{draft.name || 'Без названия'}</h2><p>{draft.goal || 'Добавьте цель пользовательского пути.'}</p><dl><div><dt>Проект</dt><dd>{draft.project || '—'}</dd></div><div><dt>Шагов</dt><dd>{draft.steps.length.toString().padStart(2,'0')}</dd></div><div><dt>Движок</dt><dd>{draft.engine === 'ai' ? 'AI-агент' : 'Сценарный'}</dd></div><div><dt>Редакция</dt><dd>{draft.revision}</dd></div></dl><div className="tip"><strong>Хорошая проверка конкретна</strong><p>«Задача сохранилась после обновления» полезнее, чем «страница работает».</p></div>{problems.length > 0 && <div className="validation"><strong>Перед сохранением</strong><ul>{problems.map(p => <li key={p}>{p}</li>)}</ul></div>}</section></div><div role="status" aria-live="polite" className={message ? 'message' : ''}>{message}</div><div className="page-bottom">qatt / QA, которому есть что показать.<span>SQLite · сценарное выполнение</span></div></main></div>;
}
