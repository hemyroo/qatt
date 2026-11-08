import { startRecorder } from '../lib/recorder.mjs';
let recorder;
try {
  console.log('Открываю Roosters. Пройдите путь до окна ввода телефона.');
  console.log('На форме входа переключитесь на вкладку «qatt — запись» и нажмите «Завершить запись».');
  recorder = await startRecorder();
  console.log('Папка записи:', recorder.outputDir);
  console.log('Не вводите телефон и не запрашивайте код — остановитесь на форме входа.');
  const onSignal = () => { void recorder.stop('terminal-stop'); };
  process.once('SIGINT', onSignal); process.once('SIGTERM', onSignal);
  const result = await recorder.stopped;
  process.removeListener('SIGINT', onSignal); process.removeListener('SIGTERM', onSignal);
  if (result.error) throw result.error;
  await new Promise(resolve => setTimeout(resolve, 600));
  await recorder.browser.close();
  console.log('\nЗапись сохранена:', result.outputDir);
  console.log('Теперь напишите в чате: «готово». Файлы уже находятся в папке проекта.');
  if (result.report.status !== 'completed') { console.log('Запись завершилась с ограничением:', result.report.stopReason); process.exitCode = 1; }
} catch (error) {
  console.error('Не удалось завершить запись:', error.message);
  if (/Executable doesn't exist|browserType.launch/.test(String(error.cause?.message ?? error.message))) console.error('Браузер не найден. Выполните npm.cmd run browsers и повторите команду записи.');
  if (/NETWORK_ACCESS_DENIED|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED/.test(String(error.cause?.message ?? error.message))) console.error('Запустите команду в обычном PowerShell на ноутбуке, где stage открывается вручную.');
  await recorder?.browser.close().catch(() => {}); process.exitCode = 1;
}
