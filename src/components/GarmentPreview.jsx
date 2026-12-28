import { EmbroideryArtwork } from './EmbroideryArtwork';

/**
 * Calibrated placement coordinates mapped onto our 1:1 (900x900) studio blank photos.
 * Supports up to 3 simultaneous embroidery slots (Left chest logo, Center chest, Back print).
 */
export const PLACEMENT_LAYOUT = {
  tshirt: {
    'left-chest': { top: '35.5%', left: '60%', width: '10.8%', view: 'front' },
    'center-chest': { top: '43.5%', left: '50%', width: '23.5%', view: 'front' },
    'back-print': { top: '44%', left: '50%', width: '30%', view: 'back' },
  },
  hoodie: {
    'left-chest': { top: '44.5%', left: '60.5%', width: '10.2%', view: 'front' },
    'center-chest': { top: '50.5%', left: '50%', width: '19.5%', view: 'front' },
    'back-print': { top: '57%', left: '50%', width: '28%', view: 'back' },
  },
  jersey: {
    'left-chest': { top: '36.5%', left: '60%', width: '11.2%', view: 'front' },
    'center-chest': { top: '45%', left: '50%', width: '24%', view: 'front' },
    'back-print': { top: '46%', left: '50%', width: '29%', view: 'back' },
  },
};

