# Наборы проверок Roosters

Теперь сценарии можно запускать наборами, а не по одному:

```powershell
npm.cmd --prefix C:\Users\mdnss\qa-sandbox\qatt run run:roosters:smoke
npm.cmd --prefix C:\Users\mdnss\qa-sandbox\qatt run run:roosters:negative
npm.cmd --prefix C:\Users\mdnss\qa-sandbox\qatt run run:roosters:regression
```

- `smoke` — основной гостевой путь;
- `negative` — пустой телефон и заблокированная отправка кода;
- `regression` — основной путь, увеличение/уменьшение количества, удаление последнего товара и негативная проверка пустого телефона.

Набор выводит отдельный ID каждого прогона и общий результат. Если хотя бы один сценарий не прошёл или получил `inconclusive`, команда завершается с ошибкой для будущего pipeline.

Сценарий `remove-last-item` проверяет, что нажатие `−` при количестве 1 очищает корзину. Полный regression-набор 10 ноября прошёл 5 из 5 сценариев: 123 проверки, без предупреждений. См. [описание сценария](ROOSTERS_REMOVE_LAST_ITEM.md).
