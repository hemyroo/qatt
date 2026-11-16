import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

for (const persistent of [true, false]) {
  test(`file CLI returns ${persistent ? 'success' : 'failure'} for a local ${persistent ? 'persistent' : 'broken'} application`, async t => {
    await mkdir(join(root, '.qatt'), { recursive: true });
    const dir = await mkdtemp(join(root, '.qatt', 'playbook-cli-'));
    assert.ok(dir.startsWith(join(root, '.qatt', 'playbook-cli-')));
    const server = createServer((request, response) => {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end(`<!doctype html><html lang="ru"><body><h1>Задачи</h1><label>Название задачи<input id="title"></label><button id="create">Создать задачу</button><ul id="tasks"></ul><script>
        const values = ${persistent ? "JSON.parse(localStorage.getItem('tasks') || '[]')" : '[]'};
        const taskList = document.getElementById('tasks');
        const titleField = document.getElementById('title');
        function draw() { taskList.replaceChildren(...values.map(value => { const item = document.createElement('li'); item.textContent = value; item.setAttribute('aria-label', value); return item; })); }
        document.getElementById('create').onclick = () => { values.push(titleField.value); ${persistent ? "localStorage.setItem('tasks', JSON.stringify(values));" : ''} draw(); }; draw();
      </script></body></html>`);
    });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    t.after(async () => { await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }); });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const child = spawn(process.execPath, [join(root, 'scripts/run-playbook.mjs'), join(root, 'examples/playbooks/create-task.yaml'), '--environment', 'demo-fixed', '--execute'], {
      cwd: root, windowsHide: true,
      env: { ...process.env, QATT_DATA_DIR: dir, QATT_APP_URL: origin, QATT_HEADED: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { output += data; });
    const timer = setTimeout(() => child.kill(), 45000);
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); }).finally(() => clearTimeout(timer));
    assert.equal(code, persistent ? 0 : 1, output);
    const ids = (await readdir(dir)).filter(name => /^[a-f0-9-]{36}$/.test(name));
    assert.equal(ids.length, 1, output);
    const run = JSON.parse(await readFile(join(dir, ids[0], 'result.json'), 'utf8'));
    assert.equal(run.status, persistent ? 'passed' : 'failed', output);
    assert.ok(run.artifacts.some(artifact => artifact.kind === 'trace'));
    assert.ok(run.steps.some(step => step.id === 'reopen-tasks'));
  });
}
