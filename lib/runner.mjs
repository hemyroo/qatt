import { writeFile, mkdir } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { join, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { exists, runDir, writeRun } from './store.mjs';
import { normalizeText, resolvePlaybook, targetUrl, validatePlaybook } from './playbook.mjs';
import { locate } from './locators.mjs';

class Stop extends Error { constructor(status, message) { super(message); this.status = status; } }
const locator = locate;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Real Chromium execution; provider configuration errors never fall back to scripted. */
export async function executeRun(run, { launch } = {}) {
  const dir = runDir(run.id);
  await mkdir(dir, { recursive: true });
  run.status = 'running'; run.startedAt = new Date().toISOString();
  run.steps = []; run.artifacts = []; run.warnings = []; run.actionCount = 0;
  await writeRun(run);
  let browser, context, page, timer, interrupted;
  let activeStep;
  const logs = [];
  const screenshotHashes = new Set();
  const persist = () => writeRun(run);
  const addArtifact = (name, kind) => { if (!run.artifacts.some(a => a.name === name)) run.artifacts.push({ name, kind, url: `/api/runs/${run.id}/artifacts/${encodeURIComponent(name)}` }); };
  async function stopIfNeeded() {
    if (await exists(join(dir, 'cancel'))) throw new Stop('cancelled', 'Запуск отменён пользователем');
    if (interrupted) throw interrupted;
  }
  async function shot(name) {
    if (!page || page.isClosed()) return;
    try {
      const image = await page.screenshot({ timeout: 5000 });
      const hash = createHash('sha256').update(image).digest('hex');
      if (screenshotHashes.has(hash)) return;
      screenshotHashes.add(hash);
      await writeFile(join(dir, name), image); addArtifact(name, 'screenshot');
    }
    catch (e) { run.warnings.push(`Скриншот ${name}: ${e.message}`); }
  }
  try {
    const errors = validatePlaybook(run.playbook);
    if (errors.length) throw new Stop('error', errors.join('; '));
    if (run.playbook.execution.engine !== 'scripted') throw new Stop('error', 'qatt исполняет сценарии Playwright; Codex используется для подготовки плейбуков. Выберите engine=scripted.');
    const p = resolvePlaybook(run.playbook, { runId: run.id, baseUrl: run.environment.baseUrl, inputs: run.inputs ?? {} });
    const resolvedErrors = validatePlaybook(p);
    if (resolvedErrors.length) throw new Stop('error', resolvedErrors.join('; '));
    run.resolvedPlaybook = p;
    const deadline = Date.now() + p.execution.max_duration_seconds * 1000;
    await stopIfNeeded();
    const { chromium } = launch ? {} : await import('playwright');
    const headed = process.env.QATT_HEADED === '1';
    browser = await (launch || (() => chromium.launch({ headless: !headed, args: headed ? ['--start-maximized'] : [] })))();
    context = await browser.newContext({ viewport: headed ? null : { width: 1280, height: 800 }, recordVideo: { dir }, serviceWorkers: 'block', acceptDownloads: false });
    // Requests are constrained to the persisted environment allowlist. The
    // primary origin also respects its optional path prefix.
    let policyViolation;
    const blockedOrigins = new Set();
    const origin = new URL(run.environment.baseUrl).origin;
    const allowedOrigins = new Set(run.environment.allowedOrigins ?? [origin]);
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (!allowedOrigins.has(url.origin)) {
        blockedOrigins.add(url.origin);
        if (route.request().isNavigationRequest()) policyViolation = 'Навигация за пределы разрешённого origin';
        logs.push({ type: 'blocked-request', url: url.href });
        return route.abort('blockedbyclient');
      }
      if (route.request().isNavigationRequest() && url.origin === origin && !url.pathname.startsWith(`${run.environment.basePath}/`)) {
        policyViolation = 'Навигация за пределы выбранного окружения'; return route.abort('blockedbyclient');
      }
      return route.continue();
    });
    await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
    page = await context.newPage();
    page.on('console', msg => logs.push({ type: `console-${msg.type()}`, text: msg.text() }));
    page.on('pageerror', e => logs.push({ type: 'pageerror', text: e.message }));
    page.on('requestfailed', request => logs.push({ type: 'requestfailed', url: request.url(), text: request.failure()?.errorText }));
    page.on('response', response => { if (response.status() >= 400) logs.push({ type: 'http-error', status: response.status(), url: response.url() }); });
    context.on('page', popup => { if (popup !== page) { policyViolation = 'Непредусмотренное открытие новой вкладки'; void popup.close().catch(() => {}); } });
    // Close the browser context to interrupt Playwright operations promptly.
    let checking = false;
    timer = setInterval(async () => {
      if (checking || interrupted) return;
      checking = true;
      try {
        if (await exists(join(dir, 'cancel'))) interrupted = new Stop('cancelled', 'Запуск отменён пользователем');
        else if (Date.now() >= deadline) interrupted = new Stop('inconclusive', 'Исчерпан общий лимит времени');
        if (interrupted) await context.close().catch(() => {});
      } finally { checking = false; }
    }, 150);
    async function check(c, end, status) {
      let actual = 'Элемент не найден';
      do {
        await stopIfNeeded();
        if (policyViolation) throw new Stop('inconclusive', policyViolation);
        try {
          if (c.type === 'url_path_equals') {
            actual = new URL(page.url()).pathname;
            const expected = new URL(targetUrl(run.environment.baseUrl, run.environment.basePath, c.value)).pathname;
            if (actual === expected) return { id: c.id, status: 'passed', expected: c.value, actual };
          } else {
            const element = locator(page, c.target);
            const count = await element.count();
            actual = `Найдено элементов: ${count}`;
            if (c.type === 'hidden' && (count === 0 || count === 1 && !await element.isVisible())) return { id: c.id, status: 'passed', expected: 'Элемент скрыт или отсутствует', actual };
            if (count === 1) {
              if (c.type === 'visible' && await element.isVisible()) return { id: c.id, status: 'passed', expected: c.target, actual: 'Элемент виден' };
              if (c.type === 'disabled' && await element.isDisabled()) return { id: c.id, status: 'passed', expected: c.target, actual: 'disabled' };
              if (c.type === 'enabled' && !await element.isDisabled()) return { id: c.id, status: 'passed', expected: c.target, actual: 'enabled' };
              if (!['visible', 'hidden', 'disabled', 'enabled'].includes(c.type)) {
                const remaining = Math.max(1, Math.min(500, end - Date.now()));
                actual = c.type === 'input_value_equals' ? await element.inputValue({ timeout: remaining }) : normalizeText(await element.innerText({ timeout: remaining }));
                const expected = c.type === 'input_value_equals' ? c.value : normalizeText(c.value);
                if (c.type === 'text_contains' ? actual.includes(expected) : actual === expected) return { id: c.id, status: 'passed', expected: c.value, actual: c.type === 'text_contains' ? `Найден текст: ${expected}` : actual };
              }
            }
          }
        } catch (e) { if (interrupted) throw interrupted; actual = e.message; }
        await sleep(Math.min(100, Math.max(0, end - Date.now())));
      } while (Date.now() < end);
      if (status === 'failed' && blockedOrigins.size) {
        status = 'inconclusive';
        actual += `; окружение блокирует запросы к ${[...blockedOrigins].join(', ')}. Проверьте список разрешённых origin`;
      }
      const result = { id: c.id, status, expected: c.value ?? c.target, actual };
      activeStep.checks.push(result);
      throw new Stop(status, `Проверка ${c.id}: ожидалось ${JSON.stringify(result.expected)}; фактически: ${actual}`);
    }
    async function navigate(path, timeout) {
      run.actionCount++;
      if (run.actionCount > p.execution.max_actions) throw new Stop('inconclusive', 'Исчерпан лимит действий');
      await page.goto(targetUrl(run.environment.baseUrl, run.environment.basePath, path), { waitUntil: 'domcontentloaded', timeout });
    }
    async function manualPause(message, timeout) {
      const input = createInterface({ input: process.stdin, output: process.stdout });
      const timer = setTimeout(() => input.close(), timeout);
      try {
        await input.question(`\nРучная пауза: ${message}\nПосле завершения действия в браузере нажмите Enter для продолжения.\n`);
      } finally { clearTimeout(timer); input.close(); }
    }
    if (p.preconditions.length) {
      activeStep = { id: 'preconditions', intent: 'Проверить начальные условия', status: 'running', checks: [] }; run.steps.push(activeStep);
      const end = Math.min(deadline, Date.now() + p.execution.step_timeout_seconds * 1000);
      await navigate(p.preconditions_entry_path, Math.max(1, end - Date.now()));
      for (const c of p.preconditions) activeStep.checks.push(await check(c, end, 'blocked'));
      activeStep.status = 'passed'; await persist();
    }
    for (let i = 0; i < p.steps.length; i++) {
      await stopIfNeeded();
      const step = p.steps[i];
      activeStep = { id: step.id, intent: step.intent, status: 'running', startedAt: new Date().toISOString(), checks: [] };
      run.steps.push(activeStep); await persist();
      const end = Math.min(deadline, Date.now() + p.execution.step_timeout_seconds * 1000);
      const timeout = () => Math.max(1, end - Date.now());
      if (step.optional) {
        const element = locator(page, step.action.target);
        const optionalEnd = Math.min(end, Date.now() + 2000);
        let found = false;
        do {
          await stopIfNeeded();
          const count = await element.count();
          if (count > 1) throw new Stop('inconclusive', 'Неоднозначный элемент optional-шага');
          if (count === 1 && await element.isVisible()) { found = true; break; }
          await sleep(100);
        } while (Date.now() < optionalEnd);
        if (!found) { activeStep.status = 'skipped'; activeStep.message = 'Необязательное окно или элемент не появились'; activeStep.finishedAt = new Date().toISOString(); await persist(); continue; }
      }
      try {
        if (step.action.type === 'navigate') await navigate(step.action.path, timeout());
        else if (step.action.type === 'manual_pause') await manualPause(step.action.value, Math.max(timeout(), deadline - Date.now()));
        else {
          if (++run.actionCount > p.execution.max_actions) throw new Stop('inconclusive', 'Исчерпан лимит действий');
          const element = locator(page, step.action.target);
          if (step.action.type === 'fill') await element.fill(step.action.value, { timeout: timeout() });
          else await element.click({ timeout: timeout() });
        }
      } catch (e) { if (interrupted) throw interrupted; if (e instanceof Stop) throw e; throw new Stop('inconclusive', `Не удалось выполнить действие: ${e.message}`); }
      if (policyViolation) throw new Stop('inconclusive', policyViolation);
      for (const c of step.checks) activeStep.checks.push(await check(c, end, 'failed'));
      activeStep.status = 'passed'; activeStep.finishedAt = new Date().toISOString();
      await shot(`step-${i + 1}.png`); await persist();
    }
    await stopIfNeeded();
    run.status = 'passed'; run.message = 'Все шаги и обязательные проверки выполнены';
  } catch (e) {
    run.status = interrupted?.status ?? e.status ?? 'error';
    run.message = interrupted?.message ?? e.message;
    if (activeStep?.status === 'running') { activeStep.status = run.status; activeStep.message = run.message; activeStep.finishedAt = new Date().toISOString(); }
    await shot('failure.png');
  } finally {
    clearInterval(timer);
    if (context) {
      try { await context.tracing.stop({ path: join(dir, 'trace.zip') }); addArtifact('trace.zip', 'trace'); } catch (e) { run.warnings.push(`Трассировка: ${e.message}`); }
      try { await context.close(); } catch (e) { run.warnings.push(`Закрытие контекста: ${e.message}`); }
      try { const video = page?.video(); if (video) { const path = await video.path(); if (await exists(path)) addArtifact(basename(path), 'video'); } } catch (e) { run.warnings.push(`Видео: ${e.message}`); }
    }
    if (browser) await browser.close().catch(() => {});
    await writeFile(join(dir, 'logs.json'), JSON.stringify(logs, null, 2)); addArtifact('logs.json', 'logs');
    run.finishedAt = new Date().toISOString();
    if (run.status === 'failed') {
      const report = bugReport(run);
      await writeFile(join(dir, 'bug-report.md'), report, 'utf8'); addArtifact('bug-report.md', 'bug-report');
    }
    run.cleanup = { status: 'not_requested', reason: run.playbook.cleanup?.reason ?? 'Очистка не запрошена' };
    await persist();
  }
  return run;
}

export function bugReport(run) {
  return `# Черновик: ${run.name}\n\nТребует подтверждения тестировщиком.\n\n- Запуск: ${run.id}\n- Окружение: ${run.environment.name}\n- Адрес: ${run.environment.baseUrl}${run.environment.basePath}\n- Движок: ${run.engine}\n- Плейбук: ${run.playbook.id}, редакция ${run.playbook.revision}\n\n## Шаги воспроизведения\n\n${run.steps.map((s, i) => `${i + 1}. ${s.intent} — ${s.status}`).join('\n')}\n\n## Ожидаемый и фактический результат\n\n${run.message}\n\n## Доказательства\n\n${run.artifacts.map(a => `- [${a.name}](${a.url})`).join('\n')}\n`;
}
