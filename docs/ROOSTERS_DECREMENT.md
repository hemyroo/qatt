# Уменьшение количества в корзине Roosters

Сценарий `roosters-cart-decrement` сначала увеличивает количество товара до двух, затем нажимает `−` и проверяет возврат к одному товару и сумме `225 ₽`.

Запуск:

```powershell
npm.cmd --prefix C:\Users\mdnss\qa-sandbox\qatt run run:roosters:decrement
```

Сценарий требует доступной точки самовывоза и запускается при работающем stage.
