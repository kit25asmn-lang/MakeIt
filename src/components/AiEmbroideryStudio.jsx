import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Upload,
  Sparkles,
  Scissors,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Palette,
  Bookmark,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatNPR } from '../data/garments';
import {
  uploadArtworkFile,
  startBackgroundRemoval,
  editArtwork,
  startDigitization,
  pollJob,
  approveAiDesign,
  fetchThreadPalette,
  estimateDynamicPrice,
} from '../services/embroideryApi';

const DEFAULT_HOOPS = {
  'left-chest': { min_width_mm: 25, max_width_mm: 100, default_width_mm: 85 },
  'center-chest': { min_width_mm: 40, max_width_mm: 220, default_width_mm: 150 },
  'back-print': { min_width_mm: 60, max_width_mm: 280, default_width_mm: 210 },
};

export function AiEmbroideryStudio() {
  const {
    garmentId,
    activeSlot,
    currentPlacement,
    currentColor,
    backendHoops,
    backendTools,
    syncAiDesignToSlot,
    resolveDesign,
    saveStitchToProfile,
    savedStitches,
    setProfileOpen,
    setProfileTab,
    showToast,
  } = useStore();

  const fileInputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  // Live backend design state
  const [design, setDesign] = useState(null);
  const [previewVer, setPreviewVer] = useState(Date.now());
  const [compareView, setCompareView] = useState('after'); // 'before' | 'after' | 'stitch'

  // Async job tracking
  const [busyStage, setBusyStage] = useState('');
  const [jobStatus, setJobStatus] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Background removal refinement options
  const [bgMode, setBgMode] = useState('auto'); // 'auto' | 'solid' | 'ai'
  const [alphaMatting, setAlphaMatting] = useState(false);
  const [edgeCleanup, setEdgeCleanup] = useState(true);
  const [trimMargins, setTrimMargins] = useState(true);

  // Artwork edit & crop options
  const [showEditTools, setShowEditTools] = useState(false);
  const [cropInset, setCropInset] = useState({ top: 0, bottom: 0, left: 0, right: 0 });
  const [cleanupStrength, setCleanupStrength] = useState(0);
  const [contrastVal, setContrastVal] = useState(1.0);

  // Digitization options
  const hoopsMap = backendHoops || DEFAULT_HOOPS;
  const activeHoop = hoopsMap[activeSlot] || DEFAULT_HOOPS['left-chest'];
  const [widthMm, setWidthMm] = useState(activeHoop.default_width_mm);
  const [maxColors, setMaxColors] = useState(8);
  const [engineChoice, setEngineChoice] = useState('pro');
  const inkstitchAvailable = Boolean(backendTools?.inkstitch_bin);

  // If server does not have Ink/Stitch binary (e.g. Linux cloud deployment), keep Pro AI active
  useEffect(() => {
    if (!inkstitchAvailable && engineChoice === 'inkstitch') {
      setEngineChoice('pro');
    }
  }, [inkstitchAvailable, engineChoice]);

  // Real Brother Embroidery thread palette from backend
  const [threadCatalogue, setThreadCatalogue] = useState([]);
  const [threadOverrides, setThreadOverrides] = useState({});
  const [pickingThreadIdx, setPickingThreadIdx] = useState(null);
  const [livePricing, setLivePricing] = useState(null);

  // Keep width_mm clamped to active placement hoop whenever user switches Left/Center/Back
  useEffect(() => {
    setWidthMm((prev) => {
      if (prev < activeHoop.min_width_mm || prev > activeHoop.max_width_mm) {
        return activeHoop.default_width_mm;
      }
      return prev;
    });
  }, [activeHoop.min_width_mm, activeHoop.max_width_mm, activeHoop.default_width_mm]);

  // Load real Brother Embroidery thread catalogue once
  useEffect(() => {
    let active = true;
    fetchThreadPalette()
      .then((res) => {
        if (active && Array.isArray(res?.threads)) {
          setThreadCatalogue(res.threads);
        }
      })
      .catch(() => {
        // Ignore if backend is offline
      });
    return () => {
      active = false;
    };
  }, []);

  // Re-estimate dynamic NPR pricing when user toggles between T-shirt and Hoodie after digitization
  useEffect(() => {
    const meta = design?.stitch_metadata;
    if (!meta || !meta.stitch_count) return;
    let active = true;
    estimateDynamicPrice({
      garment_type: garmentId,
      stitch_count: meta.stitch_count,
      thread_count: meta.thread_count || 1,
      width_mm: meta.width_mm || widthMm,
      height_mm: meta.height_mm || widthMm,
      include_base_garment: true,
    })
      .then((pricing) => {
        if (!active) return;
        setLivePricing(pricing);
        syncAiDesignToSlot({ ...design, pricing }, { targetSlot: activeSlot, version: previewVer });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [garmentId]);

  const aspectRatio = design?.quality_report?.aspect_ratio || 1;
  const estimatedHeightMm = useMemo(() => {
    const h = Math.round((widthMm / Math.max(0.25, aspectRatio)) * 10) / 10;
    return Math.min(activeHoop.max_height_mm, Math.max(15, h));
  }, [widthMm, aspectRatio, activeHoop.max_height_mm]);

  const handleUploadFile = async (file) => {
    if (!file) return;
    setErrorMsg('');
    setBusyStage('Uploading and checking artwork quality...');
    setJobStatus('processing');
    setPickingThreadIdx(null);
    setThreadOverrides({});
    setLivePricing(null);
    setCropInset({ top: 0, bottom: 0, left: 0, right: 0 });

    try {
      const uploadRes = await uploadArtworkFile(file, activeSlot, widthMm);
      const uploaded = uploadRes.design;
      const ver = Date.now();
      setDesign(uploaded);
      setPreviewVer(ver);
      syncAiDesignToSlot(uploaded, { targetSlot: activeSlot, previewStage: 'original', version: ver });

      // Automatically run Smart Hybrid BG removal (solid flood-fill or silueta AI); skip cleanly if SVG or already transparent
      const shouldSkip = Boolean(uploaded.is_svg || uploaded.quality_report?.can_skip_bg_removal);
      setBusyStage(
        shouldSkip
          ? 'Preparing transparent artwork...'
          : 'Removing background (Smart Auto: flood-fill + silueta AI)...',
      );
      const bgStart = await startBackgroundRemoval(uploaded.id, {
        skip: shouldSkip,
        bg_mode: bgMode,
        alpha_matting: alphaMatting,
        edge_cleanup: edgeCleanup,
        trim_margins: trimMargins,
      });

      const finishedJob = await pollJob(bgStart.job.id, (j) => {
        setJobStatus(j.status);
        setBusyStage(j.stage_message);
      });

      const readyDesign = finishedJob.result?.design || uploaded;
      const v2 = Date.now();
      setDesign(readyDesign);
      setPreviewVer(v2);
      setCompareView('after');
      syncAiDesignToSlot(readyDesign, {
        targetSlot: activeSlot,
        previewStage: 'transparent',
        version: v2,
      });
      setBusyStage('');
      setJobStatus('');
      showToast(
        shouldSkip
          ? 'Artwork uploaded. Ready for stitch digitization.'
          : 'Background removed. Review transparent cutout or digitize.',
      );
    } catch (err) {
      setBusyStage('');
      setJobStatus('failed');
      setErrorMsg(err.message || 'Could not process artwork. Ensure the MakeIt backend is running.');
    }
  };

  const handleRerunBgRemoval = async (skipOverride = false) => {
    if (!design) return;
    setErrorMsg('');
    setBusyStage(skipOverride ? 'Keeping original transparency...' : 'Re-running background removal...');
    setJobStatus('processing');
    try {
      const start = await startBackgroundRemoval(design.id, {
        skip: skipOverride,
        bg_mode: bgMode,
        alpha_matting: alphaMatting,
        edge_cleanup: edgeCleanup,
        trim_margins: trimMargins,
      });
      const finished = await pollJob(start.job.id, (j) => {
        setJobStatus(j.status);
        setBusyStage(j.stage_message);
      });
      const updated = finished.result?.design;
      if (updated) {
        const v = Date.now();
        setDesign(updated);
        setPreviewVer(v);
        setCompareView('after');
        syncAiDesignToSlot(updated, {
          targetSlot: activeSlot,
          previewStage: 'transparent',
          version: v,
        });
      }
      setBusyStage('');
      setJobStatus('');
    } catch (err) {
      setBusyStage('');
      setJobStatus('failed');
      setErrorMsg(err.message || 'Background removal failed.');
    }
  };

  const handleApplyArtworkEdits = async () => {
    if (!design || design.is_svg) return;
    setErrorMsg('');
    setBusyStage('Applying crop and edge cleanup...');
    setJobStatus('processing');
    try {
      const x = cropInset.left / 100;
      const y = cropInset.top / 100;
      const w = Math.max(0.1, 1 - (cropInset.left + cropInset.right) / 100);
      const h = Math.max(0.1, 1 - (cropInset.top + cropInset.bottom) / 100);
      const res = await editArtwork(design.id, {
        crop: { x, y, w, h },
        trim_margins: trimMargins,
        edge_cleanup_strength: cleanupStrength,
        contrast: contrastVal,
      });
      const v = Date.now();
      setDesign(res.design);
      setPreviewVer(v);
      setCompareView('after');
      syncAiDesignToSlot(res.design, {
        targetSlot: activeSlot,
        previewStage: 'transparent',
        version: v,
      });
      setBusyStage('');
      setJobStatus('');
      showToast('Updated cropped artwork preview');
    } catch (err) {
      setBusyStage('');
      setJobStatus('failed');
      setErrorMsg(err.message || 'Could not apply artwork edits.');
    }
  };

  const handleDigitize = async (overridesArg = null) => {
    if (!design) return;
    setErrorMsg('');
    setBusyStage('Queueing stitch digitization...');
    setJobStatus('queued');
    const activeOverrides = overridesArg ?? threadOverrides;

    try {
      const start = await startDigitization(design.id, {
        placement: activeSlot,
        width_mm: widthMm,
        height_mm: activeHoop.max_height_mm,
        max_colors: maxColors,
        engine: engineChoice,
        garment_type: garmentId,
        thread_overrides: activeOverrides,
        formats: ['pes', 'dst', 'jef', 'exp'],
      });

      const finished = await pollJob(start.job.id, (j) => {
        setJobStatus(j.status);
        setBusyStage(j.stage_message);
      });

      const digitized = finished.result?.design;
      if (digitized) {
        const v = Date.now();
        setDesign(digitized);
        setLivePricing(digitized.pricing || null);
        setPreviewVer(v);
        setCompareView('stitch');
        setPickingThreadIdx(null);
        syncAiDesignToSlot(digitized, {
          targetSlot: activeSlot,
          previewStage: 'stitch',
          version: v,
        });
        showToast(
          `Validated ${digitized.stitch_metadata?.stitch_count?.toLocaleString() || ''} stitches. Review and approve below.`,
        );
      }
      setBusyStage('');
      setJobStatus('');
    } catch (err) {
      if (err.job?.result?.design) {
        setDesign(err.job.result.design);
      }
      setBusyStage('');
      setJobStatus('failed');
      setErrorMsg(err.message || 'Digitization failed.');
    }
  };

  const handleApproveToggle = async (checked) => {
    if (!design) return;
    if (!checked) {
      const unapproved = { ...design, approved: false, approved_at: null };
      setDesign(unapproved);
      syncAiDesignToSlot(unapproved, {
        targetSlot: activeSlot,
        previewStage: 'stitch',
        version: previewVer,
      });
      return;
    }

    setErrorMsg('');
    try {
      const res = await approveAiDesign(design.id);
      setDesign(res.design);
      syncAiDesignToSlot(res.design, {
        targetSlot: activeSlot,
        previewStage: 'stitch',
        version: previewVer,
      });
      showToast('Stitch preview approved. Ready to add to bag.');
    } catch (err) {
      setErrorMsg(err.message || 'Could not approve design.');
    }
  };

  const qualityWarnings = design?.quality_report?.warnings || [];
  const stitchMeta = design?.stitch_metadata;
  const valReport = design?.validation_report;
  const pricing = livePricing || design?.pricing;

  const currentCompareImageUrl = useMemo(() => {
    if (!design?.previews) return null;
    if (compareView === 'before') return `${design.previews.original}?v=${previewVer}`;
    if (compareView === 'stitch' && design.previews.stitch_preview) {
      return `${design.previews.stitch_preview}?v=${previewVer}`;
    }
    const cleanUrl = design.previews.edited || design.previews.transparent || design.previews.original;
    return cleanUrl ? `${cleanUrl}?v=${previewVer}` : null;
  }, [design, compareView, previewVer]);

  return (
    <div className="space-y-4">
      {/* Honest Capability Note */}
      <div className="p-3 rounded bg-[#EAECE8] dark:bg-[#14161B] border border-[#D4D7D1] dark:border-[#282C36] text-xs text-[#4B4F56] dark:text-[#A0A6B2] leading-relaxed">
        Upload a logo, graphic, or SVG for real AI background removal and stitch digitization (PES,
        DST, JEF, EXP). Bold logos, text, and flat graphics auto-digitize sharpest; complex
        photographs and smooth gradients are color-reduced and may benefit from studio digitizer
        review before production.
      </div>

      {/* Step A: Upload Dropzone */}
      <div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
          onChange={(e) => {
            handleUploadFile(e.target.files?.[0]);
            e.target.value = '';
          }}
          className="sr-only"
          aria-label="Upload artwork for AI embroidery digitization"
        />
        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleUploadFile(e.dataTransfer.files?.[0]);
          }}
          className={`p-4 rounded-md border-2 border-dashed text-center transition-colors cursor-pointer ${
            dragging
              ? 'border-[#1F4BFF] bg-[#1F4BFF]/5 dark:bg-[#1F4BFF]/15'
              : 'border-[#C5C9C1] dark:border-[#2E3442] bg-white dark:bg-[#191C23] hover:border-black dark:hover:border-[#F5F6F3]'
          }`}
        >
          <Upload className="w-5 h-5 mx-auto text-[#1F4BFF] dark:text-[#608CFF]" aria-hidden="true" />
          <p className="mt-1.5 text-sm font-semibold text-black dark:text-[#F5F6F3]">
            {design ? `Replace "${design.original_filename}"` : 'Drop or click to upload artwork'}
          </p>
          <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2] mt-0.5">
            PNG, JPG, WebP, or SVG up to 10 MB for {currentPlacement.name.toLowerCase()}
          </p>
        </div>
      </div>

      {/* Live Async Job Progress Banner */}
      {busyStage && (
        <div
          role="status"
          aria-live="polite"
          className="p-3 rounded bg-black dark:bg-[#191C23] text-white text-xs border border-transparent dark:border-[#2D323E] flex items-center gap-2.5"
        >
          <Loader2 className="w-4 h-4 animate-spin text-[#93B4FF] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <span className="font-semibold block">{busyStage}</span>
            {jobStatus && <span className="text-white/70">Status: {jobStatus}</span>}
          </div>
        </div>
      )}

      {/* Structured Error Alert */}
      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded bg-[#FEF2F2] dark:bg-[#3B181B] border border-[#FECACA] dark:border-[#7F1D1D] text-xs text-[#991B1B] dark:text-[#FCA5A5] flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Loaded Artwork Controls */}
      {design && (
        <div className="space-y-4">
          {/* Quality & Suitability Summary */}
          <div className="p-3.5 rounded-md bg-white dark:bg-[#191C23] border border-[#D4D7D1] dark:border-[#282C36] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-black dark:text-[#F5F6F3]">
                {design.quality_report?.suitability_label || 'Artwork analyzed'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#EAECE8] dark:bg-[#232732] text-black dark:text-[#F5F6F3] font-semibold tnum">
                {design.quality_report?.width_px} x {design.quality_report?.height_px} px
                {design.quality_report?.effective_dpi ? ` (${design.quality_report.effective_dpi} DPI)` : ''}
              </span>
            </div>

            {qualityWarnings.length > 0 && (
              <ul className="space-y-1.5">
                {qualityWarnings.map((w, idx) => (
                  <li
                    key={`${w.code}-${idx}`}
                    className={`text-xs p-2 rounded flex items-start gap-2 ${
                      w.severity === 'warning'
                        ? 'bg-[#FFFBEB] dark:bg-[#342812] text-[#92400E] dark:text-[#FCD34D] border border-[#FDE68A] dark:border-[#78571A]'
                        : 'bg-[#F7F7F5] dark:bg-[#14161B] text-[#4B4F56] dark:text-[#A0A6B2] border border-[#EAECE8] dark:border-[#282C36]'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{w.message}</span>
                  </li>
                ))}
              </ul>
            )}

            {/* Before / After Background Removal + Stitch Simulation Preview Card */}
            <div className="pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div
                  className="inline-flex rounded bg-[#EAECE8] dark:bg-[#12141A] p-0.5 text-[11px] font-semibold"
                  role="group"
                  aria-label="Artwork processing stage preview"
                >
                  <button
                    type="button"
                    onClick={() => setCompareView('before')}
                    className={`min-h-[38px] sm:min-h-[30px] px-3 py-1 rounded-xs cursor-pointer ${
                      compareView === 'before'
                        ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                        : 'text-[#4B4F56] dark:text-[#A0A6B2]'
                    }`}
                  >
                    Original
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareView('after')}
                    className={`min-h-[38px] sm:min-h-[30px] px-3 py-1 rounded-xs cursor-pointer ${
                      compareView === 'after'
                        ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                        : 'text-[#4B4F56] dark:text-[#A0A6B2]'
                    }`}
                  >
                    Transparent PNG
                  </button>
                  {design.previews?.stitch_preview && (
                    <button
                      type="button"
                      onClick={() => setCompareView('stitch')}
                      className={`min-h-[38px] sm:min-h-[30px] px-3 py-1 rounded-xs cursor-pointer ${
                        compareView === 'stitch'
                          ? 'bg-[#1F4BFF] text-white'
                          : 'text-[#4B4F56] dark:text-[#A0A6B2]'
                      }`}
                    >
                      Stitch sim
                    </button>
                  )}
                </div>

                {!design.is_svg && (
                  <button
                    type="button"
                    onClick={() => setShowEditTools((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F4BFF] dark:text-[#608CFF] hover:underline cursor-pointer"
                  >
                    <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{showEditTools ? 'Hide cleanup & crop' : 'Cleanup & crop'}</span>
                  </button>
                )}
              </div>

              {/* Preview Box matched to current garment shade */}
              <div
                className="h-36 rounded border border-[#D4D7D1] dark:border-[#2D323E] p-3 flex items-center justify-center overflow-hidden"
                style={{ backgroundColor: currentColor.hex }}
              >
                {currentCompareImageUrl && (
                  <img
                    src={currentCompareImageUrl}
                    alt={`${compareView} artwork preview`}
                    className="max-h-full max-w-full object-contain embroidery-relief"
                  />
                )}
              </div>

              {/* Background Removal Refinement & Crop Panel */}
              {showEditTools && !design.is_svg && (
                <div className="mt-3 p-3 rounded bg-[#F7F7F5] dark:bg-[#12141A] border border-[#D4D7D1] dark:border-[#282C36] space-y-3 text-xs text-black dark:text-[#F5F6F3]">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-[#4B4F56] dark:text-[#A0A6B2] block">
                      Background removal mode
                    </span>
                    <div
                      className="inline-flex border border-[#DFDFDC] dark:border-[#242730] bg-white dark:bg-[#191C23] text-[11px] font-semibold"
                      role="group"
                      aria-label="Background removal mode"
                    >
                      {[
                        { id: 'auto', label: 'Smart Auto' },
                        { id: 'solid', label: 'Solid BG' },
                        { id: 'ai', label: 'Photo AI (silueta)' },
                      ].map((m, idx) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setBgMode(m.id)}
                          className={`px-2.5 py-1 cursor-pointer ${
                            idx > 0 ? 'border-l border-[#DFDFDC] dark:border-[#242730]' : ''
                          } ${
                            bgMode === m.id
                              ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                              : 'text-[#52565E] dark:text-[#9DA1AA]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={alphaMatting}
                        onChange={(e) => setAlphaMatting(e.target.checked)}
                        className="accent-[#1F4BFF]"
                      />
                      <span>Alpha matting</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={edgeCleanup}
                        onChange={(e) => setEdgeCleanup(e.target.checked)}
                        className="accent-[#1F4BFF]"
                      />
                      <span>Edge halo cleanup</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={trimMargins}
                        onChange={(e) => setTrimMargins(e.target.checked)}
                        className="accent-[#1F4BFF]"
                      />
                      <span>Auto-trim padding</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyStage)}
                      onClick={() => handleRerunBgRemoval(false)}
                      className="px-3 py-1.5 rounded bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] font-semibold hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-white disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      <span>Re-run BG cutout</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyStage)}
                      onClick={() => handleRerunBgRemoval(true)}
                      className="px-3 py-1.5 rounded border border-[#D4D7D1] dark:border-[#2D323E] bg-white dark:bg-[#191C23] text-black dark:text-[#F5F6F3] font-semibold hover:border-black dark:hover:border-[#F5F6F3] disabled:opacity-50 cursor-pointer"
                    >
                      Skip bg removal
                    </button>
                  </div>

                  <div className="pt-2 border-t border-[#D4D7D1] dark:border-[#282C36] space-y-2">
                    <p className="font-semibold text-black dark:text-[#F5F6F3]">Crop margins & artwork contrast</p>
                    <div className="grid grid-cols-2 gap-2">
                      {(['top', 'bottom', 'left', 'right']).map((edge) => (
                        <label key={edge} className="block">
                          <span className="flex justify-between text-[11px] text-[#4B4F56] dark:text-[#A0A6B2]">
                            <span>Crop {edge}</span>
                            <span className="tnum">{cropInset[edge]}%</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={30}
                            value={cropInset[edge]}
                            onChange={(e) =>
                              setCropInset((c) => ({ ...c, [edge]: Number(e.target.value) }))
                            }
                            className="w-full accent-[#1F4BFF]"
                          />
                        </label>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="flex justify-between text-[11px] text-[#4B4F56] dark:text-[#A0A6B2]">
                          <span>Edge erode</span>
                          <span className="tnum">{cleanupStrength}</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={3}
                          value={cleanupStrength}
                          onChange={(e) => setCleanupStrength(Number(e.target.value))}
                          className="w-full accent-[#1F4BFF]"
                        />
                      </label>
                      <label className="block">
                        <span className="flex justify-between text-[11px] text-[#4B4F56] dark:text-[#A0A6B2]">
                          <span>Contrast</span>
                          <span className="tnum">{contrastVal.toFixed(1)}x</span>
                        </span>
                        <input
                          type="range"
                          min={0.8}
                          max={1.5}
                          step={0.1}
                          value={contrastVal}
                          onChange={(e) => setContrastVal(Number(e.target.value))}
                          className="w-full accent-[#1F4BFF]"
                        />
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(busyStage)}
                      onClick={handleApplyArtworkEdits}
                      className="px-3 py-1.5 rounded bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] font-semibold hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-white disabled:opacity-50 cursor-pointer"
                    >
                      Apply crop & cleanup
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Step C: Size (mm), Max Colors & Engine Controls */}
          <div className="p-3.5 rounded-md bg-white dark:bg-[#191C23] border border-[#D4D7D1] dark:border-[#282C36] space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="ai-width-mm" className="font-semibold text-black dark:text-[#F5F6F3]">
                    Width (mm)
                  </label>
                  <span className="font-bold text-[#1F4BFF] dark:text-[#608CFF] tnum">
                    {widthMm} x {estimatedHeightMm} mm
                  </span>
                </div>
                <input
                  id="ai-width-mm"
                  type="range"
                  min={activeHoop.min_width_mm}
                  max={activeHoop.max_width_mm}
                  step={5}
                  value={widthMm}
                  onChange={(e) => setWidthMm(Number(e.target.value))}
                  className="fit-slider"
                />
                <div className="flex justify-between text-[10px] text-[#4B4F56] dark:text-[#A0A6B2] tnum">
                  <span>{activeHoop.min_width_mm} mm</span>
                  <span>Hoop max {activeHoop.max_width_mm} mm</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="ai-max-colors" className="font-semibold text-black dark:text-[#F5F6F3]">
                    Max threads
                  </label>
                  <span className="font-bold text-black dark:text-[#F5F6F3] tnum">{maxColors} colors</span>
                </div>
                <input
                  id="ai-max-colors"
                  type="range"
                  min={2}
                  max={12}
                  step={1}
                  value={maxColors}
                  onChange={(e) => setMaxColors(Number(e.target.value))}
                  className="fit-slider"
                />
                <div className="flex justify-between text-[10px] text-[#4B4F56] dark:text-[#A0A6B2] tnum">
                  <span>2</span>
                  <span>8</span>
                  <span>12</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5">
              <div className="inline-flex border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] text-[11px] font-semibold overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setEngineChoice('pro')}
                  className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-[34px] px-3 py-1.5 cursor-pointer whitespace-nowrap ${
                    engineChoice === 'pro'
                      ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                      : 'text-[#52565E] dark:text-[#9DA1AA]'
                  }`}
                >
                  Pro Stitch AI
                </button>
                <button
                  type="button"
                  onClick={() => setEngineChoice('lilo')}
                  className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-[34px] px-3 py-1.5 cursor-pointer whitespace-nowrap border-l border-[#DFDFDC] dark:border-[#242730] ${
                    engineChoice === 'lilo'
                      ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                      : 'text-[#52565E] dark:text-[#9DA1AA]'
                  }`}
                >
                  Lilo Vector
                </button>
                {inkstitchAvailable && (
                  <button
                    type="button"
                    onClick={() => setEngineChoice('inkstitch')}
                    className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-[34px] px-3 py-1.5 cursor-pointer whitespace-nowrap border-l border-[#DFDFDC] dark:border-[#242730] ${
                      engineChoice === 'inkstitch'
                        ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                        : 'text-[#52565E] dark:text-[#9DA1AA]'
                    }`}
                  >
                    Ink/Stitch
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={Boolean(busyStage)}
                onClick={() => handleDigitize()}
                className="btn-press w-full sm:w-auto min-h-[44px] px-4 py-2.5 bg-[#1F4BFF] text-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.06em] hover:bg-[#1438CC] disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>{stitchMeta ? 'Re-digitize stitches' : 'Generate stitch preview'}</span>
              </button>
            </div>
          </div>

          {/* Step D: Verified Stitch Report, Thread Palette Customizer, Itemized NPR Pricing & Approval */}
          {stitchMeta && valReport && (
            <div className="p-4 rounded-md bg-white dark:bg-[#191C23] border border-black dark:border-[#3A4154] space-y-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 font-bold text-black dark:text-[#F5F6F3]">
                  <ShieldCheck
                    className={`w-4 h-4 ${
                      valReport.valid ? 'text-[#0D7A4F] dark:text-[#10B981]' : 'text-[#DC2626]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {valReport.valid
                      ? 'Validated machine files (PES, DST, JEF, EXP)'
                      : 'Validation issues detected'}
                  </span>
                </div>
                <span className="text-[11px] text-[#4B4F56] dark:text-[#A0A6B2] tnum">
                  Engine:{' '}
                  {stitchMeta.engine === 'pro'
                    ? 'Pro Stitch AI'
                    : stitchMeta.engine === 'inkstitch'
                    ? 'Ink/Stitch'
                    : 'Lilo Vector'}
                </span>
              </div>

              {/* Verified Production Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded bg-[#F7F7F5] dark:bg-[#12141A] border border-[#EAECE8] dark:border-[#282C36] tnum">
                <div>
                  <span className="text-[10px] text-[#4B4F56] dark:text-[#A0A6B2] block">Stitches</span>
                  <span className="font-bold text-black dark:text-[#F5F6F3]">
                    {stitchMeta.stitch_count.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[#4B4F56] dark:text-[#A0A6B2] block">Size</span>
                  <span className="font-bold text-black dark:text-[#F5F6F3]">
                    {stitchMeta.width_mm}x{stitchMeta.height_mm} mm
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[#4B4F56] dark:text-[#A0A6B2] block">Threads</span>
                  <span className="font-bold text-black dark:text-[#F5F6F3]">{stitchMeta.thread_count}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[#4B4F56] dark:text-[#A0A6B2] block">Sew time</span>
                  <span className="font-bold text-black dark:text-[#F5F6F3]">~{stitchMeta.estimated_minutes}m</span>
                </div>
              </div>

              {/* Real Thread Spool Customizer (Brother Embroidery Palette) */}
              {stitchMeta.threads?.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-black dark:text-[#F5F6F3] inline-flex items-center gap-1">
                      <Palette className="w-3.5 h-3.5 text-[#1F4BFF] dark:text-[#608CFF]" aria-hidden="true" />
                      <span>Thread colors (tap to swap spool)</span>
                    </span>
                    {Object.keys(threadOverrides).length > 0 && (
                      <button
                        type="button"
                        disabled={Boolean(busyStage)}
                        onClick={() => handleDigitize(threadOverrides)}
                        className="text-[11px] font-semibold text-[#1F4BFF] dark:text-[#608CFF] hover:underline cursor-pointer"
                      >
                        Apply color changes
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {stitchMeta.threads.map((t, idx) => {
                      const override = threadOverrides[String(idx)];
                      const displayHex = override?.hex || t.hex;
                      const displayName = override?.name || t.name;
                      const activePicker = pickingThreadIdx === idx;
                      return (
                        <button
                          key={`${t.code}-${idx}`}
                          type="button"
                          onClick={() => setPickingThreadIdx(activePicker ? null : idx)}
                          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-[11px] font-medium cursor-pointer ${
                            activePicker
                              ? 'border-[#1F4BFF] bg-[#1F4BFF]/10 dark:bg-[#1F4BFF]/20 text-black dark:text-[#F5F6F3]'
                              : 'border-[#D4D7D1] dark:border-[#2D323E] bg-[#F7F7F5] dark:bg-[#12141A] text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3]'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/25 dark:border-white/25 shrink-0"
                            style={{ backgroundColor: displayHex }}
                          />
                          <span className="truncate max-w-[110px]">
                            {displayName} ({override?.code || t.code})
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {pickingThreadIdx !== null && threadCatalogue.length > 0 && (
                    <div className="p-2.5 rounded bg-[#F7F7F5] dark:bg-[#12141A] border border-[#D4D7D1] dark:border-[#282C36] space-y-2">
                      <p className="text-[11px] font-semibold text-black dark:text-[#F5F6F3]">
                        Pick Brother Embroidery spool for thread #{pickingThreadIdx + 1}
                      </p>
                      <div className="grid grid-cols-6 sm:grid-cols-10 gap-2 max-h-40 overflow-y-auto pr-1 vault-scroll">
                        {threadCatalogue.map((spool) => (
                          <button
                            key={spool.code}
                            type="button"
                            title={`${spool.name} (${spool.code})`}
                            onClick={() => {
                              const next = {
                                ...threadOverrides,
                                [String(pickingThreadIdx)]: {
                                  hex: spool.hex,
                                  code: spool.code,
                                  name: spool.name,
                                },
                              };
                              setThreadOverrides(next);
                              setPickingThreadIdx(null);
                              if (engineChoice === 'pro' || engineChoice === 'lilo') {
                                handleDigitize(next);
                              }
                            }}
                            className="w-9 h-9 sm:w-6 sm:h-6 rounded-full border border-black/25 dark:border-white/25 hover:scale-110 transition-transform cursor-pointer"
                            style={{ backgroundColor: spool.hex }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Customer-Relevant Validation Warnings (hoop, density, long stitches) */}
              {(() => {
                const customerWarnings = (valReport.warnings || []).filter(
                  (w) => !/^(DST|EXP) files store color-change stops/i.test(String(w)),
                );
                if (customerWarnings.length === 0) return null;
                return (
                  <div className="p-2.5 rounded bg-[#FFFBEB] dark:bg-[#342812] border border-[#FDE68A] dark:border-[#78571A] text-[#92400E] dark:text-[#FCD34D] space-y-1">
                    {customerWarnings.slice(0, 3).map((warn, i) => (
                      <p key={i}>{warn}</p>
                    ))}
                  </div>
                );
              })()}

              {/* Live Dynamic Itemized NPR Pricing Breakdown */}
              {pricing?.breakdown && (
                <div className="pt-2.5 border-t border-[#EAECE8] dark:border-[#282C36] space-y-1">
                  <p className="font-semibold text-black dark:text-[#F5F6F3]">Live stitch price breakdown</p>
                  {pricing.breakdown.map((row, idx) => (
                    <div key={idx} className="flex justify-between gap-2 text-[#4B4F56] dark:text-[#A0A6B2]">
                      <span>{row.label}</span>
                      <span className="font-semibold text-black dark:text-[#F5F6F3] tnum">
                        {formatNPR(row.amount_npr)}
                      </span>
                    </div>
                  ))}
                  <div className="pt-1.5 mt-1 border-t border-[#EAECE8] dark:border-[#282C36] flex justify-between text-sm font-bold text-black dark:text-[#F5F6F3] tnum">
                    <span>Estimated total</span>
                    <span>{formatNPR(pricing.total_npr)}</span>
                  </div>
                </div>
              )}

              {/* Explicit Customer Production Approval Gate */}
              {valReport.valid && (
                <div className="space-y-2.5">
                  <label
                    className={`flex items-start gap-2.5 p-3 rounded border cursor-pointer transition-colors ${
                      design.approved
                        ? 'bg-[#0D7A4F]/10 dark:bg-[#10B981]/15 border-[#0D7A4F] dark:border-[#10B981]'
                        : 'bg-[#F7F7F5] dark:bg-[#12141A] border-[#D4D7D1] dark:border-[#2D323E] hover:border-black dark:hover:border-[#F5F6F3]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(design.approved)}
                      onChange={(e) => handleApproveToggle(e.target.checked)}
                      className="mt-0.5 accent-[#0D7A4F] w-4 h-4 shrink-0"
                    />
                    <span className="leading-snug">
                      <span className="font-bold text-black dark:text-[#F5F6F3] block">
                        {design.approved ? (
                          <span className="inline-flex items-center gap-1 text-[#0D7A4F] dark:text-[#10B981]">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Stitch simulation approved for production
                          </span>
                        ) : (
                          'Approve this stitch preview before adding to bag'
                        )}
                      </span>
                      <span className="text-[11px] text-[#4B4F56] dark:text-[#A0A6B2] block mt-0.5">
                        I confirm the stitch simulation, thread colors, and physical size (
                        {stitchMeta.width_mm} x {stitchMeta.height_mm} mm) for {currentPlacement.name.toLowerCase()}.
                      </span>
                    </span>
                  </label>

                  {(() => {
                    const isAlreadySaved = savedStitches.some((s) => s.id === design.id);
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          if (isAlreadySaved) {
                            setProfileTab('stitches');
                            setProfileOpen(true);
                          } else {
                            const mapped = resolveDesign(design.id) || syncAiDesignToSlot(design, {
                              targetSlot: activeSlot,
                              previewStage: 'stitch',
                              version: previewVer,
                            });
                            if (mapped) saveStitchToProfile(mapped);
                          }
                        }}
                        className="w-full min-h-[38px] px-3 py-2 border border-[#D4D7D1] dark:border-[#2D323E] bg-[#F7F7F5] dark:bg-[#12141A] hover:border-black dark:hover:border-[#F5F6F3] text-black dark:text-[#F5F6F3] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Bookmark className="w-3.5 h-3.5 text-[#1F4BFF] dark:text-[#608CFF]" aria-hidden="true" />
                        <span>
                          {isAlreadySaved
                            ? 'Saved in your profile stitches (view)'
                            : 'Save stitch to profile for reuse'}
                        </span>
                      </button>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
