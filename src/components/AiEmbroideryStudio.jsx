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
import { StudioSlider } from './StudioSlider';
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
      <div className="p-3.5 rounded-xl bg-[#18181B] border border-white/[0.08] text-xs text-[#A1A1AA] leading-relaxed">
        Upload a logo, graphic, or SVG for real AI background removal and stitch digitization (PES,
        DST, JEF, EXP). Bold logos and flat graphics auto-digitize sharpest.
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
          className={`p-5 rounded-xl border border-dashed text-center transition-colors cursor-pointer ${
            dragging
              ? 'border-white bg-white/[0.06]'
              : 'border-white/20 bg-[#18181B]/70 hover:border-white/40'
          }`}
        >
          <Upload className="w-5 h-5 mx-auto text-[#FAFAFA]" strokeWidth={1.75} aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-[#FAFAFA]">
            {design ? `Replace "${design.original_filename}"` : 'Drop or click to upload artwork'}
          </p>
          <p className="text-[11px] text-[#71717A] mt-0.5">
            PNG, JPG, WebP, or SVG up to 10 MB for {currentPlacement.name.toLowerCase()}
          </p>
        </div>
      </div>

      {/* Live Async Job Progress Banner */}
      {busyStage && (
        <div
          role="status"
          aria-live="polite"
          className="p-3 rounded-xl bg-[#18181B] text-[#FAFAFA] text-xs border border-white/[0.1] flex items-center gap-2.5"
        >
          <Loader2 className="w-4 h-4 animate-spin text-[#FAFAFA] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <span className="font-medium block">{busyStage}</span>
            {jobStatus && <span className="font-mono text-[11px] text-[#71717A]">Status: {jobStatus}</span>}
          </div>
        </div>
      )}

      {/* Structured Error Alert */}
      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-950/50 border border-red-500/30 text-xs text-red-200 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Loaded Artwork Controls */}
      {design && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-[#18181B] border border-white/[0.08] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#FAFAFA]">
                {design.quality_report?.suitability_label || 'Artwork analyzed'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#121215] border border-white/[0.08] text-[#FAFAFA] font-mono text-[11px] tnum">
                {design.quality_report?.width_px}x{design.quality_report?.height_px} px
                {design.quality_report?.effective_dpi ? ` · ${design.quality_report.effective_dpi} DPI` : ''}
              </span>
            </div>

            {qualityWarnings.length > 0 && (
              <ul className="space-y-1.5">
                {qualityWarnings.map((w, idx) => (
                  <li
                    key={`${w.code}-${idx}`}
                    className={`text-xs p-2.5 rounded-lg flex items-start gap-2 border ${
                      w.severity === 'warning'
                        ? 'bg-amber-950/35 text-amber-200 border-amber-500/25'
                        : 'bg-[#121215] text-[#A1A1AA] border-white/[0.06]'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{w.message}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div
                  className="inline-flex rounded-full bg-[#121215] border border-white/[0.08] p-0.5 text-[11px] font-medium"
                  role="group"
                  aria-label="Artwork processing stage preview"
                >
                  <button
                    type="button"
                    onClick={() => setCompareView('before')}
                    className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                      compareView === 'before' ? 'bg-white text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    Original
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareView('after')}
                    className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                      compareView === 'after' ? 'bg-white text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    Cutout
                  </button>
                  {design.previews?.stitch_preview && (
                    <button
                      type="button"
                      onClick={() => setCompareView('stitch')}
                      className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                        compareView === 'stitch' ? 'bg-white text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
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
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
                  >
                    <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{showEditTools ? 'Hide cleanup' : 'Cleanup & crop'}</span>
                  </button>
                )}
              </div>

              <div
                className="h-36 rounded-xl border border-white/[0.08] p-3 flex items-center justify-center overflow-hidden"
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

              {showEditTools && !design.is_svg && (
                <div className="mt-3 p-3.5 rounded-xl bg-[#121215] border border-white/[0.08] space-y-3 text-xs text-[#FAFAFA]">
                  <div className="space-y-1.5">
                    <span className="studio-label block">Background removal mode</span>
                    <div
                      className="inline-flex rounded-full border border-white/[0.08] bg-[#18181B] p-0.5 text-[11px] font-medium"
                      role="group"
                      aria-label="Background removal mode"
                    >
                      {[
                        { id: 'auto', label: 'Smart Auto' },
                        { id: 'solid', label: 'Solid BG' },
                        { id: 'ai', label: 'Photo AI' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setBgMode(m.id)}
                          className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                            bgMode === m.id ? 'bg-white text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 text-[#A1A1AA]">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={alphaMatting}
                        onChange={(e) => setAlphaMatting(e.target.checked)}
                        className="accent-white"
                      />
                      <span>Alpha matting</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={edgeCleanup}
                        onChange={(e) => setEdgeCleanup(e.target.checked)}
                        className="accent-white"
                      />
                      <span>Edge cleanup</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={trimMargins}
                        onChange={(e) => setTrimMargins(e.target.checked)}
                        className="accent-white"
                      />
                      <span>Auto-trim</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyStage)}
                      onClick={() => handleRerunBgRemoval(false)}
                      className="studio-cta px-3 py-1.5 rounded-lg font-semibold disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      <span>Re-run cutout</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyStage)}
                      onClick={() => handleRerunBgRemoval(true)}
                      className="px-3 py-1.5 rounded-lg border border-white/[0.12] bg-[#18181B] text-[#FAFAFA] font-medium hover:border-white/30 disabled:opacity-50 cursor-pointer"
                    >
                      Skip BG removal
                    </button>
                  </div>

                  <div className="pt-2.5 border-t border-white/[0.08] space-y-2">
                    <p className="studio-label">Crop margins & contrast</p>
                    <div className="grid grid-cols-2 gap-3">
                      {(['top', 'bottom', 'left', 'right']).map((edge) => (
                        <div key={edge}>
                          <span className="flex justify-between text-[11px] text-[#A1A1AA]">
                            <span>Crop {edge}</span>
                            <span className="font-mono text-[#FAFAFA] tnum">{cropInset[edge]}%</span>
                          </span>
                          <StudioSlider
                            min={0}
                            max={30}
                            value={cropInset[edge]}
                            onChange={(e) =>
                              setCropInset((c) => ({ ...c, [edge]: Number(e.target.value) }))
                            }
                            aria-label={`Crop ${edge}`}
                          />
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="flex justify-between text-[11px] text-[#A1A1AA]">
                          <span>Edge erode</span>
                          <span className="font-mono text-[#FAFAFA] tnum">{cleanupStrength}</span>
                        </span>
                        <StudioSlider
                          min={0}
                          max={3}
                          value={cleanupStrength}
                          onChange={(e) => setCleanupStrength(Number(e.target.value))}
                          aria-label="Edge erode"
                        />
                      </div>
                      <div>
                        <span className="flex justify-between text-[11px] text-[#A1A1AA]">
                          <span>Contrast</span>
                          <span className="font-mono text-[#FAFAFA] tnum">{contrastVal.toFixed(1)}x</span>
                        </span>
                        <StudioSlider
                          min={0.8}
                          max={1.5}
                          step={0.1}
                          value={contrastVal}
                          onChange={(e) => setContrastVal(Number(e.target.value))}
                          aria-label="Contrast"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(busyStage)}
                      onClick={handleApplyArtworkEdits}
                      className="studio-cta px-3 py-1.5 rounded-lg font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      Apply crop & cleanup
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Step C: Size (mm), Max Colors & Engine Controls */}
          <div className="p-3.5 rounded-xl bg-[#18181B] border border-white/[0.08] space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="ai-width-mm" className="studio-label">
                    Width (mm)
                  </label>
                  <span className="font-mono font-semibold text-[#FAFAFA] tnum">
                    {widthMm}×{estimatedHeightMm} mm
                  </span>
                </div>
                <StudioSlider
                  id="ai-width-mm"
                  min={activeHoop.min_width_mm}
                  max={activeHoop.max_width_mm}
                  step={5}
                  value={widthMm}
                  onChange={(e) => setWidthMm(Number(e.target.value))}
                  aria-label="Embroidery width in millimeters"
                />
                <div className="flex justify-between font-mono text-[10px] text-[#71717A] tnum">
                  <span>{activeHoop.min_width_mm} mm</span>
                  <span>Max {activeHoop.max_width_mm} mm</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="ai-max-colors" className="studio-label">
                    Max threads
                  </label>
                  <span className="font-mono font-semibold text-[#FAFAFA] tnum">{maxColors} colors</span>
                </div>
                <StudioSlider
                  id="ai-max-colors"
                  min={2}
                  max={12}
                  step={1}
                  value={maxColors}
                  onChange={(e) => setMaxColors(Number(e.target.value))}
                  aria-label="Maximum thread colors"
                />
                <div className="flex justify-between font-mono text-[10px] text-[#71717A] tnum">
                  <span>2</span>
                  <span>8</span>
                  <span>12</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5">
              <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#121215] p-0.5 text-[11px] font-medium overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setEngineChoice('pro')}
                  className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg cursor-pointer whitespace-nowrap transition-colors ${
                    engineChoice === 'pro' ? 'bg-white text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  Pro Stitch AI
                </button>
                <button
                  type="button"
                  onClick={() => setEngineChoice('lilo')}
                  className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg cursor-pointer whitespace-nowrap transition-colors ${
                    engineChoice === 'lilo' ? 'bg-white text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  Lilo Vector
                </button>
                {inkstitchAvailable && (
                  <button
                    type="button"
                    onClick={() => setEngineChoice('inkstitch')}
                    className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg cursor-pointer whitespace-nowrap transition-colors ${
                      engineChoice === 'inkstitch' ? 'bg-white text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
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
                className="studio-cta w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>{stitchMeta ? 'Re-digitize stitches' : 'Generate stitch preview'}</span>
              </button>
            </div>
          </div>

          {/* Step D: Verified Stitch Report */}
          {stitchMeta && valReport && (
            <div className="p-4 rounded-xl bg-[#18181B] border border-white/[0.12] space-y-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 font-semibold text-[#FAFAFA]">
                  <ShieldCheck
                    className={`w-4 h-4 ${valReport.valid ? 'text-emerald-400' : 'text-red-400'}`}
                    aria-hidden="true"
                  />
                  <span>
                    {valReport.valid
                      ? 'Validated machine files (PES, DST, JEF, EXP)'
                      : 'Validation issues detected'}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#71717A] tnum">
                  {stitchMeta.engine === 'pro'
                    ? 'Pro Stitch AI'
                    : stitchMeta.engine === 'inkstitch'
                    ? 'Ink/Stitch'
                    : 'Lilo Vector'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-[#121215] border border-white/[0.06] font-mono tnum">
                <div>
                  <span className="studio-label text-[9.5px] block">Stitches</span>
                  <span className="font-semibold text-[#FAFAFA] mt-0.5 block">
                    {stitchMeta.stitch_count.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="studio-label text-[9.5px] block">Size</span>
                  <span className="font-semibold text-[#FAFAFA] mt-0.5 block">
                    {stitchMeta.width_mm}×{stitchMeta.height_mm} mm
                  </span>
                </div>
                <div>
                  <span className="studio-label text-[9.5px] block">Threads</span>
                  <span className="font-semibold text-[#FAFAFA] mt-0.5 block">{stitchMeta.thread_count}</span>
                </div>
                <div>
                  <span className="studio-label text-[9.5px] block">Sew time</span>
                  <span className="font-semibold text-[#FAFAFA] mt-0.5 block">~{stitchMeta.estimated_minutes}m</span>
                </div>
              </div>

              {stitchMeta.threads?.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#FAFAFA] inline-flex items-center gap-1.5">
                      <Palette className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                      <span>Thread colors (tap to swap)</span>
                    </span>
                    {Object.keys(threadOverrides).length > 0 && (
                      <button
                        type="button"
                        disabled={Boolean(busyStage)}
                        onClick={() => handleDigitize(threadOverrides)}
                        className="text-[11px] font-medium text-[#FAFAFA] underline cursor-pointer"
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
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer transition-colors ${
                            activePicker
                              ? 'border-white bg-white/10 text-[#FAFAFA]'
                              : 'border-white/[0.08] bg-[#121215] text-[#A1A1AA] hover:border-white/25 hover:text-[#FAFAFA]'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full border border-white/20 shrink-0"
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
                    <div className="p-2.5 rounded-xl bg-[#121215] border border-white/[0.08] space-y-2">
                      <p className="text-[11px] font-medium text-[#FAFAFA]">
                        Pick Brother spool for thread #{pickingThreadIdx + 1}
                      </p>
                      <div className="grid grid-cols-6 sm:grid-cols-10 gap-2 max-h-40 overflow-y-auto pr-1 studio-scroll">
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
                            className="w-8 h-8 sm:w-6 sm:h-6 rounded-full border border-white/20 hover:scale-110 transition-transform cursor-pointer"
                            style={{ backgroundColor: spool.hex }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(() => {
                const customerWarnings = (valReport.warnings || []).filter(
                  (w) => !/^(DST|EXP) files store color-change stops/i.test(String(w)),
                );
                if (customerWarnings.length === 0) return null;
                return (
                  <div className="p-2.5 rounded-xl bg-amber-950/35 border border-amber-500/25 text-amber-200 space-y-1">
                    {customerWarnings.slice(0, 3).map((warn, i) => (
                      <p key={i}>{warn}</p>
                    ))}
                  </div>
                );
              })()}

              {pricing?.breakdown && (
                <div className="pt-2.5 border-t border-white/[0.08] space-y-1">
                  <p className="studio-label mb-1">Live stitch price breakdown</p>
                  {pricing.breakdown.map((row, idx) => (
                    <div key={idx} className="flex justify-between gap-2 text-[#A1A1AA]">
                      <span>{row.label}</span>
                      <span className="font-mono font-semibold text-[#FAFAFA] tnum">
                        {formatNPR(row.amount_npr)}
                      </span>
                    </div>
                  ))}
                  <div className="pt-1.5 mt-1 border-t border-white/[0.08] flex justify-between text-sm font-bold text-[#FAFAFA] font-mono tnum">
                    <span>Estimated total</span>
                    <span>{formatNPR(pricing.total_npr)}</span>
                  </div>
                </div>
              )}

              {valReport.valid && (
                <div className="space-y-2.5">
                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                      design.approved
                        ? 'bg-emerald-950/30 border-emerald-500/40'
                        : 'bg-[#121215] border-white/[0.08] hover:border-white/25'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(design.approved)}
                      onChange={(e) => handleApproveToggle(e.target.checked)}
                      className="mt-0.5 accent-white w-4 h-4 shrink-0"
                    />
                    <span className="leading-snug">
                      <span className="font-semibold text-[#FAFAFA] block">
                        {design.approved ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Stitch simulation approved for production
                          </span>
                        ) : (
                          'Approve this stitch preview before adding to bag'
                        )}
                      </span>
                      <span className="text-[11px] text-[#71717A] block mt-0.5">
                        I confirm the stitch simulation, thread colors, and size ({stitchMeta.width_mm}×
                        {stitchMeta.height_mm} mm) for {currentPlacement.name.toLowerCase()}.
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
                        className="w-full min-h-[38px] px-3 py-2 rounded-xl border border-white/[0.1] bg-[#121215] hover:border-white/25 text-[#FAFAFA] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Bookmark className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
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
