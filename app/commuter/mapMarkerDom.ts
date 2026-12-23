import type { LiveVehicle, StopRecord } from '../core/types';
import { OPERATOR_SPEED_CAP_KPH } from '../core/transitMath';

export function createStopMarkerEl(
  stop: StopRecord,
  num: number,
  isSelected: boolean,
  onClick: () => void,
): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('aria-label', `Stop ${num}: ${stop.name}`);
  el.className = `life360-pin-shadow flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-[3px] border-white text-xs font-extrabold tabular-nums text-white transition-transform duration-150 ${
    isSelected
      ? 'scale-125 bg-violet-600 ring-4 ring-violet-500/35'
      : 'bg-emerald-600 hover:scale-110'
  }`;
  el.textContent = String(num);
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
    overspeed ? 'animate-pulse bg-red-600' : 'bg-violet-600'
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
