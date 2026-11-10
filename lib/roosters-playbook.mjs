// Reviewed against the completed recording of 2026-11-06, not auto-generated
// from every click. Scrolls and duplicate navigation events are omitted.
export const roostersOrigins = [
  'https://stage.roosters-dev.ru', 'https://stage.api.roosters-dev.ru',
  'https://cdn.envybox.io', 'https://whitesaas.com',
  'https://content.saas-support.com', 'https://chat-visitor.ru.envybox.io',
];
export function roostersPlaybook() {
  const delivery = { css: 'dialog[open]', has_text: 'Выберите тип доставки' };
  const add = { role: 'button', name: 'В корзину за 225 ₽' };
  return {
    schema_version: '1.0', id: 'roosters-guest-checkout', revision: 1, name: 'Roosters: корзина гостя и запрос входа', project_id: 'roosters',
    goal: 'Добавить тестовую пиццу с самовывозом, проверить корзину на 225 ₽ и запрос входа после «Оформить».',
    notes: 'Основание: ручная запись 06.11.2026. Локаторы выведены из записанных элементов; реальный автоматический прогон stage ещё не подтверждён. Среди одноимённых товаров явно выбирается первый в разделе #picca; это позиционная зависимость пилота, а не стабильный SKU. Цены фиксированы по записи. Код не запрашивается, заказ не создаётся.',
    tags: ['e2e', 'smoke', 'guest'], preconditions: [],
    execution: { engine: 'scripted', mode: 'strict', allowed_actions: ['navigate', 'click'], max_duration_seconds: 180, step_timeout_seconds: 20, max_actions: 20, max_model_calls: 0 },
    steps: [
      { id: 'open-catalog', intent: 'Открыть stage и дождаться каталога пиццы', action: { type: 'navigate', path: '/' }, checks: [{ id: 'catalog-ready', type: 'visible', target: { css: '#picca' } }] },
      { id: 'close-initial-delivery', intent: 'Закрыть начальный выбор получения, если он открыт', optional: true, action: { type: 'click', target: { css: 'button.dialog__close-btn', scope: delivery } }, checks: [{ id: 'initial-delivery-closed', type: 'hidden', target: delivery }] },
      { id: 'dismiss-cookies', intent: 'Закрыть баннер cookies, если он появился', optional: true, action: { type: 'click', target: { role: 'button', name: 'OK' } }, checks: [{ id: 'cookies-closed', type: 'hidden', target: { role: 'button', name: 'OK' } }] },
      { id: 'choose-product', intent: 'Открыть первый тестовый товар в разделе Пицца', action: { type: 'click', target: { css: '#picca img[alt="Тестовый товар"]', index: 0 } }, checks: [{ id: 'product-price', type: 'visible', target: add }, { id: 'product-size', type: 'text_contains', target: { css: 'body' }, value: 'Маленькая 24 см' }] },
      { id: 'request-add', intent: 'Нажать добавление, чтобы выбрать способ получения', action: { type: 'click', target: add }, checks: [{ id: 'delivery-required', type: 'visible', target: delivery }] },
      { id: 'choose-pickup', intent: 'Выбрать самовывоз', action: { type: 'click', target: { text: 'Самовывоз', scope: delivery } }, checks: [{ id: 'pickup-shops', type: 'visible', target: { text: 'Краснополянская, 46б', scope: delivery } }] },
      { id: 'choose-shop', intent: 'Выбрать Пиццерию на Жилгородке', action: { type: 'click', target: { css: '.shop-mini-card', has_text: 'Краснополянская, 46б', scope: delivery } }, checks: [{ id: 'delivery-selected', type: 'hidden', target: delivery }, { id: 'product-returned', type: 'visible', target: add }] },
      { id: 'add-product', intent: 'Добавить выбранную пиццу один раз', action: { type: 'click', target: add }, checks: [{ id: 'cart-link', type: 'visible', target: { role: 'link', name: 'В корзине 225 ₽' } }] },
      { id: 'open-cart', intent: 'Открыть корзину и проверить вариант, количество и состав суммы', action: { type: 'click', target: { role: 'link', name: 'В корзине 225 ₽' } }, checks: [
        { id: 'cart-path', type: 'url_path_equals', value: '/cart' },
        ...[
          ['pickup-preserved', 'Самовывоз Пиццерия на Жилгородке'], ['item-present', 'Тестовый товар'], ['size-preserved', 'Маленькая 24 см'], ['sauce-preserved', 'Фирменный красный соус'],
          ['quantity-one', '1 товар на сумму 225 ₽'], ['goods-total', 'Стоимость товаров 225 ₽'], ['packaging', 'В том числе упаковка (1) 25 ₽'], ['delivery-zero', 'Доставка 0 ₽'], ['cart-total', 'Итого 225 ₽'],
        ].map(([id, value]) => ({ id, type: 'text_contains', target: { css: 'body' }, value })),
      ] },
      { id: 'request-checkout', intent: 'Нажать Оформить и остановиться на запросе входа', action: { type: 'click', target: { role: 'button', name: 'Оформить' } }, checks: [
        { id: 'login-dialog', type: 'visible', target: { css: 'dialog[open]', has_text: 'Вход' } },
        { id: 'phone-requested', type: 'visible', target: { css: 'dialog[open] #phone' } },
        { id: 'code-button-visible', type: 'visible', target: { role: 'button', name: 'Отправить код' } },
      ] },
    ],
    success: { required_checks: ['cart-path', 'quantity-one', 'cart-total', 'phone-requested'] },
    cleanup: { policy: 'none', reason: 'Заказ не создаётся; изолированная гостевая сессия закрывается. Серверная очистка корзины отдельно не настроена.' },
  };
}

