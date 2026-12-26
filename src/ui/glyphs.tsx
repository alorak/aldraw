import { geoPath } from '../canvas/shapes'

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

export function G({ name, size = 20 }: { name: string; size?: number }) {
  const d: Record<string, React.ReactNode> = {
    select: <path d="M6 3.5l12 7.2-5.3 1.3 3.2 6-2.3 1.2-3.2-6L6 17z" fill="currentColor" stroke="none" />,
    hand: (
      <path
        {...S}
        d="M8 12V6.5a1.4 1.4 0 012.8 0V11m0-5.5a1.4 1.4 0 012.8 0V11m0-4.5a1.4 1.4 0 012.8 0V12m0-3a1.4 1.4 0 012.8 0v5.5c0 3.6-2.6 6.5-6.3 6.5h-.9c-2 0-3.4-.8-4.6-2.3L5 15.6a1.5 1.5 0 012.3-1.9L8 14.5"
      />
    ),
    draw: <path {...S} d="M4.5 19.5l1-4L16 5a2 2 0 012.9 2.9L8.5 18.5zM14 7l3 3" />,
    text: <path {...S} d="M6 6.5V5h12v1.5M12 5v14M9.5 19h5" />,
    arrow: <path {...S} d="M5 19L19 5M10 5h9v9" />,
    line: <path {...S} d="M5 19L19 5" />,
    highlight: <path {...S} d="M9 14l-2 5h5l1-2M9 14l6-9 4 3-6 9zM6 21h12" />,
    frame: <path {...S} d="M7 3v18M17 3v18M3 7h18M3 17h18" />,
    shapes: (
      <>
        <path d="M12 3l4 6.5H8z" fill="currentColor" />
        <circle cx="7.5" cy="16" r="4" fill="currentColor" />
        <rect x="13" y="12" width="7.5" height="7.5" rx="1.5" fill="currentColor" />
      </>
    ),
    chevron: <path {...S} d="M8 10l4 4 4-4" />,
    undo: <path {...S} d="M9 7L5 11l4 4M5 11h9a5 5 0 010 10h-2" />,
    redo: <path {...S} d="M15 7l4 4-4 4M19 11h-9a5 5 0 000 10h2" />,
    menu: <path {...S} d="M4 7h16M4 12h16M4 17h16" />,
    plus: <path {...S} d="M12 5v14M5 12h14" />,
    minus: <path {...S} d="M5 12h14" />,
    trash: <path {...S} d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" />,
    copy: <path {...S} d="M8 8h11v11H8zM5 16V5h11" />,
    grid: <path {...S} d="M4 4h16v16H4zM4 10h16M4 16h16M10 4v16M16 4v16" />,
    fit: <path {...S} d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
    upload: <path {...S} d="M12 16V4M7 9l5-5 5 5M5 20h14" />,
    icons: <path {...S} d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
    front: <path {...S} d="M8 8h12v12H8z M4 4h10v2M4 4v10h2" />,
    back: <path {...S} d="M4 4h12v12H4z M18 8h2v12H8v-2" />,
    group: (
      <>
        <rect {...S} x="3" y="3" width="18" height="18" rx="2" strokeDasharray="3 2" />
        <rect {...S} x="7" y="7" width="6" height="6" rx="1" />
        <rect {...S} x="11" y="11" width="6" height="6" rx="1" />
      </>
    ),
    ungroup: (
      <>
        <rect {...S} x="4" y="4" width="7" height="7" rx="1" />
        <rect {...S} x="13" y="13" width="7" height="7" rx="1" />
        <path {...S} d="M15 5h4v4M5 15v4h4" />
      </>
    ),
    search: (
      <>
        <circle {...S} cx="11" cy="11" r="6" />
        <path {...S} d="M20 20l-4.5-4.5" />
      </>
    ),
    close: <path {...S} d="M6 6l12 12M18 6L6 18" />,
    collapse: <path {...S} d="M14 7l-5 5 5 5M19 7l-5 5 5 5" />,
    expand: <path {...S} d="M10 7l5 5-5 5M5 7l5 5-5 5" />,
    style: (
      <>
        <circle {...S} cx="12" cy="12" r="8.5" />
        <circle cx="8.5" cy="10" r="1.6" fill="currentColor" />
        <circle cx="12" cy="7.5" r="1.6" fill="currentColor" />
        <circle cx="15.5" cy="10" r="1.6" fill="currentColor" />
        <path {...S} d="M12 20.5c-1.5 0-2-1-2-2s1-2 2.5-2h2" />
      </>
    ),
    lock: <path {...S} d="M7 11V8a5 5 0 0110 0v3M5 11h14v10H5z" />,
    'dash-draw': <path {...S} d="M4 14c3-5 5 3 8-1s5-3 8 0" />,
    'dash-dashed': <path {...S} d="M3 12h5M10 12h5M17 12h4" />,
    'dash-dotted': <path {...S} strokeWidth={2.6} d="M4 12h0M9 12h0M14 12h0M19 12h0" />,
    'dash-solid': <path {...S} strokeWidth={2.4} d="M3 12h18" />,
    'fill-none': <rect {...S} x="5" y="5" width="14" height="14" rx="2" />,
    'fill-semi': <rect {...S} x="5" y="5" width="14" height="14" rx="2" fill="currentColor" fillOpacity={0.15} />,
    'fill-solid': <rect {...S} x="5" y="5" width="14" height="14" rx="2" fill="currentColor" fillOpacity={0.45} />,
    'fill-fill': <rect {...S} x="5" y="5" width="14" height="14" rx="2" fill="currentColor" />,
    'fill-pattern': (
      <>
        <rect {...S} x="5" y="5" width="14" height="14" rx="2" />
        <path {...S} strokeWidth={1.2} d="M5 13l8-8M5 19L19 5M11 19l8-8" />
      </>
    ),
    'align-start': <path {...S} d="M4 6h16M4 10h10M4 14h16M4 18h10" />,
    'align-middle': <path {...S} d="M4 6h16M7 10h10M4 14h16M7 18h10" />,
    'align-end': <path {...S} d="M4 6h16M10 10h10M4 14h16M10 18h10" />,
    'valign-start': <path {...S} d="M5 4h14M12 8v12M8 12l4-4 4 4" />,
    'valign-middle': <path {...S} d="M5 12h14M12 3v5M12 16v5M9 6l3 2 3-2M9 18l3-2 3 2" />,
    'valign-end': <path {...S} d="M5 20h14M12 4v12M8 12l4 4 4-4" />,
    'kind-arc': <path {...S} d="M5 18C6 9 13 6 19 6" />,
    'kind-elbow': <path {...S} d="M5 18h7V6h7" />,
  }
  if (name.startsWith('geo-')) {
    const geo = name.slice(4)
    const [w, h] = geo === 'oval' ? [18, 10] : geo === 'cloud' ? [20, 15] : geo === 'ellipse' ? [18, 13] : [16, 16]
    return (
      <svg width={size} height={size} viewBox="0 0 24 24">
        <g transform={`translate(${(24 - w) / 2} ${(24 - h) / 2})`}>
          <path d={geoPath(geo, w, h)} {...S} />
          {geo === 'x-box' && <path {...S} d="M0 0L16 16M16 0L0 16" />}
          {geo === 'check-box' && <path {...S} d="M4 8l3 3 5-6" />}
        </g>
      </svg>
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {d[name] ?? null}
    </svg>
  )
}
