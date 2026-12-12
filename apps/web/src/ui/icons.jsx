/* Stroke icons, 24 px grid, drawn for this app. */
const S = ({ children, ...p }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {...p}>{children}</svg>
);
export const IconPlots = (p) => <S {...p}><path d="M4 7.5 9 5l6 2.5L20 5v11.5L15 19l-6-2.5L4 19z" /><path d="M9 5v11.5M15 7.5V19" /></S>;
export const IconReview = (p) => <S {...p}><path d="M5 4h14v11l-4 5H5z" /><path d="M15 20v-5h4" /><path d="m8.5 10 2 2 4-4" /></S>;
export const IconExport = (p) => <S {...p}><path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z" /><path d="M14 3v5h5" /><path d="M12 17v-6M9.5 13.5 12 11l2.5 2.5" /></S>;
export const IconKey = (p) => <S {...p}><circle cx="8" cy="15" r="4" /><path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2" /></S>;
export const IconSettings = (p) => <S {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></S>;
export const IconSync = (p) => <S {...p}><path d="M20 12a8 8 0 0 1-14.3 4.9M4 12A8 8 0 0 1 18.3 7.1" /><path d="M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2" /></S>;
export const IconPlus = (p) => <S {...p}><path d="M12 5v14M5 12h14" /></S>;
export const IconSearch = (p) => <S {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></S>;
export const IconCheck = (p) => <S {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></S>;
export const IconX = (p) => <S {...p}><path d="M6 6l12 12M18 6 6 18" /></S>;
export const IconAlert = (p) => <S {...p}><path d="M12 3.5 2.5 20h19z" /><path d="M12 10v4.5M12 17.5v.1" /></S>;
export const IconInfo = (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5v.1" /></S>;
export const IconBack = (p) => <S {...p}><path d="M15 5 8 12l7 7" /></S>;
export const IconNext = (p) => <S {...p}><path d="m9 5 7 7-7 7" /></S>;
export const IconQR = (p) => <S {...p}><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1" /><rect x="14" y="3.5" width="6.5" height="6.5" rx="1" /><rect x="3.5" y="14" width="6.5" height="6.5" rx="1" /><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM14 18.5v2M18.5 14h2" /></S>;
export const IconScan = (p) => <S {...p}><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" /><path d="M4 12h16" /></S>;
export const IconWalk = (p) => <S {...p}><circle cx="13" cy="4.5" r="1.8" /><path d="m9 21 2.5-6.5L14 17v4M8 11.5l2.5-4 4 1.5 2 3.5M11.5 14.5 12.7 9" /></S>;
export const IconCorners = (p) => <S {...p}><path d="M5 8 11 4l8 4-2 10-9 2z" stroke-dasharray="2.5 2.5" /><circle cx="5" cy="8" r="1.7" fill="currentColor" /><circle cx="11" cy="4" r="1.7" fill="currentColor" /><circle cx="19" cy="8" r="1.7" fill="currentColor" /><circle cx="17" cy="18" r="1.7" fill="currentColor" /><circle cx="8" cy="20" r="1.7" fill="currentColor" /></S>;
export const IconPin = (p) => <S {...p}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.4" /></S>;
export const IconDraw = (p) => <S {...p}><path d="m14.5 5.5 4 4L8 20H4v-4z" /><path d="m12.5 7.5 4 4" /></S>;
export const IconType = (p) => <S {...p}><path d="M5 7V5h14v2M12 5v14M9 19h6" /></S>;
export const IconUpload = (p) => <S {...p}><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" /></S>;
export const IconDownload = (p) => <S {...p}><path d="M12 4v12M7 11l5 5 5-5" /><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" /></S>;
export const IconPrint = (p) => <S {...p}><path d="M7 9V3.5h10V9" /><rect x="3.5" y="9" width="17" height="8" rx="1.5" /><path d="M7 14h10v6.5H7z" /></S>;
export const IconShare = (p) => <S {...p}><circle cx="18" cy="5.5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="18.5" r="2.5" /><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1" /></S>;
export const IconShield = (p) => <S {...p}><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z" /><path d="m8.8 12 2.3 2.3 4.2-4.5" /></S>;
export const IconLeaf = (p) => <S {...p}><path d="M5 19c0-8 5-13.5 15-14-.5 10-6 15-14 15" /><path d="M5 19c3.5-4 6.5-6.5 10-8.5" /></S>;
export const IconLock = (p) => <S {...p}><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></S>;
export const IconUsers = (p) => <S {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.5 3.2-5.5 6.5-5.5s5.9 2 6.5 5.5" /><path d="M16 4.7a3.5 3.5 0 0 1 0 6.6M18 14.8c2 .7 3.2 2.5 3.5 5.2" /></S>;
export const IconFile = (p) => <S {...p}><path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z" /><path d="M14 3v5h5M8.5 13h7M8.5 16.5h5" /></S>;
export const IconGlobe = (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" /></S>;
export const IconSun = (p) => <S {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" /></S>;
export const IconMoon = (p) => <S {...p}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></S>;
export const IconTrash = (p) => <S {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></S>;
export const IconEdit = (p) => <S {...p}><path d="M4 20h4L19 9l-4-4L4 16z" /></S>;
export const IconHistory = (p) => <S {...p}><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3.5 4v4h4M12 7.5V12l3 2" /></S>;
export const IconSpark = (p) => <S {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></S>;
export const IconWand = (p) => <S {...p}><path d="m4 20 11-11M14 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM19 11l.6 1.4L21 13l-1.4.6L19 15l-.6-1.4L17 13l1.4-.6z" /></S>;
export const IconHand = (p) => <S {...p}><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4a1.5 1.5 0 0 1 3 0v6.5M14 10.5V5.5a1.5 1.5 0 0 1 3 0V13M17 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1.5a6 6 0 0 1-4.8-2.4L3.5 15a1.6 1.6 0 0 1 2.4-2.1L8 15" /></S>;
export const IconCompass = (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></S>;
export const IconOffline = (p) => <S {...p}><path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 4.5-2.6M19 13a10 10 0 0 0-3-2M2 9.5a15 15 0 0 1 4-2.6M22 9.5A15 15 0 0 0 11 6M12 20h.01" /></S>;
export const IconCode = (p) => <S {...p}><path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" /></S>;
export const IconGithub = (p) => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...p}><path d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.2-3.4-1.2-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.4 1.1 3 .8.1-.6.3-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.8 1a9.6 9.6 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.7.6.7 1 1.6 1 2.7 0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z" /></svg>;
export const Logo = (p) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" {...p}>
    <rect width="64" height="64" rx="14" fill="#1F5D45" />
    <polygon points="13.4,26.9 28.8,14.1 51.2,18.6 48.6,38.4 35.8,51.2 17.3,45.4" fill="#F6F3EC" />
    {[[13.4, 26.9], [28.8, 14.1], [51.2, 18.6], [48.6, 38.4], [35.8, 51.2], [17.3, 45.4]].map(([x, y]) => <circle cx={x} cy={y} r="2.8" fill="#E07A4F" />)}
  </svg>
);