// Negative boundary scenario: an empty phone must not advance checkout.
export function roostersNegativeAuthPlaybook() {
  const playbook = structuredClone(roostersPlaybook());
  playbook.id = 'roosters-negative-empty-phone';
  playbook.revision = 1;
  playbook.name = 'Roosters: пустой телефон не отправляет код';
  playbook.goal = 'Проверить, что запрос кода с пустым телефоном остаётся на форме входа';
  playbook.tags = ['e2e', 'negative', 'boundary', 'guest'];
  const checkout = playbook.steps.at(-1);
  checkout.intent += ' и проверить защиту пустого телефона';
  checkout.checks.push(
    { id: 'phone-still-empty', type: 'input_value_equals', target: { css: 'dialog[open] #phone' }, value: '' },
    { id: 'send-code-disabled', type: 'disabled', target: { role: 'button', name: 'Отправить код' } },
    { id: 'no-order-confirmation', type: 'hidden', target: { text: 'Заказ принят' } },
  );
  playbook.success = { required_checks: ['cart-total', 'phone-requested', 'phone-still-empty', 'send-code-disabled', 'no-order-confirmation'] };
  return playbook;
}

export function roostersManualAuthPlaybook() {
  const playbook = structuredClone(roostersPlaybook());
  playbook.id = 'roosters-manual-auth-checkpoint';
  playbook.name = 'Roosters: ручная передача OTP';
  playbook.goal = 'Дойти до авторизации, передать управление тестировщику и продолжить после ввода OTP';
  playbook.tags = ['e2e', 'manual', 'auth'];
  playbook.execution.allowed_actions = [...playbook.execution.allowed_actions, 'manual_pause'];
  playbook.execution.max_duration_seconds = 600;
  playbook.steps.push(
    {
      id: 'manual-request-otp',
      intent: 'Ввести телефон и нажать «Отправить код» в открытом браузере',
      action: { type: 'manual_pause', value: 'Введите телефон и нажмите «Отправить код» в браузере, затем нажмите Enter здесь' },
      checks: [{ id: 'otp-request-form', type: 'visible', target: { css: 'dialog[open]' } }],
    },
    {
      id: 'manual-complete-auth',
      intent: 'Получить OTP у разработчика, ввести код и подтвердить вход',
      action: { type: 'manual_pause', value: 'Получите OTP у разработчика, введите код и подтвердите вход в браузере, затем нажмите Enter здесь' },
      checks: [{ id: 'auth-dialog-closed', type: 'hidden', target: { css: 'dialog[open]' } }],
    },
  );
  playbook.success = { required_checks: ['cart-total', 'phone-requested', 'otp-request-form', 'auth-dialog-closed'] };
  return playbook;
}

