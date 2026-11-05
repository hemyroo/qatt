import { spawn } from 'node:child_process';
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true; process.exitCode = code;
  for (const child of children) if (child.exitCode === null) child.kill();
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
for (const script of ['scripts/preview.mjs', 'scripts/worker.mjs']) {
  const child = spawn(process.execPath, [script], { stdio: 'inherit', windowsHide: true });
  children.push(child);
  child.on('error', error => { console.error(error.message); stop(1); });
  child.on('exit', code => { if (!stopping) stop(code ?? 1); });
}
