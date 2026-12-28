import { useState, useEffect, useRef } from 'react';
import {
  X,
  User,
  Mail,
  Bookmark,
  Trash2,
  ShoppingBag,
  SlidersHorizontal,
  Box,
  Sparkles,
  LogOut,
  Check,
  Package,
  RefreshCw,
  Pencil,
  Upload,
  Loader2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { SIZES, getColorById, formatNPR } from '../data/garments';
import {
  uploadArtworkFile,
  startBackgroundRemoval,
  pollJob,
} from '../services/embroideryApi';
import { PLACEMENT_LAYOUT } from './GarmentPreview';
import { EmbroideryArtwork } from './EmbroideryArtwork';

function SavedBuildThumbnail({ build, resolveDesign }) {
  const color = getColorById(build.colorId || 'black');
  const layoutMap = PLACEMENT_LAYOUT[build.garmentId] || PLACEMENT_LAYOUT.hoodie;
  const snaps = build.aiDesignSnapshots || {};
  const hasFront = Boolean(build.slotDesigns?.['left-chest'] || build.slotDesigns?.['center-chest']);
  const side = !hasFront && build.slotDesigns?.['back-print'] ? 'back' : 'front';
  const photoSrc = `/garments/${build.garmentId || 'hoodie'}-${side}-${color.id}.webp`;

  const visibleSlots = ['left-chest', 'center-chest', 'back-print']
    .map((slotId) => {
      const dId = build.slotDesigns?.[slotId];
      if (!dId) return null;
      const box = layoutMap[slotId];
      const design = snaps[dId] || resolveDesign(dId);
      if (!box || !design || box.view !== side) return null;
      return { slotId, box, design };
    })
    .filter(Boolean);

  return (
    <div className="relative w-16 h-16 rounded-xl shrink-0 bg-[#18181B] border border-white/[0.08] p-1 flex items-center justify-center overflow-hidden">
      <div className="relative w-full h-full">
        <img
          src={photoSrc}
          alt={build.name}
          className="w-full h-full object-contain"
          draggable="false"
        />
        {visibleSlots.map(({ slotId, box, design }) => (
          <div
            key={slotId}
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            style={{
              top: box.top,
              left: box.left,
              width: box.width,
              aspectRatio: '1 / 1',
            }}
          >
            <EmbroideryArtwork
              design={design}
              onLightFabric={!color.isDark}
              withRelief={false}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function UserProfileDrawer() {
  const {
    userEmail,
    profileOpen,
    setProfileOpen,
    profileTab,
    setProfileTab,
    profileName,
    savedBuilds,
    savedStitches,
    profileSyncing,
    saveCurrentBuildToProfile,
    loadSavedBuild,
    deleteSavedBuild,
    renameSavedBuild,
    addSavedBuildToCart,
    saveStitchToProfile,
    removeSavedStitch,
    applySavedStitchToActiveSlot,
    updateProfileMeta,
    setEmailModalOpen,
    signOutEmail,
    size,
    activeSlot,
    syncAiDesignToSlot,
    liveGarments,
    currentPlacement,
    resolveDesign,
    orders,
    trackedOrders,
    setOrderTrackerOpen,
    showToast,
  } = useStore();

  const dialogRef = useRef(null);
  const stitchFileRef = useRef(null);
  const [nameInput, setNameInput] = useState(profileName || '');
  const [sizePref, setSizePref] = useState(size || 'L');
  const [newBuildName, setNewBuildName] = useState('');
  const [editingBuildId, setEditingBuildId] = useState(null);
  const [editingBuildName, setEditingBuildName] = useState('');
  const [uploadingStitch, setUploadingStitch] = useState(false);
  const [uploadStageText, setUploadStageText] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (profileOpen) {
      setNameInput(profileName || '');
      setSizePref(size || 'L');
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [profileOpen, profileName, size]);

  const handleClose = () => setProfileOpen(false);

  const handleSaveBuildQuick = (e) => {
    e.preventDefault();
    saveCurrentBuildToProfile(newBuildName);
    setNewBuildName('');
  };

  const handleSaveProfileMeta = (e) => {
    e.preventDefault();
    updateProfileMeta({ displayName: nameInput, preferredSize: sizePref });
  };

  const handleUploadStitchToProfile = async (file) => {
    if (!file || uploadingStitch) return;
    setUploadingStitch(true);
    setUploadStageText('Uploading design...');
    try {
      const up = await uploadArtworkFile(file, activeSlot || 'left-chest', 120);
      const uploaded = up?.design;
      if (!uploaded) throw new Error('Upload failed.');
      const shouldSkip = Boolean(
        uploaded.is_svg || uploaded.quality_report?.can_skip_bg_removal,
      );
      setUploadStageText(
        shouldSkip ? 'Preparing design...' : 'Removing background for clean reuse...',
      );
      const bgStart = await startBackgroundRemoval(uploaded.id, {
        skip: shouldSkip,
        bg_mode: 'auto',
        edge_cleanup: true,
        trim_margins: true,
      });
      const finished = await pollJob(bgStart.job.id, (j) => {
        if (j?.stage_message) setUploadStageText(j.stage_message);
      });
      const readyDesign = finished?.result?.design || uploaded;
      const mapped = syncAiDesignToSlot(readyDesign, {
        targetSlot: activeSlot || 'left-chest',
        previewStage: 'transparent',
        version: Date.now(),
      });
      if (mapped) {
        saveStitchToProfile(mapped);
      }
    } catch (err) {
      showToast(err?.message || 'Could not upload design to profile.');
    } finally {
      setUploadingStitch(false);
      setUploadStageText('');
    }
  };

  const totalOrdersCount = trackedOrders.length || orders.length;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="user-profile-heading"
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
      className="makeit-dialog justify-end"
    >
      {profileOpen && (
        <div className="dialog-sheet-right w-full max-w-lg h-[100dvh] bg-[#121215]/94 backdrop-blur-2xl text-[#FAFAFA] border-l border-white/[0.08] flex flex-col overflow-hidden">
          <div className="px-5 h-16 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <User className="w-4 h-4 text-[#A1A1AA] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <h1 id="user-profile-heading" className="text-base font-semibold tracking-[-0.02em] truncate">
                Studio Profile
              </h1>
              {profileSyncing && (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#71717A] shrink-0" aria-hidden="true" />
              )}
            </div>
            <button
              type="button"
              autoFocus
              onClick={handleClose}
              aria-label="Close user profile"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/25 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <div className="px-5 py-4 border-b border-white/[0.08] shrink-0">
            {userEmail ? (
              <form onSubmit={handleSaveProfileMeta} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="inline-flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                    <span className="font-medium text-[#FAFAFA] truncate">{userEmail}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        handleClose();
                        setEmailModalOpen(true);
                      }}
                      className="text-[11px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      onClick={signOutEmail}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#71717A] hover:text-[#FAFAFA] cursor-pointer"
                    >
                      <LogOut className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Display name"
                    aria-label="Profile display name"
                    maxLength={60}
                    className="sm:col-span-6 h-9 px-3 rounded-xl border border-white/[0.08] bg-[#18181B] text-xs text-[#FAFAFA] focus:border-white/30 focus:outline-none"
                  />
                  <select
                    value={sizePref}
                    onChange={(e) => setSizePref(e.target.value)}
                    aria-label="Default garment size"
                    className="sm:col-span-3 h-9 px-2.5 rounded-xl border border-white/[0.08] bg-[#18181B] font-mono text-xs font-semibold text-[#FAFAFA]"
                  >
                    {SIZES.map((s) => (
                      <option key={s} value={s}>
                        Size {s}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="studio-cta sm:col-span-3 h-9 px-3 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                    <span>Save</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-[#71717A] leading-relaxed">
                  Saved builds and stitches work right away on this device. Sign in with email to sync anywhere.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    setEmailModalOpen(true);
                  }}
                  className="studio-cta h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Sign in</span>
                </button>
              </div>
            )}
          </div>

          <div className="px-5 py-3 border-b border-white/[0.08] shrink-0">
            <div
              className="grid grid-cols-3 p-1 rounded-xl bg-[#09090B]/90 border border-white/[0.06]"
              role="tablist"
              aria-label="User profile sections"
            >
              {[
                { id: 'builds', label: `Builds (${savedBuilds.length})` },
                { id: 'stitches', label: `Stitches (${savedStitches.length})` },
                { id: 'orders', label: `Orders (${totalOrdersCount})` },
              ].map((t) => {
                const active = profileTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setProfileTab(t.id)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer font-mono tnum ${
                      active ? 'bg-white text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
            {profileTab === 'builds' && (
              <>
                <form
                  onSubmit={handleSaveBuildQuick}
                  className="p-3 rounded-xl border border-white/[0.08] bg-[#18181B] flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={newBuildName}
                    onChange={(e) => setNewBuildName(e.target.value)}
                    placeholder="Name current build (optional)"
                    aria-label="Name for saved garment build"
                    maxLength={60}
                    className="flex-1 h-9 px-3 rounded-lg border border-white/[0.08] bg-[#09090B] text-xs text-[#FAFAFA] placeholder:text-[#71717A] focus:border-white/30 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="studio-cta h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Save current</span>
                  </button>
                </form>

                {savedBuilds.length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-white/[0.1] text-center space-y-2">
                    <Bookmark className="w-6 h-6 mx-auto text-[#71717A]" strokeWidth={1.5} aria-hidden="true" />
                    <p className="text-sm font-semibold">No saved builds yet</p>
                    <p className="text-xs text-[#71717A] max-w-[34ch] mx-auto">
                      Customize any garment and click Save current above to reuse it anytime.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {savedBuilds.map((b) => {
                      const bGarment = liveGarments[b.garmentId] || liveGarments.hoodie;
                      const bColor = getColorById(b.colorId || 'black');
                      const snaps = b.aiDesignSnapshots || {};
                      const slotSummaries = Object.entries(b.slotDesigns || {})
                        .filter(([, dId]) => Boolean(dId))
                        .map(([slotId, dId]) => {
                          const d = snaps[dId] || resolveDesign(dId);
                          const label =
                            slotId === 'left-chest'
                              ? 'Left'
                              : slotId === 'center-chest'
                              ? 'Center'
                              : slotId === 'back-print'
                              ? 'Back'
                              : slotId === 'left-sleeve'
                              ? 'L Sleeve'
                              : 'R Sleeve';
                          return `${label}: ${d?.name || dId}`;
                        });

                      return (
                        <article
                          key={b.id}
                          className="p-3.5 rounded-2xl border border-white/[0.08] bg-[#18181B] space-y-3"
                        >
                          <div className="flex items-start gap-3">
                            <SavedBuildThumbnail build={b} resolveDesign={resolveDesign} />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                {editingBuildId === b.id ? (
                                  <form
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      renameSavedBuild(b.id, editingBuildName);
                                      setEditingBuildId(null);
                                    }}
                                    className="flex-1 flex items-center gap-1.5 min-w-0"
                                  >
                                    <input
                                      type="text"
                                      value={editingBuildName}
                                      onChange={(e) => setEditingBuildName(e.target.value)}
                                      aria-label="New name for saved build"
                                      maxLength={60}
                                      autoFocus
                                      className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-white/40 bg-[#09090B] text-xs font-medium text-[#FAFAFA] focus:outline-none"
                                    />
                                    <button
                                      type="submit"
                                      className="studio-cta h-8 px-2.5 rounded-lg text-[10px] font-semibold cursor-pointer"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingBuildId(null)}
                                      className="h-8 px-2 rounded-lg border border-white/[0.08] text-[10px] text-[#A1A1AA] cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </form>
                                ) : (
                                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                    <h2 className="text-sm font-semibold text-[#FAFAFA] truncate">
                                      {b.name}
                                    </h2>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingBuildId(b.id);
                                        setEditingBuildName(b.name || '');
                                      }}
                                      aria-label={`Rename ${b.name}`}
                                      className="p-1 text-[#71717A] hover:text-[#FAFAFA] cursor-pointer shrink-0"
                                    >
                                      <Pencil className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                                    </button>
                                  </div>
                                )}
                                <span className="font-mono text-xs font-semibold text-[#FAFAFA] tnum shrink-0">
                                  {formatNPR(b.unitPrice || bGarment.price)}
                                </span>
                              </div>
                              <p className="font-mono text-[11px] text-[#71717A] mt-0.5">
                                {bGarment.shortName} · {bColor.name} · {b.size || 'L'}
                              </p>
                              <p className="text-[11px] text-[#A1A1AA] mt-1 line-clamp-2">
                                {slotSummaries.length > 0 ? slotSummaries.join(' / ') : 'Plain blank'}
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-12 gap-1.5 pt-2.5 border-t border-white/[0.06]">
                            <button
                              type="button"
                              onClick={() => loadSavedBuild(b, 'customize')}
                              className="col-span-4 h-9 px-2 rounded-xl border border-white/[0.1] bg-[#121215] hover:border-white/25 text-[#FAFAFA] text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                              <span>Reuse 2D</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => loadSavedBuild(b, '3d')}
                              className="studio-cta col-span-4 h-9 px-2 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Box className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                              <span>Reuse 3D</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => addSavedBuildToCart(b)}
                              aria-label={`Add ${b.name} to bag`}
                              className="col-span-2 h-9 rounded-xl border border-white/[0.1] bg-[#121215] hover:border-white/25 text-[#FAFAFA] inline-flex items-center justify-center cursor-pointer"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteSavedBuild(b.id)}
                              aria-label={`Delete ${b.name}`}
                              className="col-span-2 h-9 rounded-xl border border-white/[0.08] text-[#71717A] hover:border-red-500/40 hover:text-red-400 inline-flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {profileTab === 'stitches' && (
              <>
                <div className="p-3.5 rounded-2xl border border-white/[0.08] bg-[#18181B] space-y-2">
                  <input
                    ref={stitchFileRef}
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={(e) => {
                      handleUploadStitchToProfile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                    className="sr-only"
                    aria-label="Upload and save design image to profile"
                  />
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#FAFAFA]">Upload your own design</p>
                      <p className="text-[11px] text-[#71717A]">
                        PNG, JPG, WebP, or SVG. Background cleaned automatically.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={uploadingStitch}
                      onClick={() => stitchFileRef.current?.click()}
                      className="studio-cta h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60 cursor-pointer"
                    >
                      {uploadingStitch ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span>{uploadingStitch ? 'Saving...' : 'Upload'}</span>
                    </button>
                  </div>
                  {uploadStageText && (
                    <p className="text-[11px] text-[#A1A1AA]" role="status">
                      {uploadStageText}
                    </p>
                  )}
                </div>

                {savedStitches.length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-white/[0.1] text-center space-y-2">
                    <Sparkles className="w-6 h-6 mx-auto text-[#71717A]" strokeWidth={1.5} aria-hidden="true" />
                    <p className="text-sm font-semibold">No saved stitches yet</p>
                    <p className="text-xs text-[#71717A] max-w-[34ch] mx-auto">
                      Upload custom AI artwork or bookmark any design to reuse it across garments.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {savedStitches.map((stitch) => (
                      <article
                        key={stitch.id}
                        className="p-3 rounded-2xl border border-white/[0.08] bg-[#18181B] flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-xl shrink-0 p-1.5 border border-white/[0.08] bg-[#121215] flex items-center justify-center">
                            <EmbroideryArtwork
                              design={stitch}
                              onLightFabric={false}
                              withRelief={false}
                            />
                          </div>
                          <div className="min-w-0">
                            <h2 className="text-xs font-semibold text-[#FAFAFA] truncate">
                              {stitch.name}
                            </h2>
                            <p className="font-mono text-[10.5px] text-[#71717A] tnum">
                              {stitch.isAiDigitized ? 'AI Custom' : stitch.category || 'Vault'}
                              {stitch.stitchCount
                                ? ` · ${Number(stitch.stitchCount).toLocaleString()} st`
                                : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 pt-2 border-t border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => applySavedStitchToActiveSlot(stitch, 'customize')}
                            className="flex-1 h-8 px-2.5 rounded-lg border border-white/[0.1] bg-[#121215] hover:border-white/25 text-[#FAFAFA] text-[10.5px] font-medium cursor-pointer truncate"
                          >
                            Use on {currentPlacement.name.toLowerCase()}
                          </button>
                          <button
                            type="button"
                            onClick={() => applySavedStitchToActiveSlot(stitch, '3d')}
                            aria-label={`Reuse ${stitch.name} in 3D studio`}
                            className="studio-cta h-8 px-2.5 rounded-lg text-[10.5px] font-semibold cursor-pointer"
                          >
                            3D
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSavedStitch(stitch.id)}
                            aria-label={`Remove ${stitch.name}`}
                            className="h-8 px-2 rounded-lg border border-white/[0.08] text-[#71717A] hover:border-red-500/40 hover:text-red-400 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </>
            )}

            {profileTab === 'orders' && (
              <div className="space-y-3">
                {(trackedOrders.length > 0 ? trackedOrders : orders).length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-white/[0.1] text-center space-y-2">
                    <Package className="w-6 h-6 mx-auto text-[#71717A]" strokeWidth={1.5} aria-hidden="true" />
                    <p className="text-sm font-semibold">No recent orders</p>
                    <p className="text-xs text-[#71717A]">
                      Once you reserve a weekly batch order, its live status appears here.
                    </p>
                  </div>
                ) : (
                  (trackedOrders.length > 0 ? trackedOrders : orders).map((ord) => (
                    <div
                      key={ord.order_number || ord.orderNumber}
                      className="p-3.5 rounded-2xl border border-white/[0.08] bg-[#18181B] flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-[#FAFAFA] tnum">
                          {ord.order_number || ord.orderNumber}
                        </p>
                        <p className="text-[11px] text-[#71717A] truncate font-mono">
                          {ord.status_label || ord.status || 'Queued'} ·{' '}
                          {formatNPR(ord.total_npr ?? ord.total ?? 0)}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full border border-white/[0.08] bg-[#121215] font-mono text-[10px] font-medium shrink-0">
                        {ord.status_label || ord.status || 'Pending'}
                      </span>
                    </div>
                  ))
                )}

                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    setOrderTrackerOpen(true);
                  }}
                  className="w-full h-10 px-4 rounded-xl border border-white/[0.1] bg-[#18181B] hover:border-white/25 text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Package className="w-4 h-4 text-[#A1A1AA]" strokeWidth={1.75} aria-hidden="true" />
                  <span>Open live order tracker</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
