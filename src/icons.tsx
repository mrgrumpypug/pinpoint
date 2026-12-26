const paths = {
  inspect: 'M8 3H3v5M16 3h5v5M3 16v5h5M10 10l10 4-4.1 1.8-1.8 4.2Z',
  pin: 'M6 4h12M8 4v6l-3 4v1h14v-1l-3-4V4M12 15v6',
  close: 'M6 6l12 12M6 18 18 6',
  copy: 'M8 8h12v13H8zM15 5V3H4v13h1',
  upload: 'M12 16V4M7 9l5-5 5 5M4 15v5h16v-5',
  check: 'M5 12l5 5L20 6',
  adjust: 'M3 7h3m6 0h9M3 17h9m6 0h3M12 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0m6 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  undo: 'M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-2',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
  notes: 'M4 3h16v12l-6 6H4zM14 21v-6h6M8 8h8M8 12h4',
  hide: 'M4 12h16',
  expand: 'M4 12h16M12 4v16',
  grip: 'M8 5h.2M8 12h.2M8 19h.2M16 5h.2M16 12h.2M16 19h.2',
  export: 'M5 4h9l5 5v11H5zM14 4v5h5M8 14l2 2 5-5',
  next: 'M9 5l7 7-7 7',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
}

export function Icon({ name, size = 16 }: { name: keyof typeof paths, size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth={name === 'grip' ? 3.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}

export function Mark() {
  return <svg aria-hidden="true" width="25" height="25" viewBox="0 0 48 48" fill="none" stroke="#D94E2A" strokeWidth="3.5">
    <circle cx="24" cy="24" r="15"/><path d="M24 1v15m0 16v15M1 24h15m16 0h15"/>
    <circle cx="24" cy="24" r="2" fill="#D94E2A"/>
  </svg>
}
