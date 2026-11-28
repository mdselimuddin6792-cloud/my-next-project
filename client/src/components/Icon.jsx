const paths = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  cart: (
    <>
      <path d="M4 5h2l2.2 10.2a2 2 0 0 0 2 1.6h7.4a2 2 0 0 0 2-1.6L21 8H7" />
      <circle cx="10" cy="20" r="1.4" />
      <circle cx="18" cy="20" r="1.4" />
    </>
  ),
  receipt: (
    <>
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2Z" />
      <path d="M9 8h6M9 12h6" />
    </>
  ),
  home: <><path d="M4 11 12 4l8 7" /><path d="M6 10v10h12V10" /></>,
  'arrow-left': <><path d="M15 5l-7 7 7 7" /></>,
  'chevron-right': <path d="M9 5l7 7-7 7" />,
  'chevron-down': <path d="M5 9l7 7 7-7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  trash: <><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 13h10l1-13" /></>,
  phone: <path d="M6 3h3l2 5-2.2 1.4a12 12 0 0 0 5.8 5.8L16 13l5 2v3a3 3 0 0 1-3.3 3A16.5 16.5 0 0 1 3 6.3 3 3 0 0 1 6 3Z" />,
  whatsapp: (
    <>
      <path d="M4 20l1.3-4A8 8 0 1 1 9 19.4Z" />
      <path d="M9 9.5c.6 2 2 3.4 4 4" />
    </>
  ),
  check: <path d="M4.5 12.5 9 17l10-10" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  store: <><path d="M4 9h16v11H4Z" /><path d="M4 9l2-5h12l2 5" /><path d="M9 20v-6h6v6" /></>,
  star: <path d="m12 4 2.4 5 5.6.8-4 3.9 1 5.5-5-2.7-5 2.7 1-5.5-4-3.9 5.6-.8Z" />,
  tag: <><path d="M4 4h7l9 9-7 7-9-9Z" /><circle cx="8.5" cy="8.5" r="1.2" /></>,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4.5l3 1.5" /></>,
  user: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" />
    </>
  ),
  logout: <><path d="M15 5H6v14h9" /><path d="M13 12h8M18 8l4 4-4 4" /></>,
  edit: <><path d="M4 20h4l10-10-4-4L4 16Z" /><path d="m14 6 4 4" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m4 17 5-5 4 4 3-3 4 4" /></>,
  flame: <path d="M12 3c3 4 5 5.5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3 1-5 1-8Z" />,
  bowl: <><path d="M4 11h16a8 8 0 0 1-16 0Z" /><path d="M3 20h18" /></>,
  burger: <><path d="M4 10a8 8 0 0 1 16 0Z" /><path d="M4 13h16M4 16h16" /></>,
  pizza: <><path d="M12 4l8 15-8-3-8 3Z" /><circle cx="10" cy="11" r="1" /><circle cx="14" cy="13" r="1" /></>,
  drink: <><path d="M7 4h10l-1 16H8Z" /><path d="M7 9h10" /></>,
  dessert: <><path d="M6 13a6 6 0 0 1 12 0Z" /><path d="M6 13h12l-1 7H7Z" /><path d="M12 3v4" /></>,
  salad: <><path d="M4 12h16a8 8 0 0 1-16 0Z" /><path d="M9 8c0-2 2-3 3-5 1 2 3 3 3 5" /></>,
  coffee: <><path d="M5 8h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4Z" /><path d="M16 9h2a2 2 0 0 1 0 4h-2" /><path d="M5 21h12" /></>,
  other: <><circle cx="12" cy="12" r="8" /><path d="M8 12h8" /></>,
  info: <><circle cx="12" cy="12" r="8" /><path d="M12 11v5M12 8h.01" /></>,
  alert: <><path d="M12 4 3 20h18Z" /><path d="M12 10v5M12 18h.01" /></>,
  dashboard: <><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="5" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="10" width="8" height="11" rx="2" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  location: <><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z" /><circle cx="12" cy="10" r="2.5" /></>,
  refresh: <><path d="M20 11a8 8 0 1 0-2.4 5.7" /><path d="M20 5v6h-6" /></>,
  eye: <><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.6" /></>,
  bike: <><circle cx="6" cy="17" r="3" /><circle cx="18" cy="17" r="3" /><path d="M9 17h6l-2-7h-3M13 6h3l2 11" /></>,
  bell: <><path d="M6 9a6 6 0 0 1 12 0c0 4 1.5 5.5 1.5 5.5H4.5S6 13 6 9Z" /><path d="M10 18a2 2 0 0 0 4 0" /></>,
  'bell-off': (
    <>
      <path d="M6 9a6 6 0 0 1 9.3-5" />
      <path d="M18 12.5c0 1.2.3 2 .5 2.5H8" />
      <path d="M10 18a2 2 0 0 0 4 0" />
      <path d="M4 4l16 16" />
    </>
  ),
  crosshair: <><circle cx="12" cy="12" r="7" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /><circle cx="12" cy="12" r="1.6" /></>,
  cash: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M6 9.5v5M18 9.5v5" />
    </>
  ),
  card: (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
      <path d="M2.5 10h19" />
      <path d="M6 15h4" />
    </>
  ),
  wallet: (
    <>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" />
      <rect x="3" y="8" width="18" height="11" rx="2.5" />
      <path d="M16.5 13.5h1.5" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M15 6V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h1" />
    </>
  ),
  volume: (
    <>
      <path d="M5 9.5h3L12 6v12L8 14.5H5Z" />
      <path d="M16 9a4 4 0 0 1 0 6" />
    </>
  ),
  send: <><path d="M4 12 20 4l-6.5 16-3-6.5Z" /><path d="m10.5 13.5 4-4" /></>,
  palette: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2s-.8-2-.8-3c0-1 .8-2 2-2H18a3 3 0 0 0 3-3c0-4-4-8-9-8Z" />
      <circle cx="8" cy="10" r="1.1" />
      <circle cx="12" cy="7.5" r="1.1" />
      <circle cx="7" cy="14.5" r="1.1" />
    </>
  ),
};

export default function Icon({ name = 'other', size = 18, strokeWidth = 1.8, className = '', style }) {
  const content = paths[name] || paths.other;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`icon ${className}`.trim()}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      {content}
    </svg>
  );
}

export const categoryIconNames = ['burger', 'pizza', 'bowl', 'salad', 'drink', 'coffee', 'dessert', 'flame', 'star', 'other'];
