const find = id => document.getElementById(id);
const tabs = Array.from(document.querySelectorAll('[data-tab]'));
const notices = Array.from(document.querySelectorAll('.notice'));
const direction = find('direction');
const vehicle = find('vehicle');
const dialog = find('end-dialog');
const capacity = 22;
let passengerCount = 0;

function showScreen(screen) {
  for (const tab of tabs) {
    const current = tab.dataset.tab === screen;
    find(tab.dataset.tab).hidden = !current;
    if (current) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
  find(`${screen}-title`).focus({ preventScroll: true });
}

function updateDirection() {
  const inbound = direction.value === 'inbound';
  const origin = inbound ? 'City Hall' : 'MRT Buendia';
  const terminal = inbound ? 'MRT Buendia' : 'City Hall';
  find('route-name').replaceChildren(origin, document.createElement('br'), `to ${terminal}`);
  find('route-origin').textContent = origin;
  find('route-terminal').textContent = terminal;
}

function updateCount(next) {
  passengerCount = Math.min(capacity, Math.max(0, next));
  find('count').textContent = `${passengerCount} of ${capacity}`;
  find('decrease').disabled = passengerCount === 0;
  find('increase').disabled = passengerCount === capacity;
}

function updateShift(active) {
  find('shift-form').hidden = active;
  find('active-shift').hidden = !active;
  find('shift-state').classList.toggle('active', active);
  find('shift-state').textContent = active ? 'On duty' : 'Off duty';
  find('route-label').textContent = active ? `Route 1 · Unit ${vehicle.value}` : 'Route 1';
  find('dashboard-subtitle').textContent = active ? 'Your sample shift is in progress.' : 'Get ready for your next trip.';
  find('dashboard-title').focus({ preventScroll: true });
}

for (const tab of tabs) tab.addEventListener('click', () => showScreen(tab.dataset.tab));
document.querySelector('[data-go="alerts"]').addEventListener('click', () => {
  showScreen('alerts');
  notices[0].open = true;
});

for (const notice of notices) {
  notice.addEventListener('toggle', () => {
    if (!notice.open) return;
    notice.removeAttribute('data-unread');
    notice.querySelector('.unread').hidden = true;
    find('tab-unread').hidden = !notices.some(item => item.hasAttribute('data-unread'));
  });
}

direction.addEventListener('change', updateDirection);
find('shift-form').addEventListener('submit', event => {
  event.preventDefault();
  updateCount(0);
  updateShift(true);
  find('shift-announcement').textContent = `Shift started for Unit ${vehicle.value}.`;
});
find('decrease').addEventListener('click', () => updateCount(passengerCount - 1));
find('increase').addEventListener('click', () => updateCount(passengerCount + 1));
find('period').addEventListener('change', event => {
  find('record-period').textContent = event.target.selectedOptions[0].textContent;
});
find('request-end').addEventListener('click', () => {
  dialog.returnValue = 'cancel';
  dialog.showModal();
});
dialog.addEventListener('close', () => {
  if (dialog.returnValue !== 'end') return;
  const row = document.createElement('li');
  row.className = 'record-row';
  const entry = document.createElement('span');
  const name = document.createElement('strong');
  const detail = document.createElement('small');
  name.textContent = `Unit ${vehicle.value} · Route 1`;
  detail.textContent = `${direction.selectedOptions[0].textContent} · ${passengerCount} on board at end`;
  entry.append(name, detail);
  row.append(entry);
  find('shift-history').prepend(row);
  find('completed-records').hidden = false;
  updateShift(false);
  find('shift-announcement').textContent = 'Shift ended and saved to Records.';
});
