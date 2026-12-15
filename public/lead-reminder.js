// Локальное напоминание. Сеть и хранилища не используются.
// Подключать только к формам заявок. Никаких обработчиков на странице входа.
const mounted = new WeakMap();
export const REMINDER_MS = 10 * 60 * 1000;

export function bindReminder(form, {
  hasDraft, show, hide,
  isActive = () => form.isConnected && !form.closest('dialog:not([open]),[hidden],[inert]'),
  clock = globalThis, now = Date.now
}) {
  if (![hasDraft, show, hide, isActive, now].every(x => typeof x === 'function')) {
    throw new TypeError('Нужны функции проверки и отображения напоминания');
  }
  if (mounted.has(form)) throw new Error('Напоминание уже подключено к этой форме');
  const doc = form.ownerDocument;
  const win = doc.defaultView;
  let timer = null;
  let deadline = null;
  let visible = false;
  let notified = false;
  let sending = false;
  let disposed = false;

  function stop() {
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
  }
  function close() {
    if (!visible) return;
    visible = false;
    hide();
  }
  function clearDraft() {
    stop();
    deadline = null;
    sending = false;
    notified = false;
    close();
  }
  function check() {
    if (disposed) return;
    stop();
    if (deadline === null || notified || sending) return;
    if (!hasDraft()) { clearDraft(); return; }
    const wait = deadline - now();
    if (wait > 0) { timer = clock.setTimeout(check, wait); return; }
    // Фоновой вкладке и закрытой модалке не показываем уведомление.
    if (doc.visibilityState !== 'visible' || !isActive()) return;
    notified = visible = true;
    show();
  }
  function activity() {
    if (disposed || sending) return;
    if (!hasDraft()) { clearDraft(); return; }
    close();
    if (notified) return;
    deadline = now() + REMINDER_MS;
    check();
  }
  function edit(event) {
    // Только факт изменения формы. Введённые значения остаются в самой форме.
    if (event.target?.closest?.('[data-reminder-ui]')) return;
    activity();
  }
  function beginSubmit() {
    if (disposed) return;
    sending = true;
    stop();
    close();
  }
  function submitFailed() {
    if (disposed || !sending) return;
    sending = false;
    activity();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    form.removeEventListener('input', edit);
    form.removeEventListener('change', edit);
    form.removeEventListener('reset', clearDraft);
    doc.removeEventListener('visibilitychange', check);
    win.removeEventListener('pageshow', check);
    mounted.delete(form);
    clearDraft();
  }
  form.addEventListener('input', edit);
  form.addEventListener('change', edit);
  form.addEventListener('reset', clearDraft);
  doc.addEventListener('visibilitychange', check);
  win.addEventListener('pageshow', check);
  const api = Object.freeze({
    activity, check, dismiss: close, beginSubmit, submitFailed,
    accepted: clearDraft, reset: clearDraft, dispose
  });
  mounted.set(form, api);
  return api;
}
