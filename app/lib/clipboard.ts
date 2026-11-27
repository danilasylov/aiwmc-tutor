/**
 * Копирование в буфер обмена — одно на весь сервис. До 2026-09-14 та же логика была написана
 * трижды (AdminUsers, AdminUserCard, InviteLink), причём двумя разными способами: два места
 * умели откатиться на скрытый textarea, третье молча ничего не делало.
 *
 * Запасной путь нужен не для древних браузеров: navigator.clipboard существует только в
 * защищённом контексте, а самые нужные здесь ссылки (приглашение ученику, приглашение
 * учителю) копируют как раз тогда, когда сайт открыт по http — с телефона в локальной сети
 * или с превью-адреса. Молчаливый отказ в этот момент выглядит как сломанная кнопка.
 */
export async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Отказ в разрешении или незащищённый контекст — пробуем запасной путь ниже.
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}
