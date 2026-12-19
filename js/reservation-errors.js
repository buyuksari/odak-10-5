const problems = new Map();

function refresh() {
  const summary = document.getElementById('rez-error-summary');
  const list = summary.querySelector('ul');
  list.replaceChildren();
  for (const [field, message] of problems) {
    if (!field.isConnected) { problems.delete(field); continue; }
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = '#' + field.id;
    link.textContent = message;
    link.onclick = (event) => { event.preventDefault(); focusReservationField(field); };
    item.append(link);
    list.append(item);
  }
  summary.hidden = !list.children.length;
}

export function reservationError(field, message = '') {
  if (!field) return;
  if (!field.id) field.id = 'rez-field-' + (field.name || 'field') + '-' + field.value;
  let note = document.getElementById(field.id + '-hata');
  if (!note && message) {
    note = document.createElement('p');
    note.id = field.id + '-hata';
    note.className = 'rez-hata';
    field.after(note);
  }
  if (note) note.textContent = message;
  if (message) {
    problems.set(field, message);
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby',
      [...new Set((field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean).concat(note.id))].join(' '));
  } else {
    problems.delete(field);
    field.removeAttribute('aria-invalid');
  }
  refresh();
}

export function focusReservationField(field) {
  field?.focus({ preventScroll: true });
  field?.scrollIntoView({ block: 'center' });
}