export function roostersQuantityPlaybook() {
  const playbook = structuredClone(roostersPlaybook());
  playbook.id = 'roosters-cart-quantity';
  playbook.name = 'Roosters: изменение количества в корзине';
  playbook.goal = 'Проверить увеличение количества товара и пересчёт итоговой суммы';
  playbook.tags = ['e2e', 'regression', 'cart'];
  const checkoutIndex = playbook.steps.findIndex(step => step.id === 'request-checkout');
  playbook.steps.splice(checkoutIndex, 0, {
    id: 'increase-quantity',
    intent: 'Увеличить количество товара на один и проверить пересчёт корзины',
    action: { type: 'click', target: { role: 'button', name: '+', index: 0 } },
    checks: [
      { id: 'quantity-two', type: 'text_contains', target: { css: 'body' }, value: '2 товара' },
      { id: 'quantity-total', type: 'text_contains', target: { css: 'body' }, value: 'Итого 450 ₽' },
    ],
  });
  playbook.success = { required_checks: ['cart-total', 'quantity-two', 'quantity-total'] };
  return playbook;
}

export function roostersDecrementPlaybook() {
  const playbook = roostersQuantityPlaybook();
  playbook.id = 'roosters-cart-decrement';
  playbook.name = 'Roosters: уменьшение количества в корзине';
  playbook.goal = 'Проверить уменьшение количества товара и обратный пересчёт итоговой суммы';
  playbook.tags = ['e2e', 'regression', 'cart'];
  const increaseIndex = playbook.steps.findIndex(step => step.id === 'increase-quantity');
  playbook.steps.splice(increaseIndex + 1, 0, {
    id: 'decrease-quantity',
    intent: 'Уменьшить количество товара обратно до одного',
    action: { type: 'click', target: { role: 'button', name: '-', index: 0 } },
    checks: [
      { id: 'quantity-one-again', type: 'text_contains', target: { css: 'body' }, value: '1 товар' },
      { id: 'quantity-total-again', type: 'text_contains', target: { css: 'body' }, value: 'Итого 225 ₽' },
    ],
  });
  playbook.success = { required_checks: ['cart-total', 'quantity-two', 'quantity-total', 'quantity-one-again', 'quantity-total-again'] };
  return playbook;
}

export function roostersRemoveLastItemPlaybook() {
  const playbook = roostersDecrementPlaybook();
  playbook.id = 'roosters-cart-remove-last-item';
  playbook.name = 'Roosters: удаление последнего товара уменьшением количества';
  playbook.goal = 'Проверить, что уменьшение количества с одного товара очищает корзину';
  playbook.tags = ['e2e', 'regression', 'boundary', 'cart'];
  const decrementIndex = playbook.steps.findIndex(step => step.id === 'decrease-quantity');
  playbook.steps.splice(decrementIndex + 1, 0, {
    id: 'remove-last-item-by-decrement',
    intent: 'Нажать «−» при количестве 1 и проверить, что корзина стала пустой',
    action: { type: 'click', target: { role: 'button', name: '-', index: 0 } },
    checks: [
      { id: 'empty-cart-message', type: 'text_contains', target: { css: 'body' }, value: 'ТУТ ПОКА НИЧЕГО НЕТ' },
      { id: 'empty-cart-quantity', type: 'text_contains', target: { css: 'body' }, value: '0 товаров на сумму 0 ₽' },
      { id: 'empty-cart-total', type: 'text_contains', target: { css: 'body' }, value: 'Итого 0 ₽' },
    ],
  });
  playbook.steps = playbook.steps.filter(step => step.id !== 'request-checkout');
  playbook.success = {
    required_checks: [
      'cart-total', 'quantity-two', 'quantity-total', 'quantity-one-again', 'quantity-total-again',
      'empty-cart-message', 'empty-cart-quantity', 'empty-cart-total',
    ],
  };
  return playbook;
}
