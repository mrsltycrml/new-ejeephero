(() => {
  'use strict';

  if (new URLSearchParams(window.location.search).get('view') === 'mobile') {
    document.body.classList.add('mobile-preview');
  }

  const titles = { overview: 'Fleet overview', vehicles: 'Vehicles', alerts: 'Alerts' };
  const statuses = { 'on-route': 'On route', terminal: 'At terminal', attention: 'Off route' };
  const vehicles = [
    { id: 'EJ-01', status: 'on-route', place: 'Jupiter Street', updated: 'Just now' },
    { id: 'EJ-02', status: 'terminal', place: 'MRT Buendia', updated: '1 min ago' },
    { id: 'EJ-03', status: 'on-route', place: 'Tivoli Garden', updated: '2 min ago' },
    { id: 'EJ-04', status: 'attention', place: 'Hulo', updated: '4 min ago' },
    { id: 'EJ-05', status: 'on-route', place: 'Maysilo Circle', updated: '1 min ago' },
    { id: 'EJ-06', status: 'on-route', place: 'Makati Avenue', updated: 'Just now' },
    { id: 'EJ-07', status: 'on-route', place: 'Poblacion', updated: '2 min ago' },
    { id: 'EJ-08', status: 'on-route', place: 'Makati–Mandaluyong Bridge', updated: '1 min ago' },
    { id: 'EJ-09', status: 'on-route', place: 'Coronado Street', updated: '2 min ago' },
    { id: 'EJ-10', status: 'terminal', place: 'Mandaluyong City Hall', updated: '1 min ago' },
    { id: 'EJ-11', status: 'on-route', place: 'Nicanor T. Garcia Street', updated: 'Just now' },
  ];

  const heading = document.getElementById('view-title');
  const nav = Array.from(document.querySelectorAll('.nav-item'));
  const views = Array.from(document.querySelectorAll('.view'));
  const filters = Array.from(document.querySelectorAll('.filters button'));
  const roster = document.getElementById('all-vehicles');
  const recent = document.getElementById('recent-vehicles');
  const detail = document.getElementById('vehicle-detail');
  const detailStatus = document.getElementById('detail-status');
  const map = window.createTransitMap(document.getElementById('fleet-map'));

  function renderRows(container, rows) {
    container.innerHTML = rows.map((unit) => `
      <button class="vehicle-row" data-unit="${unit.id}">
        <span class="vehicle-icon"><svg class="icon" aria-hidden="true"><use href="#i-jeep"/></svg></span>
        <span><strong>${unit.id}</strong><span class="vehicle-place">${unit.place}</span></span>
        <span class="vehicle-state ${unit.status}">${statuses[unit.status]}</span>
        <svg class="icon" aria-hidden="true"><use href="#i-chevron"/></svg>
      </button>
    `).join('');
  }

  function showVehicles(filter) {
    for (const button of filters) {
      button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
    }
    renderRows(roster, filter === 'all' ? vehicles : vehicles.filter((unit) => unit.status === filter));
  }

  function showView(id, filter = 'all') {
    for (const item of nav) {
      if (item.dataset.view === id) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    }
    for (const view of views) view.hidden = view.id !== id;
    if (id === 'vehicles') showVehicles(filter);
    heading.textContent = titles[id];
    heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function showVehicle(id) {
    const unit = vehicles.find((vehicle) => vehicle.id === id);
    if (!unit) return;
    document.getElementById('detail-title').textContent = unit.id;
    document.getElementById('detail-location').textContent = unit.place;
    document.getElementById('detail-update').textContent = unit.updated;
    detailStatus.className = 'detail-status ' + unit.status;
    detailStatus.textContent = statuses[unit.status];
    detail.showModal();
  }

  for (const button of nav) {
    button.addEventListener('click', () => showView(button.dataset.view));
  }
  for (const button of document.querySelectorAll('[data-go]')) {
    button.addEventListener('click', () => showView(button.dataset.go, button.dataset.filter));
  }
  for (const button of filters) {
    button.addEventListener('click', () => showVehicles(button.dataset.filter));
  }

  document.querySelector('.content').addEventListener('click', (event) => {
    const unitButton = event.target.closest('button[data-unit]');
    if (unitButton) showVehicle(unitButton.dataset.unit);
  });

  document.querySelector('[data-close]').addEventListener('click', () => detail.close());
  document.querySelector('[data-show-map]').addEventListener('click', () => {
    detail.close();
    showView('overview');
    const mapTitle = document.getElementById('map-title');
    mapTitle.focus({ preventScroll: true });
    mapTitle.scrollIntoView({ block: 'start' });
  });

  for (const button of document.querySelectorAll('[data-map]')) {
    button.addEventListener('click', () => {
      if (button.dataset.map === 'reset') map.reset();
      else map.zoom(button.dataset.map === 'in' ? 1 : -1);
    });
  }

  renderRows(recent, vehicles.slice(0, 3));
})();