function SingleSideStage({
  garmentId,
  color,
  side,
  activeEmbroiderySlots,
  activeSlot,
  zoomed,
  compact = false,
  isFocusedSide = false,
  onSelectSide,
}) {
  const layoutMap = PLACEMENT_LAYOUT[garmentId] || PLACEMENT_LAYOUT.hoodie;
  const visibleSlots = activeEmbroiderySlots.filter((entry) => {
    const box = layoutMap[entry.placement.id];
    return box && box.view === side;
  });

  const focusedBox =
    (layoutMap[activeSlot]?.view === side ? layoutMap[activeSlot] : null) ||
    (visibleSlots[0] ? layoutMap[visibleSlots[0].placement.id] : null) ||
    layoutMap[side === 'back' ? 'back-print' : 'left-chest'];

  const photoSrc = `/garments/${garmentId}-${side}-${color.id}.webp`;
  const garmentLabel =
    garmentId === 'hoodie'
      ? 'Heavyweight Hoodie'
      : garmentId === 'jersey'
      ? 'Matchday Football Jersey'
      : 'Oversized T-shirt';
  const zoomOrigin = `${focusedBox.left} ${focusedBox.top}`;

  return (
    <div
      onClick={onSelectSide}
      role={onSelectSide ? 'button' : undefined}
      tabIndex={onSelectSide ? 0 : undefined}
      onKeyDown={
        onSelectSide
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectSide();
              }
            }
          : undefined
      }
      aria-label={onSelectSide ? `Focus ${side} side of ${garmentLabel}` : undefined}
      className={`relative flex flex-col items-center justify-center overflow-hidden select-none transition-colors ${
        compact
          ? `p-2 sm:p-3 border ${
              isFocusedSide
                ? 'border-[#1F4BFF] bg-[#FAFAFA]/75 dark:bg-[#0B0C0E]/55'
                : 'border-transparent hover:border-[#DFDFDC] dark:hover:border-[#3A4050]'
            } cursor-pointer`
          : 'w-full'
      }`}
    >
      {compact && (
        <div className="w-full flex items-center justify-between text-[11px] sm:text-xs mb-1.5 px-1">
          <span
            className={`font-semibold ${
              isFocusedSide
                ? 'text-[#1F4BFF] dark:text-[#608CFF]'
                : 'text-black dark:text-[#F5F6F3]'
            }`}
          >
            {side === 'front' ? 'Front' : 'Back'}
          </span>
          <span className="text-[#4B4F56] dark:text-[#A0A6B2] tnum">
            {visibleSlots.length} {visibleSlots.length === 1 ? 'stitch' : 'stitches'}
          </span>
        </div>
      )}

      <div
        className={`relative w-full aspect-square ${
          compact
            ? 'max-w-[min(320px,46dvh)]'
            : 'max-w-[min(480px,58dvh)]'
        } flex items-center justify-center overflow-hidden`}
      >
        <div
          className="relative w-full h-full aspect-square transition-transform duration-300 ease-out"
          style={{
            transform: zoomed ? 'scale(1.75)' : 'scale(1)',
            transformOrigin: zoomOrigin,
          }}
        >
          {/* Studio Photographed Blank Garment */}
          <img
            src={photoSrc}
            alt={`${color.name} ${garmentLabel} ${side} view`}
            draggable={false}
            decoding="async"
            className="w-full h-full object-contain drop-shadow-[0_16px_24px_rgba(0,0,0,0.16)] transition-opacity duration-200"
          />

          {/* Render active embroidery placements on this side (dynamically scaled by mm for AI designs) */}
          {visibleSlots.map(({ placement, design }) => {
            const box = layoutMap[placement.id];
            const isFocused = placement.id === activeSlot;

            let dynamicWidth = box.width;
            if (design?.isAiDigitized && design.widthMm) {
              const basePct = parseFloat(box.width);
              const refMm =
                placement.id === 'left-chest'
                  ? 85
                  : placement.id === 'center-chest'
                  ? 150
                  : 210;
              const ratio = Math.max(0.55, Math.min(1.25, design.widthMm / refMm));
              dynamicWidth = `${(basePct * ratio).toFixed(1)}%`;
            }

            return (
              <div
                key={placement.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-all duration-300 ease-out"
                style={{
                  top: box.top,
                  left: box.left,
                  width: dynamicWidth,
                  aspectRatio: '1 / 1',
                }}
              >
                {zoomed && isFocused && (
                  <div
                    className="absolute -inset-2 border border-dashed pointer-events-none"
                    style={{
                      borderColor: color.isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.34)',
                    }}
                  />
                )}
                <div className="w-full h-full opacity-[0.96]">
                  <EmbroideryArtwork
                    design={design}
                    onLightFabric={!color.isDark}
                    className="w-full h-full"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function GarmentPreview({
  garmentId,
  color,
  activeEmbroiderySlots = [],
  activeSlot = 'left-chest',
  viewMode = 'both', // 'both' | 'front' | 'back'
  onChangeViewMode,
  onFocusSide,
  zoomed = false,
}) {
  const activeSide = activeSlot === 'back-print' ? 'back' : 'front';

  // When Inspect Stitch zoom is active, focus full canvas on the active placement's side
  const effectiveMode = zoomed && viewMode === 'both' ? activeSide : viewMode;

  if (effectiveMode === 'both') {
    return (
      <div className="grid grid-cols-2 gap-2 sm:gap-4 items-center py-2 sm:py-4">
        <SingleSideStage
          garmentId={garmentId}
          color={color}
          side="front"
          activeEmbroiderySlots={activeEmbroiderySlots}
          activeSlot={activeSlot}
          zoomed={false}
          compact
          isFocusedSide={activeSide === 'front'}
          onSelectSide={() => onFocusSide?.('front')}
        />
        <SingleSideStage
          garmentId={garmentId}
          color={color}
          side="back"
          activeEmbroiderySlots={activeEmbroiderySlots}
          activeSlot={activeSlot}
          zoomed={false}
          compact
          isFocusedSide={activeSide === 'back'}
          onSelectSide={() => onFocusSide?.('back')}
        />
      </div>
    );
  }

  const side = effectiveMode === 'back' ? 'back' : 'front';
  const layoutMap = PLACEMENT_LAYOUT[garmentId] || PLACEMENT_LAYOUT.hoodie;
  const sideCount = activeEmbroiderySlots.filter(
    (entry) => layoutMap[entry.placement.id]?.view === side,
  ).length;
  const otherSide = side === 'front' ? 'back' : 'front';
  const otherSideCount = activeEmbroiderySlots.filter(
    (entry) => layoutMap[entry.placement.id]?.view === otherSide,
  ).length;

  return (
    <div className="relative">
      <SingleSideStage
        garmentId={garmentId}
        color={color}
        side={side}
        activeEmbroiderySlots={activeEmbroiderySlots}
        activeSlot={activeSlot}
        zoomed={zoomed}
      />

      {sideCount === 0 && otherSideCount > 0 && (
        <button
          type="button"
          onClick={() => onChangeViewMode?.(otherSide)}
          className="btn-press absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 bg-[#0B0C0E]/90 hover:bg-[#1F4BFF] text-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.06em] whitespace-nowrap cursor-pointer"
        >
          {otherSideCount} {otherSideCount === 1 ? 'stitch' : 'stitches'} on {otherSide}. View {otherSide}
        </button>
      )}
    </div>
  );
}
