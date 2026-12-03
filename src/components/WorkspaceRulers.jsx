function RulerBar({ axis, ticks, onPointerDown, onPointerMove, onPointerUp, onPointerCancel }) {
  const horizontal = axis === "horizontal";
  return (
    <div
      className={`workspace-ruler workspace-ruler--${axis}`}
      role="presentation"
      aria-label={`${horizontal ? "Horizontal" : "Vertical"} workspace ruler`}
      data-ruler-axis={axis}
      onPointerDown={(event) => onPointerDown(axis, event)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      {ticks.map((tick) => (
        <span
          key={`${tick.value}-${tick.position}`}
          className="workspace-ruler-tick"
          data-ruler-tick={tick.value}
          style={horizontal ? { left: `${tick.position}px` } : { top: `${tick.position}px` }}
        >
          <i />
          <b>{tick.label}</b>
        </span>
      ))}
    </div>
  );
}

export function WorkspaceRulerLayout({
  unit,
  horizontalTicks,
  verticalTicks,
  onRulerPointerDown,
  onRulerPointerMove,
  onRulerPointerUp,
  onRulerPointerCancel,
  children,
}) {
  return (
    <div className="workspace-ruler-layout" aria-label={`Workspace rulers in ${unit}`} data-workspace-rulers>
      <div className="workspace-ruler-corner" aria-hidden="true" />
      <RulerBar
        axis="horizontal"
        ticks={horizontalTicks}
        onPointerDown={onRulerPointerDown}
        onPointerMove={onRulerPointerMove}
        onPointerUp={onRulerPointerUp}
        onPointerCancel={onRulerPointerCancel}
      />
      <RulerBar
        axis="vertical"
        ticks={verticalTicks}
        onPointerDown={onRulerPointerDown}
        onPointerMove={onRulerPointerMove}
        onPointerUp={onRulerPointerUp}
        onPointerCancel={onRulerPointerCancel}
      />
      {children}
    </div>
  );
}

function GuidelineHitArea({ guide, selected, preview = false, style, onPointerDown, onPointerMove, onPointerUp, onPointerCancel }) {
  return (
    <div
      className={`workspace-guideline-hit-area workspace-guideline-hit-area--${guide.axis}${selected ? " is-selected" : ""}${preview ? " is-preview" : ""}`}
      style={style}
      role={preview ? undefined : "button"}
      aria-label={preview ? undefined : `${guide.axis} guideline`}
      aria-pressed={preview ? undefined : selected}
      tabIndex={preview ? undefined : 0}
      data-guideline-id={preview ? undefined : guide.id}
      data-guideline-position={preview ? undefined : guide.position}
      onPointerDown={preview ? undefined : (event) => onPointerDown(guide, event)}
      onPointerMove={preview ? undefined : onPointerMove}
      onPointerUp={preview ? undefined : onPointerUp}
      onPointerCancel={preview ? undefined : onPointerCancel}
    >
      <span className="workspace-guideline-line" />
    </div>
  );
}

function guidelinePositions(guides, previewGuide) {
  const all = [...guides, ...(previewGuide ? [{ ...previewGuide, id: "preview" }] : [])];
  return all.map((guide) => ({ guide, preview: guide.id === "preview" }));
}

export function WorkspaceGuidelines({
  guides,
  previewGuide,
  selectedGuideId,
  workspaceWidth,
  workspaceHeight,
  pageOffset,
  pageWidth,
  pageHeight,
  scale,
  zoom,
  viewOffset,
  onGuidePointerDown,
  onGuidePointerMove,
  onGuidePointerUp,
  onGuidePointerCancel,
}) {
  const positions = guidelinePositions(guides, previewGuide);
  if (!positions.length) return null;

  return (
    <div
      className="workspace-guideline-layer"
      aria-label="Pasteboard guidelines"
      style={{
        width: `${workspaceWidth}px`,
        height: `${workspaceHeight}px`,
        transform: `translate(-50%, -50%) translate(${viewOffset.x}px, ${viewOffset.y}px) scale(${zoom})`,
        transformOrigin: "center center",
        "--inverse-canvas-zoom": 1 / zoom,
      }}
    >
      {positions.flatMap(({ guide, preview }) => {
        const selected = guide.id === selectedGuideId;
        const position = guide.axis === "horizontal"
          ? pageOffset.y + guide.position * scale
          : pageOffset.x + guide.position * scale;
        const segments = guide.axis === "horizontal"
          ? guide.position >= 0 && guide.position <= pageHeight / scale
            ? [{ left: 0, width: pageOffset.x }, { left: pageOffset.x + pageWidth, width: workspaceWidth - pageOffset.x - pageWidth }]
            : [{ left: 0, width: workspaceWidth }]
          : guide.position >= 0 && guide.position <= pageWidth / scale
            ? [{ top: 0, height: pageOffset.y }, { top: pageOffset.y + pageHeight, height: workspaceHeight - pageOffset.y - pageHeight }]
            : [{ top: 0, height: workspaceHeight }];
        return segments.filter((segment) => (guide.axis === "horizontal" ? segment.width > 0 : segment.height > 0))
          .map((segment, index) => (
            <GuidelineHitArea
              key={`${guide.id}-workspace-${index}`}
              guide={guide}
              selected={selected}
              preview={preview}
              style={guide.axis === "horizontal"
                ? { left: `${segment.left}px`, top: `${position}px`, width: `${segment.width}px` }
                : { left: `${position}px`, top: `${segment.top}px`, height: `${segment.height}px` }}
              onPointerDown={onGuidePointerDown}
              onPointerMove={onGuidePointerMove}
              onPointerUp={onGuidePointerUp}
              onPointerCancel={onGuidePointerCancel}
            />
          ));
      })}
    </div>
  );
}

export function PageGuidelines({
  guides,
  previewGuide,
  selectedGuideId,
  pageWidth,
  pageHeight,
  onGuidePointerDown,
  onGuidePointerMove,
  onGuidePointerUp,
  onGuidePointerCancel,
}) {
  const positions = guidelinePositions(guides, previewGuide)
    .filter(({ guide }) => guide.axis === "horizontal"
      ? guide.position >= 0 && guide.position <= pageHeight
      : guide.position >= 0 && guide.position <= pageWidth);
  if (!positions.length) return null;

  return (
    <div className="page-guideline-layer" aria-label="Page guidelines">
      {positions.map(({ guide, preview }) => (
        <GuidelineHitArea
          key={`${guide.id}-page`}
          guide={guide}
          selected={guide.id === selectedGuideId}
          preview={preview}
          style={guide.axis === "horizontal"
            ? { left: 0, top: `${guide.position / pageHeight * 100}%`, width: "100%" }
            : { left: `${guide.position / pageWidth * 100}%`, top: 0, height: "100%" }}
          onPointerDown={onGuidePointerDown}
          onPointerMove={onGuidePointerMove}
          onPointerUp={onGuidePointerUp}
          onPointerCancel={onGuidePointerCancel}
        />
      ))}
    </div>
  );
}
