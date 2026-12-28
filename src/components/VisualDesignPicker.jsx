import { useState, useMemo, useRef, useEffect, useId, useCallback } from 'react';
import { ChevronDown, Search, Check, X, Ban } from 'lucide-react';
import { EmbroideryArtwork } from './EmbroideryArtwork';

/**
 * Searchable visual embroidery design dropdown with live thumbnail previews
 * beside every design name, category, and ID.
 * Uses the native Popover API + CSS Anchor Positioning (@supports gated with
 * viewport edge flipping) and gracefully falls back for older browsers.
 */
export function VisualDesignPicker({
  id,
  label,
  designs = [],
  value = '',
  onChange,
  emptyLabel = 'None (empty)',
}) {
  const autoId = useId();
  const baseId = id || `design-picker-${autoId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const popoverId = `${baseId}-popover`;
  const anchorCssName = `--picker-${baseId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const searchInputRef = useRef(null);
  const supportsNativePopover =
    typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

  const selectedDesign = useMemo(
    () => designs.find((d) => d.id === value) || null,
    [designs, value],
  );

  const categories = useMemo(() => {
    const seen = new Set();
    const list = ['All'];
    for (const d of designs) {
      if (d.category && !seen.has(d.category)) {
        seen.add(d.category);
        list.push(d.category);
      }
    }
    return list;
  }, [designs]);

  const filteredDesigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return designs.filter((d) => {
      if (category !== 'All' && d.category !== category) return false;
      if (!q) return true;
      return (
        (d.name || '').toLowerCase().includes(q) ||
        (d.id || '').toLowerCase().includes(q) ||
        (d.category || '').toLowerCase().includes(q) ||
        (d.tags || []).some((t) => String(t).toLowerCase().includes(q))
      );
    });
  }, [designs, search, category]);

  // Flat list of selectable items (index 0 = empty/None, 1..N = filtered designs)
  const items = useMemo(
    () => [{ id: '', isEmpty: true, name: emptyLabel }, ...filteredDesigns],
    [filteredDesigns, emptyLabel],
  );

  const closePicker = useCallback(() => {
    setOpen(false);
    const pop = popoverRef.current;
    if (supportsNativePopover && pop) {
      try {
        if (pop.matches(':popover-open')) pop.hidePopover();
      } catch {
        // Ignore if already closed
      }
    }
  }, [supportsNativePopover]);

  const openPicker = useCallback(() => {
    setOpen(true);
    const selectedIdx = items.findIndex((it) => it.id === (value || ''));
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
    const pop = popoverRef.current;
    if (supportsNativePopover && pop) {
      try {
        if (!pop.matches(':popover-open')) pop.showPopover();
      } catch {
        // Fallback handled via open state
      }
    }
    requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });
  }, [items, value, supportsNativePopover]);

  const togglePicker = () => {
    if (open) {
      closePicker();
    } else {
      openPicker();
    }
  };

  // Sync React state when native popover light-dismisses on outside click or Escape
  useEffect(() => {
    const pop = popoverRef.current;
    if (!supportsNativePopover || !pop) return;
    const handleToggle = (e) => {
      const nextOpen = e.newState === 'open';
      setOpen(nextOpen);
      if (!nextOpen) {
        setSearch('');
      }
    };
    pop.addEventListener('toggle', handleToggle);
    return () => pop.removeEventListener('toggle', handleToggle);
  }, [supportsNativePopover]);

  // Outside-click + Escape fallback when native Popover API is unavailable
  useEffect(() => {
    if (supportsNativePopover || !open) return;
    const onPointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setSearch('');
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setSearch('');
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [supportsNativePopover, open]);

  const handleSelect = (nextId) => {
    onChange(nextId);
    setSearch('');
    closePicker();
    triggerRef.current?.focus({ preventScroll: true });
  };

  const handlePanelKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(items.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Enter' && document.activeElement === searchInputRef.current) {
      e.preventDefault();
      const target = items[activeIndex];
      if (target) handleSelect(target.id);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePicker();
      triggerRef.current?.focus({ preventScroll: true });
    }
  };

  return (
    <div ref={containerRef} className="relative">
      {label && (
        <label
          htmlFor={baseId}
          className="block text-[11px] font-semibold text-[#4B4F56] dark:text-[#A0A6B2] mb-1"
        >
          {label}
        </label>
      )}

      {/* Visual Trigger Row */}
      <div className="relative flex items-stretch">
        <button
          ref={triggerRef}
          id={baseId}
          type="button"
          onClick={togglePicker}
          aria-expanded={open}
          aria-controls={popoverId}
          style={{ anchorName: anchorCssName }}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded border text-left transition-colors cursor-pointer ${
            open
              ? 'border-[#1F4BFF] ring-1 ring-[#1F4BFF] bg-white dark:bg-[#111318]'
              : 'border-[#D4D7D1] dark:border-[#2D323E] bg-white dark:bg-[#111318] hover:border-black dark:hover:border-[#F5F5F2]'
          }`}
        >
          {/* Selected Design Thumbnail */}
          <span
            className={`w-9 h-9 rounded-xs shrink-0 flex items-center justify-center p-1 border overflow-hidden ${
              selectedDesign
                ? 'bg-[#14171F] border-black/15 dark:border-white/15'
                : 'bg-[#F2F2EF] dark:bg-[#1A1E28] border-dashed border-[#C5C9C1] dark:border-[#2E3442] text-[#767B85]'
            }`}
          >
            {selectedDesign ? (
              <EmbroideryArtwork design={selectedDesign} withRelief={false} />
            ) : (
              <Ban className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            )}
          </span>

          {/* Selected Design Title + Meta */}
          <span className="flex-1 min-w-0">
            <span className="block text-xs font-bold text-black dark:text-[#F5F5F2] truncate">
              {selectedDesign ? selectedDesign.name : emptyLabel}
            </span>
            <span className="block text-[10px] text-[#4B4F56] dark:text-[#A0A6B2] truncate tnum">
              {selectedDesign
                ? `${selectedDesign.category} · ${selectedDesign.id}${
                    selectedDesign.stitchCount
                      ? ` · ${Number(selectedDesign.stitchCount).toLocaleString()} st`
                      : ''
                  }`
                : 'Click to browse designs with previews'}
            </span>
          </span>

          {/* Reserve space for quick-clear button + chevron */}
          <span className="flex items-center gap-1 shrink-0 pl-1">
            {selectedDesign && <span className="w-5" aria-hidden="true" />}
            <ChevronDown
              className={`w-4 h-4 text-[#4B4F56] dark:text-[#A0A6B2] transition-transform duration-150 ${
                open ? 'rotate-180' : ''
              }`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </span>
        </button>

        {/* Quick 1-click clear button (sibling button, never nested inside trigger button) */}
        {selectedDesign && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleSelect('');
            }}
            aria-label={`Clear ${label || 'design'} selection`}
            title="Clear placement"
            className="absolute right-8 top-1/2 -translate-y-1/2 p-1 rounded text-[#6B7280] hover:text-[#DC2626] hover:bg-[#DC2626]/10 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Viewport-Aware Popover Dropdown with Search, Category Pills & Design Thumbnails */}
      <div
        ref={popoverRef}
        id={popoverId}
        {...(supportsNativePopover ? { popover: 'auto' } : {})}
        onKeyDown={handlePanelKeyDown}
        style={supportsNativePopover ? { positionAnchor: anchorCssName } : undefined}
        className={`visual-design-popover ${
          supportsNativePopover ? '' : open ? 'block absolute left-0 right-0 top-full mt-1.5 z-50' : 'hidden'
        } rounded-md border border-[#D4D7D1] dark:border-[#2E3442] bg-white dark:bg-[#14171F] text-black dark:text-[#F5F5F2] shadow-2xl overflow-hidden`}
      >
        {/* Mobile Bottom-Sheet Header Bar (< sm only) */}
        <div className="sm:hidden px-3.5 pt-2.5 pb-2 border-b border-[#EAECE8] dark:border-[#262B36] bg-[#F7F7F5] dark:bg-[#0F1117] flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-[0.06em] text-black dark:text-[#F5F5F2]">
            Pick {label ? label.toLowerCase() : 'embroidery'} design
          </span>
          <button
            type="button"
            onClick={closePicker}
            aria-label="Close design picker"
            className="w-10 h-10 -mr-1 inline-flex items-center justify-center rounded border border-[#D4D7D1] dark:border-[#2D323E] text-black dark:text-[#F5F5F2] cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Top Search & Category Bar */}
        <div className="p-2.5 border-b border-[#EAECE8] dark:border-[#262B36] space-y-2 bg-[#F7F7F5] dark:bg-[#0F1117]">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[#6B7280] dark:text-[#9DA1AA] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setActiveIndex(0);
              }}
              placeholder={`Search ${designs.length} designs by name or ID...`}
              aria-label={`Search ${label || 'embroidery'} designs`}
              className="w-full min-h-[40px] sm:min-h-[34px] pl-8 pr-3 py-1.5 rounded border border-[#D4D7D1] dark:border-[#2D323E] bg-white dark:bg-[#161922] text-sm sm:text-xs text-black dark:text-[#F5F5F2] placeholder:text-[#767B85] focus:border-[#1F4BFF] focus:outline-none"
            />
          </div>

          <div className="flex overflow-x-auto no-scrollbar gap-1.5 pb-0.5">
            {categories.map((cat) => {
              const isCatActive = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategory(cat);
                    setActiveIndex(0);
                  }}
                  className={`min-h-[34px] sm:min-h-[26px] px-2.5 py-1 rounded text-[11px] sm:text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isCatActive
                      ? 'bg-[#1F4BFF] text-white'
                      : 'bg-white dark:bg-[#1B1F2A] border border-[#D4D7D1] dark:border-[#2D323E] text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Visual Option Rows with Thumbnails (rendered lazily only while open) */}
        <div
          role="listbox"
          aria-label={label || 'Select embroidery design'}
          className="max-h-[54dvh] sm:max-h-72 overflow-y-auto divide-y divide-[#F0F1EE] dark:divide-[#20242F] vault-scroll"
        >
          {open && items.map((item, idx) => {
            const isSelected = (value || '') === item.id;
            const isHighlighted = idx === activeIndex;

            if (item.isEmpty) {
              return (
                <button
                  key="__empty__"
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelect('')}
                  className={`w-full px-3 py-2 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#1F4BFF] text-white'
                      : isHighlighted
                      ? 'bg-[#F2F3F0] dark:bg-[#1E2330]'
                      : 'hover:bg-[#F7F7F5] dark:hover:bg-[#1A1E28]'
                  }`}
                >
                  <span
                    className={`w-10 h-10 rounded-xs shrink-0 flex items-center justify-center border border-dashed ${
                      isSelected
                        ? 'border-white/40 bg-white/10 text-white'
                        : 'border-[#C5C9C1] dark:border-[#343A4A] bg-[#F7F7F5] dark:bg-[#1A1E28] text-[#767B85]'
                    }`}
                  >
                    <Ban className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className={`block text-xs ${isSelected ? 'font-bold text-white' : 'font-semibold text-black dark:text-[#F5F5F2]'}`}>
                      {emptyLabel}
                    </span>
                    <span className={`block text-[10px] ${isSelected ? 'text-white/80' : 'text-[#4B4F56] dark:text-[#A0A6B2]'}`}>
                      Leave this placement blank
                    </span>
                  </span>
                  {isSelected && <Check className="w-4 h-4 shrink-0 text-white" strokeWidth={2.25} aria-hidden="true" />}
                </button>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => handleSelect(item.id)}
                className={`w-full px-3 py-2 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#1F4BFF] text-white'
                    : isHighlighted
                    ? 'bg-[#F2F3F0] dark:bg-[#1E2330]'
                    : 'hover:bg-[#F7F7F5] dark:hover:bg-[#1A1E28]'
                }`}
              >
                {/* Small crisp preview image right beside the design name */}
                <span
                  className={`w-10 h-10 rounded-xs shrink-0 flex items-center justify-center p-1 border overflow-hidden ${
                    isSelected
                      ? 'bg-[#0B0C10] border-white/30'
                      : 'bg-[#14171F] border-black/15 dark:border-white/15'
                  }`}
                >
                  <EmbroideryArtwork design={item} withRelief={false} />
                </span>

                <span className="flex-1 min-w-0">
                  <span
                    className={`block text-xs truncate ${
                      isSelected ? 'font-bold text-white' : 'font-semibold text-black dark:text-[#F5F5F2]'
                    }`}
                  >
                    {item.name}
                  </span>
                  <span
                    className={`block text-[10px] truncate tnum ${
                      isSelected ? 'text-white/85' : 'text-[#4B4F56] dark:text-[#A0A6B2]'
                    }`}
                  >
                    {item.category} · {item.id}
                    {item.stitchCount ? ` · ${Number(item.stitchCount).toLocaleString()} stitches` : ''}
                  </span>
                </span>

                {isSelected && <Check className="w-4 h-4 shrink-0 text-white" strokeWidth={2.25} aria-hidden="true" />}
              </button>
            );
          })}

          {filteredDesigns.length === 0 && (
            <div className="px-4 py-6 text-center text-xs text-[#4B4F56] dark:text-[#A0A6B2]">
              No designs match &ldquo;{search}&rdquo;.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
