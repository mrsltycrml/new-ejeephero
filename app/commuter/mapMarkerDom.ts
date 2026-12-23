import type { LiveVehicle, StopRecord } from '../core/types';
import { OPERATOR_SPEED_CAP_KPH } from '../core/transitMath';

export function createStopMarkerEl(
  stop: StopRecord,
  num: number,
  isSelected: boolean,
  onClick: () => void,
): HTMLButtonElement {
  // Keep outer button completely free of scale/transform/transition classes because
  // MapLibre positions it via inline transform; scaling an inner span prevents drift.
  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('aria-label', `Stop ${num}: ${stop.name}`);
  el.className =
    'group relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]';
  el.style.touchAction = 'manipulation';
  el.style.zIndex = isSelected ? '12' : '4';

  const circle = document.createElement('span');
  circle.className = isSelected
    ? 'life360-pin-shadow flex h-8 w-8 scale-115 items-center justify-center rounded-full border-[3px] border-white bg-[#0A2540] text-xs font-black tabular-nums text-[#FACC15] ring-4 ring-[#FACC15]/55 transition-transform duration-150'
    : 'life360-pin-shadow flex h-7 w-7 items-center justify-center rounded-full border-[2.5px] border-white bg-[#1E3A8A] text-[11px] font-extrabold tabular-nums text-white transition-transform duration-150 group-hover:scale-110';
  circle.textContent = String(num);
  el.appendChild(circle);

  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return el;
}

export function createVehicleMarkerEl(
  v: LiveVehicle,
  onClick: () => void,
): HTMLButtonElement {
  const speed = Math.round(v.speed ?? 0);
  const overspeed = speed > OPERATOR_SPEED_CAP_KPH;
  const occ = `${v.passenger_count ?? 0}/${v.max_capacity ?? 22}`;

  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('aria-label', `${v.body_number} ${speed} km/h, ${occ} passengers`);
  el.className = `flex items-center gap-1.5 rounded-full border-2 border-white px-2.5 py-1 text-[11px] font-bold text-white shadow-lg ${
    overspeed ? 'animate-pulse bg-red-600' : 'bg-[#0A2540]'
  }`;

  const bodySpan = document.createElement('span');
  bodySpan.textContent = v.body_number;

  const speedSpan = document.createElement('span');
  speedSpan.className = 'rounded bg-black/25 px-1 tabular-nums';
  speedSpan.textContent = `${speed} km/h`;

  const occSpan = document.createElement('span');
  occSpan.className = 'opacity-90 tabular-nums';
  occSpan.textContent = occ;

  el.append(bodySpan, speedSpan, occSpan);
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return el;
}

export function createUserDotEl(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'relative flex h-5 w-5 items-center justify-center';
  const ping = document.createElement('span');
  ping.className = 'absolute h-5 w-5 animate-ping rounded-full bg-blue-400 opacity-60';
  const dot = document.createElement('span');
  dot.className = 'relative h-3.5 w-3.5 rounded-full border-2 border-white bg-blue-600 shadow';
  el.append(ping, dot);
  return el;
}
