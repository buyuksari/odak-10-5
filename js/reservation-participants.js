import { reservationError, focusReservationField } from './reservation-errors.js';
import { iletisimDogrula } from './validation.js';
import { identityValue } from './reservation-rules.js';

export function participantsUi() {
  const mount = document.getElementById('rez-katilimcilar');
  const error = document.getElementById('rez-katilimci-hata');
  const main = ['ad', 'ulasim'].map((id) => document.getElementById(id));
  function extra(container, id) {
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = 'Diğer iletişim bilgisi (isteğe bağlı)';
    const input = document.createElement('input');
    Object.assign(input, { id, type:'text', maxLength:120, autocomplete:'off' });
    input.setAttribute('aria-describedby',error.id);
    container.append(label,input);
    return input;
  }
  const primaryExtra = document.createElement('div');
  mount.before(primaryExtra);
  main.push(extra(primaryExtra,'katilimci-1-2'));
  let pairs = [];
  function count(total) {
    if (pairs.length === total - 1) return;
    while (pairs.length > total - 1) {
      for (const field of pairs.pop()) reservationError(field);
      mount.lastElementChild.remove();
    }
    for (let position = pairs.length + 2; position <= total; position++) {
      const group = document.createElement('fieldset');
      const caption = document.createElement('legend');
      caption.textContent = 'Katılımcı ' + position;
      group.append(caption);
      const pair = ['Ad soyad', 'Telefon veya e-posta'].map((title, index) => {
        const label = document.createElement('label');
        const input = document.createElement('input');
        const id = 'katilimci-' + position + '-' + index;
        label.textContent = title;
        label.htmlFor = id;
        Object.assign(input, { id, type: 'text', required: true, maxLength: index ? 120 : 100, autocomplete: 'off' });
        input.setAttribute('aria-describedby', error.id);
        group.append(label, input);
        return input;
      });
      pair.push(extra(group,'katilimci-' + position + '-2'));
      mount.append(group);
      pairs.push(pair);
    }
  }
  function read(focus = true) {
    const result = [];
    const seen = new Set();
    let first;
    error.textContent = '';
    for (const [index, [name, contact, alternate]] of [main, ...pairs].entries()) {
      const value = contact.value.trim();
      const alternateValue = alternate.value.trim();
      const channel = value.includes('@') ? 'email' : 'phone';
      const other = channel === 'email' ? 'phone' : 'email';
      const normalized = identityValue(channel, value);
      const second = alternateValue ? identityValue(other, alternateValue) : null;
      const errors = iletisimDogrula(name.value, value);
      const wrongAlternate = alternateValue && (((other === 'email') !== alternateValue.includes('@')) ||
        iletisimDogrula(name.value, alternateValue).ulasim);
      const duplicate = normalized && seen.has(channel + ':' + normalized);
      const duplicateOther = second && seen.has(other + ':' + second);
      const repeat = 'Bu iletişim bilgisi zaten kullanıldı. Katılımcının kendi telefonunu veya e-postasını gir.';
      const who = (text) => (index && text ? text
        .replace('Adını ve soyadını gir.', 'Katılımcı ' + (index + 1) + ' için ad ve soyadı gir.')
        .replace('Geçerli bir telefon numarası veya e-posta adresi gir.',
          'Katılımcı ' + (index + 1) + ' için geçerli bir telefon numarası veya e-posta adresi gir.') : text);
      const validation = [
        [name, errors.ad],
        [contact, errors.ulasim || (duplicate ? repeat : '')],
        [alternate, wrongAlternate ? 'Geçerli bir ' + (other === 'email' ? 'e-posta adresi' : 'telefon numarası') +
          ' gir veya bu alanı boş bırak.' : duplicateOther ? repeat : ''],
      ];
      for (const [field, message] of validation) {
        reservationError(field, who(message));
        if (message) first ??= field;
      }
      seen.add(channel + ':' + normalized);
      if (second) seen.add(other + ':' + second);
      result.push({ name: name.value.trim(), channel, value: normalized, alternate: second });
    }
    if (first && focus) focusReservationField(first);
    return first ? null : result;
  }
  mount.closest('form').addEventListener('input', ({ target }) => {
    if ([main, ...pairs].some((pair) => pair.includes(target)) && target.hasAttribute('aria-invalid')) read(false);
  });
  return { count, read, clear() {
    for (const pair of [main,...pairs]) for (const field of pair) { field.value = ''; reservationError(field); }
    error.textContent = '';
    count(1);
  } };
}
