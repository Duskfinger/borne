const P = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  trainer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 13 15.5 9M12 2.5v3M5 20.5h14"/>',
  hr: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.400 12 20 12 20Z"/>',
  play: '<path d="M8 5.200v13.600a.8.8 0 0 0 1.200.7l11-6.800a.8.8 0 0 0 0-1.400l-11-6.800A.8.8 0 0 0 8 5.200Z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8.500 5.500v13M15.500 5.500v13" stroke-width="3"/>', end: '<rect x="6.500" y="6.500" width="11" height="11" rx="2" fill="currentColor" stroke="none"/>',
  full: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>', view: '<path d="M3 8.500 7.500 6 12 8.500 16.500 6 21 8.500v9.500l-4.500-2.500L12 18l-4.500-2.500L3 18Z"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="5.500" cy="12" r="1.800"/><circle cx="12" cy="12" r="1.800"/><circle cx="18.500" cy="12" r="1.800"/></g>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', up: '<path d="M12 19V6M6 11.500 12 5.500l6 6M5 21h14"/>', rider: '<circle cx="12" cy="7.500" r="3.500"/><path d="M5 20c.6-4 3.400-6 7-6s6.400 2 7 6"/>',
};
export const icon = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
