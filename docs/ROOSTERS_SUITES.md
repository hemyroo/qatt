# Наборы проверок Roosters

Теперь сценарии можно запускать наборами, а не по одному:

```powershell
npm.cmd --prefix C:\Users\mdnss\qa-sandbox\qatt run run:roosters:smoke
npm.cmd --prefix C:\Users\mdnss\qa-sandbox\qatt run run:roosters:negative
npm.cmd --prefix C:\Users\mdnss\qa-sandbox\qatt run run:roosters:regression
```

- `smoke` — основной гостевой путь;
- `negative` — пустой телефон и заблокированная отправка кода;
- `regression` — основной путь, изменение количества, уменьшение количества и негативная проверка.

Набор выводит отдельный ID каждого прогона и общий результат. Если хотя бы один сценарий не прошёл или получил `inconclusive`, команда завершается с ошибкой для будущего pipeline.
