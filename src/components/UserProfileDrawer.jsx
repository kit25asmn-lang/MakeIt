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
    <div className="relative w-16 h-16 shrink-0 bg-[#F2F2EF] dark:bg-[#14161C] border border-[#DFDFDC] dark:border-[#242730] p-1 flex items-center justify-center overflow-hidden">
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
    theme,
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
        <div className="dialog-sheet-right w-full max-w-lg h-[100dvh] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] border-l border-[#DFDFDC] dark:border-[#242730] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-5 py-4 bg-[#F2F2EF] dark:bg-[#121419] border-b border-[#DFDFDC] dark:border-[#242730] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <User className="w-4 h-4 text-[#1F4BFF] dark:text-[#5E86FF] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <h1 id="user-profile-heading" className="font-display text-lg font-extrabold truncate">
                Your profile
              </h1>
              {profileSyncing && (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#52565E] dark:text-[#9DA1AA] shrink-0" aria-hidden="true" />
              )}
            </div>
            <button
              type="button"
              autoFocus
              onClick={handleClose}
              aria-label="Close user profile"
              className="w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center border border-[#DFDFDC] dark:border-[#242730] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {/* Account & Cloud Sync Banner */}
          <div className="px-5 py-4 border-b border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] shrink-0">
            {userEmail ? (
              <form onSubmit={handleSaveProfileMeta} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="inline-flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 bg-[#0D7A4F] dark:bg-[#34D399] shrink-0" aria-hidden="true" />
                    <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] truncate">
                      {userEmail}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        handleClose();
                        setEmailModalOpen(true);
                      }}
                      className="text-[11px] font-semibold text-[#1F4BFF] dark:text-[#5E86FF] hover:underline cursor-pointer"
                    >
                      Change email
                    </button>
                    <button
                      type="button"
                      onClick={signOutEmail}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] cursor-pointer"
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
                    placeholder="Display name (e.g. Suman)"
                    aria-label="Profile display name"
                    maxLength={60}
                    className="sm:col-span-6 min-h-[38px] px-3 py-1.5 border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] text-xs text-[#0B0C0E] dark:text-[#F5F5F2] focus:border-[#0B0C0E] dark:focus:border-[#F5F5F2] focus:outline-none"
                  />
                  <select
                    value={sizePref}
                    onChange={(e) => setSizePref(e.target.value)}
                    aria-label="Default garment size"
                    className="sm:col-span-3 min-h-[38px] px-2.5 py-1.5 border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] text-xs font-semibold text-[#0B0C0E] dark:text-[#F5F5F2]"
                  >
                    {SIZES.map((s) => (
                      <option key={s} value={s}>
                        Size {s}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="sm:col-span-3 min-h-[38px] px-3 py-1.5 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] text-[11px] font-semibold uppercase tracking-[0.06em] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                    <span>Save</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-[#52565E] dark:text-[#9DA1AA] leading-relaxed">
                  Saved builds and stitches work right away on this device. Sign in with your email
                  (no password needed) to sync and reuse them anywhere.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    setEmailModalOpen(true);
                  }}
                  className="btn-press min-h-[42px] px-4 py-2 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.06em] inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Sign in with email</span>
                </button>
              </div>
            )}
          </div>

          {/* 3-Tab Navigation */}
          <div
            className="grid grid-cols-3 border-b border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] shrink-0"
            role="tablist"
            aria-label="User profile sections"
          >
            {[
              { id: 'builds', label: `Builds (${savedBuilds.length})` },
              { id: 'stitches', label: `Stitches (${savedStitches.length})` },
              { id: 'orders', label: `Orders (${totalOrdersCount})` },
            ].map((t, idx) => {
              const active = profileTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setProfileTab(t.id)}
                  className={`min-h-[44px] py-2.5 px-2 text-[11px] sm:text-xs font-semibold uppercase tracking-[0.06em] transition-colors cursor-pointer tnum ${
                    idx > 0 ? 'border-l border-[#DFDFDC] dark:border-[#242730]' : ''
                  } ${
                    active
                      ? 'bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] border-b-2 border-b-[#1F4BFF]'
                      : 'text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Tab Body */}
          <div className="flex-1 overflow-y-auto p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
            {profileTab === 'builds' && (
              <>
                {/* Quick Save Current Studio Build Bar */}
                <form
                  onSubmit={handleSaveBuildQuick}
                  className="p-3.5 border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={newBuildName}
                    onChange={(e) => setNewBuildName(e.target.value)}
                    placeholder="Name current garment build (optional)"
                    aria-label="Name for saved garment build"
                    maxLength={60}
                    className="flex-1 min-h-[42px] px-3 py-2 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-xs text-[#0B0C0E] dark:text-[#F5F5F2] focus:border-[#0B0C0E] dark:focus:border-[#F5F5F2] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="btn-press min-h-[42px] px-4 py-2 bg-[#1F4BFF] hover:bg-[#1438CC] text-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.06em] inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Save current</span>
                  </button>
                </form>

                {savedBuilds.length === 0 ? (
                  <div className="p-8 border border-dashed border-[#DFDFDC] dark:border-[#242730] text-center space-y-2">
                    <Bookmark className="w-6 h-6 mx-auto text-[#52565E] dark:text-[#9DA1AA]" strokeWidth={1.5} aria-hidden="true" />
                    <p className="font-display text-base font-bold">No saved builds yet</p>
                    <p className="text-xs text-[#52565E] dark:text-[#9DA1AA] max-w-[34ch] mx-auto">
                      Customize any T-shirt, hoodie, or football jersey and click Save current above
                      to reuse it anytime.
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
                          className="p-3.5 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#121419] space-y-3"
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
                                      className="flex-1 min-w-0 min-h-[32px] px-2 py-1 border border-[#1F4BFF] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-xs font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] focus:outline-none"
                                    />
                                    <button
                                      type="submit"
                                      className="min-h-[32px] px-2 bg-[#1F4BFF] text-white text-[10px] font-semibold uppercase cursor-pointer"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingBuildId(null)}
                                      className="min-h-[32px] px-2 border border-[#DFDFDC] dark:border-[#242730] text-[10px] font-semibold uppercase cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </form>
                                ) : (
                                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                    <h2 className="font-display text-sm font-bold text-[#0B0C0E] dark:text-[#F5F5F2] truncate">
                                      {b.name}
                                    </h2>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingBuildId(b.id);
                                        setEditingBuildName(b.name || '');
                                      }}
                                      aria-label={`Rename ${b.name}`}
                                      title="Rename build"
                                      className="p-1 text-[#52565E] dark:text-[#9DA1AA] hover:text-[#1F4BFF] dark:hover:text-[#5E86FF] cursor-pointer shrink-0"
                                    >
                                      <Pencil className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                                    </button>
                                  </div>
                                )}
                                <span className="font-display text-xs font-extrabold text-[#0B0C0E] dark:text-[#F5F5F2] tnum shrink-0">
                                  {formatNPR(b.unitPrice || bGarment.price)}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#52565E] dark:text-[#9DA1AA] mt-0.5">
                                {bGarment.shortName}, {bColor.name}, Size {b.size || 'L'}
                              </p>
                              <p className="text-[11px] text-[#52565E] dark:text-[#9DA1AA] mt-1 line-clamp-2">
                                {slotSummaries.length > 0
                                  ? slotSummaries.join(' / ')
                                  : 'Plain blank'}
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-12 gap-1.5 pt-2 border-t border-[#DFDFDC] dark:border-[#242730]">
                            <button
                              type="button"
                              onClick={() => loadSavedBuild(b, 'customize')}
                              className="col-span-4 min-h-[40px] px-2 py-1.5 border border-[#0B0C0E] dark:border-[#F5F5F2] text-[#0B0C0E] dark:text-[#F5F5F2] hover:bg-[#0B0C0E] hover:text-[#F5F5F2] dark:hover:bg-[#F5F5F2] dark:hover:text-[#0B0C0E] text-[11px] font-semibold uppercase tracking-[0.04em] inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                              <span>Reuse 2D</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => loadSavedBuild(b, '3d')}
                              className="col-span-4 min-h-[40px] px-2 py-1.5 border border-[#1F4BFF] text-[#1F4BFF] dark:text-[#608CFF] hover:bg-[#1F4BFF] hover:text-[#F5F5F2] text-[11px] font-semibold uppercase tracking-[0.04em] inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Box className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                              <span>Reuse 3D</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => addSavedBuildToCart(b)}
                              aria-label={`Add ${b.name} to bag`}
                              title="Add to bag"
                              className="col-span-2 min-h-[40px] px-2 py-1.5 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] inline-flex items-center justify-center cursor-pointer"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteSavedBuild(b.id)}
                              aria-label={`Delete ${b.name}`}
                              title="Delete saved build"
                              className="col-span-2 min-h-[40px] px-2 py-1.5 border border-[#DFDFDC] dark:border-[#242730] text-[#52565E] dark:text-[#9DA1AA] hover:border-[#DC2626] hover:text-[#DC2626] inline-flex items-center justify-center cursor-pointer"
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
                <div className="p-3.5 border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] space-y-2">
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
                      <p className="text-xs font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
                        Upload your own design
                      </p>
                      <p className="text-[11px] text-[#52565E] dark:text-[#9DA1AA]">
                        PNG, JPG, WebP, or SVG. Background is cleaned automatically for reuse.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={uploadingStitch}
                      onClick={() => stitchFileRef.current?.click()}
                      className="btn-press min-h-[40px] px-3.5 py-2 bg-[#1F4BFF] hover:bg-[#1438CC] text-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.05em] inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60 cursor-pointer"
                    >
                      {uploadingStitch ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span>{uploadingStitch ? 'Saving...' : 'Upload & save'}</span>
                    </button>
                  </div>
                  {uploadStageText && (
                    <p className="text-[11px] font-medium text-[#1F4BFF] dark:text-[#5E86FF]" role="status">
                      {uploadStageText}
                    </p>
                  )}
                </div>

                {savedStitches.length === 0 ? (
                  <div className="p-8 border border-dashed border-[#DFDFDC] dark:border-[#242730] text-center space-y-2">
                    <Sparkles className="w-6 h-6 mx-auto text-[#52565E] dark:text-[#9DA1AA]" strokeWidth={1.5} aria-hidden="true" />
                    <p className="font-display text-base font-bold">No saved stitches yet</p>
                    <p className="text-xs text-[#52565E] dark:text-[#9DA1AA] max-w-[34ch] mx-auto">
                      Upload custom AI artwork or bookmark any design in the customizer to reuse
                      that stitch on future tees, hoodies, and jerseys.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {savedStitches.map((stitch) => (
                      <article
                        key={stitch.id}
                        className="p-3 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#121419] flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-14 h-14 shrink-0 p-1.5 border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#181B22] flex items-center justify-center">
                            <EmbroideryArtwork
                              design={stitch}
                              onLightFabric={theme !== 'dark'}
                              withRelief={false}
                            />
                          </div>
                          <div className="min-w-0">
                            <h2 className="text-xs font-bold text-[#0B0C0E] dark:text-[#F5F5F2] truncate">
                              {stitch.name}
                            </h2>
                            <p className="text-[11px] text-[#52565E] dark:text-[#9DA1AA] tnum">
                              {stitch.isAiDigitized ? 'AI Custom' : stitch.category || 'Vault'}
                              {stitch.stitchCount
                                ? ` · ${Number(stitch.stitchCount).toLocaleString()} st`
                                : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 pt-2 border-t border-[#DFDFDC] dark:border-[#242730]">
                          <button
                            type="button"
                            onClick={() => applySavedStitchToActiveSlot(stitch, 'customize')}
                            className="flex-1 min-h-[38px] px-2.5 py-1.5 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] text-[10px] font-semibold uppercase tracking-[0.04em] cursor-pointer truncate"
                          >
                            Use on {currentPlacement.name.toLowerCase()}
                          </button>
                          <button
                            type="button"
                            onClick={() => applySavedStitchToActiveSlot(stitch, '3d')}
                            aria-label={`Reuse ${stitch.name} in 3D studio`}
                            className="min-h-[38px] px-2.5 py-1.5 border border-[#1F4BFF] text-[#1F4BFF] dark:text-[#608CFF] hover:bg-[#1F4BFF] hover:text-white text-[10px] font-semibold uppercase cursor-pointer"
                          >
                            3D
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSavedStitch(stitch.id)}
                            aria-label={`Remove ${stitch.name} from saved stitches`}
                            className="min-h-[38px] px-2.5 py-1.5 border border-[#DFDFDC] dark:border-[#242730] text-[#52565E] dark:text-[#9DA1AA] hover:border-[#DC2626] hover:text-[#DC2626] inline-flex items-center justify-center cursor-pointer"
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
                  <div className="p-8 border border-dashed border-[#DFDFDC] dark:border-[#242730] text-center space-y-2">
                    <Package className="w-6 h-6 mx-auto text-[#52565E] dark:text-[#9DA1AA]" strokeWidth={1.5} aria-hidden="true" />
                    <p className="font-display text-base font-bold">No recent orders</p>
                    <p className="text-xs text-[#52565E] dark:text-[#9DA1AA]">
                      Once you reserve a weekly batch order, its live stitching status appears here.
                    </p>
                  </div>
                ) : (
                  (trackedOrders.length > 0 ? trackedOrders : orders).map((ord) => (
                    <div
                      key={ord.order_number || ord.orderNumber}
                      className="p-3.5 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#121419] flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">
                          {ord.order_number || ord.orderNumber}
                        </p>
                        <p className="text-[11px] text-[#52565E] dark:text-[#9DA1AA] truncate">
                          {ord.status_label || ord.status || 'Queued'} ·{' '}
                          {formatNPR(ord.total_npr ?? ord.total ?? 0)}
                        </p>
                      </div>
                      <span className="px-2 py-1 border border-[#DFDFDC] dark:border-[#242730] text-[10px] font-semibold uppercase tracking-[0.06em] shrink-0">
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
                  className="btn-press w-full min-h-[44px] py-3 px-4 border border-[#0B0C0E] dark:border-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.08em] hover:bg-[#0B0C0E] hover:text-[#F5F5F2] dark:hover:bg-[#F5F5F2] dark:hover:text-[#0B0C0E] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Package className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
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
