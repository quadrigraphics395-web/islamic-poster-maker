const icons = {
  add: <path d="M12 5v14M5 12h14" />,
  arrange: <><path d="M4 7h15M15 4l4 3-4 3M20 17H5m4-3-4 3 4 3" /></>,
  back: <><path d="M19 12H5m7 7-7-7 7-7" /></>,
  bezier: <><path d="M5 18c4-10 10-10 14 0M5 18c0-7 3-12 7-12s7 5 7 12" /><circle cx="5" cy="18" r="1.5" /><circle cx="19" cy="18" r="1.5" /><circle cx="12" cy="6" r="1.5" /></>,
  blend: <><circle cx="8" cy="12" r="5" /><circle cx="16" cy="12" r="5" /><path d="M8 7c2 2 6 8 8 10M16 7c-2 2-6 8-8 10" /></>,
  booleanWeld: <path d="M12 4.5c-2.2-2.8-6.7-1.8-7.8 1.5-3.3 1.1-4.3 5.6-1.5 7.8-1.2 3.4 1.8 6.4 5.2 5.2 2.2 2.8 6.7 1.8 7.8-1.5 3.3-1.1 4.3-5.6 1.5-7.8 1.2-3.4-1.8-6.4-5.2-5.2Z" />,
  booleanTrim: <><rect x="3.5" y="4.5" width="17" height="15" rx="1.5" /><path d="m14 4.5-5.5 8h5l-3 7M7 12.5h2" /></>,
  booleanIntersect: <><circle cx="9" cy="12" r="7" /><circle cx="15" cy="12" r="7" /><path d="M12 6.2a7 7 0 0 1 0 11.6 7 7 0 0 1 0-11.6Z" fill="currentColor" stroke="none" /></>,
  booleanCombine: <><rect x="2.5" y="4.5" width="19" height="15" rx="2" strokeDasharray="2 2" /><rect x="5" y="7" width="5" height="10" rx="1" /><rect x="14" y="7" width="5" height="10" rx="1" /></>,
  booleanBreakApart: <><path d="M4 5h16v14H4zM12 5v4l-2 3 2 3v4" /><path d="m2 7 2-2 2 2m12 10 2 2 2-2" /></>,
  crop: <><path d="M7 3v14a2 2 0 0 0 2 2h12M3 7h14a2 2 0 0 1 2 2v12" /></>,
  delete: <><path d="M4 7h16M9 7V4h6v3m3 0-.8 13H6.8L6 7m4 4v5m4-5v5" /></>,
  duplicate: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  ellipse: <ellipse cx="12" cy="12" rx="9" ry="6.5" />,
  envelope: <><path d="M4 5h16v14H4zM4 5l8 7 8-7" /><circle cx="4" cy="5" r="1" /><circle cx="20" cy="5" r="1" /><circle cx="4" cy="19" r="1" /><circle cx="20" cy="19" r="1" /></>,
  effects: <><path d="m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7z" /><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" /></>,
  edit: <><path d="m4 16.5-.8 4.3 4.3-.8L20 7.5 16.5 4z" /><path d="m14.8 5.7 3.5 3.5M4 16.5l3.5 3.5" /></>,
  export: <><path d="M12 15V3m-5 5 5-5 5 5" /><path d="M5 13v7h14v-7" /></>,
  file: <><path d="M5 3h9l5 5v13H5z" /><path d="M14 3v6h5M8 13h8m-8 4h8" /></>,
  fill: <><path d="m12 3 7 7-7 7-7-7zM5 14c-1.6 1.8-2.5 3.1-2.5 4.1a2.5 2.5 0 0 0 5 0C7.5 17.1 6.6 15.8 5 14z" /><path d="M12 17v4h9" /></>,
  fit: <><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" /></>,
  fitSelection: <><rect x="5" y="5" width="14" height="14" rx="1" strokeDasharray="2.5 2.5" /><path d="M9 9h6v6H9z" /></>,
  flowers: <><path d="M12 12c-5-7 2-10 3-4 6-4 9 3 2 5 6 4 1 10-4 4-2 7-9 4-5-2-7 0-7-8 0-7-4-7 3-10 4-2z" /><circle cx="12" cy="12" r="2" /></>,
  freehand: <path d="M3 17c3-10 5 8 8-1s5-8 6-3 3 3 4-1" />,
  group: <><rect x="3.5" y="5" width="10" height="10" rx="1.5" /><rect x="10.5" y="9" width="10" height="10" rx="1.5" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.7 9a2.4 2.4 0 1 1 4.2 1.6c-1.3 1.3-1.9 1.6-1.9 3.1M12 17.5v.1" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9" r="1.5" /><path d="m4 17 5-5 3 3 3-4 5 6" /></>,
  eyedropper: <><path d="m14.5 4.5 5 5M4 20l4.5-1 10-10a2.8 2.8 0 0 0-4-4l-10 10L4 20Z" /><path d="m12 7 5 5" /></>,
  gradientEyedropper: <><path d="m14.5 4.5 5 5M4 20l4.5-1 10-10a2.8 2.8 0 0 0-4-4l-10 10L4 20Z" /><path d="m5 5 1 .5L7 5l-.5 1L7 7l-1-.5L5 7l.5-1L5 5Zm4 0h5M9 8h3" /></>,
  import: <><path d="M12 3v12m-5-5 5 5 5-5" /><path d="M5 15v5h14v-5" /></>,
  letterSpacing: <><path d="M4 5v14m16-14v14M4 12h16" /><path d="m8 9-4 3 4 3m8-6 4 3-4 3" /></>,
  lineSpacing: <><path d="M7 5h13M7 12h13M7 19h13M3 8V4m0 0L1.5 5.5M3 4l1.5 1.5m-1.5 7v6m0 0 1.5-1.5M3 19l-1.5-1.5" /></>,
  knife: <><path d="m4 20 9-9m-4-4 7-4 5 5-4 7-4-4zM4 20l-1 1" /></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5" /></>,
  selected: <><rect x="4" y="4" width="16" height="16" rx="2" strokeDasharray="3 2" /><path d="M12 8v8M8 12h8" /></>,
  shape: <><path d="m12 3 8 4-8 10-8-4 8-10z" /></>,
  smartFill: <><path d="M4 4h16v16H4z" /><path d="M4 12h8M12 4v8M20 12h-4M12 20v-4" /><circle cx="12" cy="12" r="2.5" /></>,
  gradient: <><path d="M12 3c5 0 8 4 8 9s-3 9-8 9-8-4-8-9 3-9 8-9z" /><path d="M12 3c-2 4-2 8 0 12 2 4 2 8 0 12M12 3c2 4 2 8 0 12" /></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5" /></>,
  more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  new: <><path d="M5 3h10l4 4v14H5zM15 3v5h4" /><path d="M12 11v7m-3.5-3.5h7" /></>,
  node: <><path d="M5 5 19 12 12 14l-3 6z" /><circle cx="5" cy="5" r="1.5" /><circle cx="19" cy="12" r="1.5" /><circle cx="12" cy="14" r="1.5" /></>,
  open: <><path d="M3 7h7l2 2h9l-2 11H3z" /><path d="M3 7V5h7l2 2" /></>,
  pan: <><path d="M8 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6c0 4-2 7-6 7h-1c-2 0-3.5-1-5-3l-3-4a1.6 1.6 0 0 1 2.5-2z" /></>,
  pen: <><path d="m4 20 4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11zM14 6l4 4M4 20l4.5-1" /><path d="m7 16 2 2" /></>,
  polygon: <polygon points="12,3 21,9.5 17.5,20 6.5,20 3,9.5" />,
  redo: <><path d="M20 11a8 8 0 0 0-14-4L4 9" /><path d="M4 4v5h5" /></>,
  rotate: <><path d="M4 8V4m0 0h4M4 4l3.2 3.2A8 8 0 1 1 4 12" /><path d="M12 8v4l3 2" /></>,
  save: <><path d="M4 3h14l3 3v15H4z" /><path d="M8 3v6h9V3M8 21v-8h9v8" /></>,
  select: <path d="m5 3 14 11-6 1-3 6z" />,
  settings: <><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="9" cy="6" r="2" fill="currentColor" /><circle cx="15" cy="12" r="2" fill="currentColor" /><circle cx="8" cy="18" r="2" fill="currentColor" /></>,
  shape: <><path d="m4 6 16 0 0 12H4z" /><circle cx="8" cy="10" r="1" /><circle cx="16" cy="14" r="1" /></>,
  outline: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 2v3M22 12h-3M12 22v-3M2 12h3" /></>,
  opacity: <><circle cx="12" cy="12" r="9" /><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor" stroke="none" /></>,
  text: <><path d="M4 5h16M12 5v14M8 19h8" /></>,
  undo: <><path d="M4 11a8 8 0 0 1 14-4l2 2" /><path d="M4 4v5h5" /></>,
  ungroup: <><path d="M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v5H4z" /><path d="m14 17 2 2 4-4" /></>,
  vector: <><path d="M4 18 10 5l10 13z" /><circle cx="4" cy="18" r="1.5" /><circle cx="10" cy="5" r="1.5" /><circle cx="20" cy="18" r="1.5" /></>,
  view: <><path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6z" /><circle cx="12" cy="12" r="2.5" /></>,
  workspace: <><rect x="2.5" y="2.5" width="19" height="19" rx="1" strokeDasharray="2.5 2.5" /><rect x="8" y="6" width="8" height="12" /></>,
  chevronRight: <path d="m9 18 6-6-6-6" />,
  arrowLeft: <><path d="M19 12H5M12 19l-7-7 7-7" /></>,
  arrowRight: <><path d="M5 12h14M12 5l7 7-7 7" /></>,
  arrowUp: <><path d="M12 19V5M19 12l-7-7-7 7" /></>,
  arrowDown: <><path d="M12 5v14M19 12l-7 7-7-7" /></>,
  zoomIn: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5M10.5 7v7m-3.5-3.5h7" /></>,
  zoomOut: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5M7 10.5h7" /></>,
  snapGuidelines: <><path d="M8 3v9a4 4 0 0 0 8 0V3M8 3h3v4H8zM13 3h3v4h-3z" /><path d="M3 12h18" strokeDasharray="2.5 2.5" /></>,
  snapObjects: <><path d="M8 3v9a4 4 0 0 0 8 0V3M8 3h3v4H8zM13 3h3v4h-3z" /><rect x="3" y="14" width="18" height="7" rx="1" /></>,
  snapPage: <><rect x="5" y="3" width="14" height="18" rx="1" /><path d="M12 7v10M7 12h10" /></>,
  snapGrid: <><path d="M4 4h16M4 12h16M4 20h16M4 4v16M12 4v16M20 4v16" strokeDasharray="2 2.5" /></>,
  snapOff: <><path d="M8 3v9a4 4 0 0 0 8 0V3M8 3h3v4H8zM13 3h3v4h-3z" /><path d="M4 4l16 16" /></>,
  rectangle: <rect x="3" y="5" width="18" height="14" rx="1" />,
  flipHorizontal: <><path d="M12 4V20M4 12h8M12 12l-3-3 3-3M12 12l3 3-3-3" /></>,
  flipVertical: <><path d="M4 12H20M12 4l4 3-4 3M12 12l-4 3 4 3M12 12l-4-3 4-3" /></>,
};

export default function ToolIcon({ name, size = 17, className = "" }) {
  const artwork = icons[name];
  if (!artwork) throw new Error(`Unknown tool icon: ${name}`);

  return (
    <svg
      className={`tool-icon${className ? ` ${className}` : ""}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {artwork}
    </svg>
  );
}
