const stops = {
  buendia: { name: 'MRT Buendia', detail: 'Boarding area near Zodiac Street', icon: 'jeep' },
  jupiter: { name: 'Jupiter Street', detail: 'Corner of Makati Avenue', icon: 'crossing' },
  estrella: { name: 'Lopez Drive', detail: 'Near the Estrella–Pantaleon Bridge', icon: 'bridge' },
  cityhall: { name: 'Mandaluyong City Hall', detail: 'Maysilo Circle', icon: 'building' },
};
const popularStops = ['cityhall', 'estrella', 'jupiter'];
const origin = document.querySelector('#origin');
const destination = document.querySelector('#destination');
const swap = document.querySelector('#swap');
const list = document.querySelector('#destination-list');
const panels = document.querySelectorAll('[data-panel]');
const nav = document.querySelectorAll('.main-nav a');
const canvas = document.querySelector('#map-canvas');
const map = window.createTransitMap(canvas);

for (const [id, stop] of Object.entries(stops)) {
  origin.add(new Option(stop.name, id));
  destination.add(new Option(stop.name, id));

  const row = document.createElement('li');
  const name = document.createElement('strong');
  const detail = document.createElement('small');
  name.textContent = stop.name;
  detail.textContent = stop.detail;
  row.append(name, detail);
  document.querySelector('#route-stops').append(row);
}

for (const id of popularStops) {
  const stop = stops[id];
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'stop-row';
  button.dataset.stop = id;
  button.innerHTML = `
    <span class="stop-symbol"><svg class="icon" aria-hidden="true"><use href="#i-${stop.icon}"></use></svg></span>
    <span><strong>${stop.name}</strong><small>${stop.detail}</small></span>
    <svg class="icon" aria-hidden="true"><use href="#i-next"></use></svg>
  `;
  button.addEventListener('click', () => showRide(origin.value, id));
  list.append(button);
}

function updateForm() {
  for (const option of origin.options) option.disabled = option.value === destination.value;
  for (const option of destination.options) option.disabled = !option.value || option.value === origin.value;
  for (const button of list.children) button.hidden = button.dataset.stop === origin.value;
  swap.disabled = !destination.value;
}

function goTo(target) {
  if (location.hash === target) {
    render(true);
  } else {
    location.hash = target;
  }
}

function showRide(from, to) {
  goTo(`#ride/${from}/${to}`);
}

function render(focus = false) {
  const [requested, from, to] = location.hash.slice(1).split('/');
  const validRide = requested === 'ride' && Object.hasOwn(stops, from) && Object.hasOwn(stops, to) && from !== to;
  let current = 'trip';
  if (validRide) current = 'ride';
  if (requested === 'routes' || requested === 'fares') current = requested;

  for (const panel of panels) panel.hidden = panel.id !== current;
  for (const link of nav) {
    const navId = current === 'ride' ? 'trip' : current;
    if (link.hash === `#${navId}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.querySelector('#quick-stops').hidden = current !== 'trip';

  if (validRide) {
    origin.value = from;
    destination.value = to;
    document.querySelector('#ride-subtitle').textContent = `${stops[from].name} → ${stops[to].name}`;
    document.querySelector('#board-stop').textContent = stops[from].name;
    document.querySelector('#board-detail').textContent = stops[from].detail;
    document.querySelector('#exit-stop').textContent = stops[to].name;
    document.querySelector('#exit-detail').textContent = stops[to].detail;
    canvas.setAttribute('aria-label', `Route 1 map highlighting the ride from ${stops[from].name} to ${stops[to].name}`);
    map.setRoute('buendia', { from, to });
  } else {
    canvas.setAttribute('aria-label', 'Map of the e-jeep route between MRT Buendia and Mandaluyong City Hall');
    map.setRoute('buendia');
  }
  updateForm();
  if (focus) {
    document.querySelector(`#${current}-title`).focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

origin.addEventListener('change', updateForm);
destination.addEventListener('change', updateForm);
swap.addEventListener('click', () => {
  [origin.value, destination.value] = [destination.value, origin.value];
  updateForm();
});
document.querySelector('#trip-form').addEventListener('submit', event => {
  event.preventDefault();
  showRide(origin.value, destination.value);
});
document.querySelector('#edit-trip').addEventListener('click', () => goTo('#trip'));
document.querySelector('#plan-route').addEventListener('click', () => showRide('buendia', 'cityhall'));
for (const link of document.querySelectorAll('.main-nav a, .brand')) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goTo(link.hash);
  });
}
document.querySelector('#show-help').addEventListener('click', () => document.querySelector('#help-dialog').showModal());
document.querySelector('#zoom-in').addEventListener('click', () => map.zoom(1));
document.querySelector('#zoom-out').addEventListener('click', () => map.zoom(-1));
document.querySelector('#reset-map').addEventListener('click', () => map.reset());

window.addEventListener('hashchange', () => render(true));
render();
