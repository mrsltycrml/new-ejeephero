const frame = document.querySelector('#app-preview');
const preview = document.querySelector('#preview');
const roleLinks = document.querySelectorAll('.role-switcher a');
const deviceLinks = document.querySelectorAll('.device-switcher a');
const openPreview = document.querySelector('#open-preview');
const passengerScreen = /^(trip|routes|fares|ride)(?:\/|$)/;
let supervisorDevice = matchMedia('(max-width: 700px)').matches ? 'mobile' : 'desktop';

function updatePreview() {
  const view = location.hash.slice(1);
  const supervisor = /^(supervisor)(?:-(mobile|desktop))?$/.exec(view);
  const role = supervisor ? 'supervisor' : view === 'driver' ? 'driver' : 'passenger';
  if (supervisor?.[2]) supervisorDevice = supervisor[2];

  const device = supervisor ? supervisorDevice : 'mobile';
  const title = role[0].toUpperCase() + role.slice(1);
  const appPath = `${role}.html`;
  const legacyScreen = role === 'passenger' && passengerScreen.test(view) ? location.hash : '';

  preview.dataset.device = device;
  if (frame.dataset.role !== role || legacyScreen) {
    const source = appPath + legacyScreen;
    if (frame.getAttribute('src') !== source) frame.src = source;
    frame.dataset.role = role;
  }
  frame.title = `${title} ${device === 'desktop' ? 'website' : 'mobile app'} preview`;
  openPreview.href = supervisor && device === 'mobile' ? `${appPath}?view=mobile` : appPath + legacyScreen;

  document.querySelector('#device-label').hidden = Boolean(supervisor);
  document.querySelector('#supervisor-views').hidden = !supervisor;
  for (const link of roleLinks) {
    if (link.dataset.role === role) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  for (const link of deviceLinks) {
    if (link.hash === `#supervisor-${device}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

window.addEventListener('hashchange', updatePreview);
updatePreview();
