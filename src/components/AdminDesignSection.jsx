import { useState, useMemo, useRef } from 'react';
import {
  Upload,
  Link as LinkIcon,
  Search,
  Trash2,
  Eye,
  RotateCcw,
  Lock,
  Unlock,
  Plus,
  Loader2,
  SlidersHorizontal,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { EmbroideryArtwork } from './EmbroideryArtwork';

const BASE_CATEGORIES = ['Minimal', 'Anime', 'Street', 'Typography', 'Retro', 'Abstract'];
const PAGE_LIMIT = 24;

export function AdminDesignSection() {
  const {
    allDesigns,
    customDesigns,
    removedDesignIds,
    adminAuthReady,
    unlockAdminSession,
    lockAdminSession,
    uploadCatalogDesignToBackend,
    deleteCatalogDesignOnBackend,
    restoreCatalogDesignsOnBackend,
    setDesignId,
    setAdminOpen,
  } = useStore();

  // Auth unlock state
  const [keyInput, setKeyInput] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [authError, setAuthError] = useState('');

  // Upload form state
  const [sourceMode, setSourceMode] = useState('upload'); // 'upload' | 'url'
  const [selectedFile, setSelectedFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [assetUrlInput, setAssetUrlInput] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Street');
  const [stitchCount, setStitchCount] = useState('12500');
  const [tagsText, setTagsText] = useState('');
  const [removeBg, setRemoveBg] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState('');

  // Manage / Delete list state
  const [search, setSearch] = useState('');
  const [filterScope, setFilterScope] = useState('all');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_LIMIT);
  const [deletingId, setDeletingId] = useState('');
  const [actionError, setActionError] = useState('');

  const fileInputRef = useRef(null);

  const photoAssetCount = useMemo(
    () => allDesigns.filter((d) => Boolean(d.assetUrl) && !d.isAiDigitized).length,
    [allDesigns],
  );

  const manageableDesigns = useMemo(
    () => allDesigns.filter((d) => !d.isAiDigitized),
    [allDesigns],
  );

  const filteredDesigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return manageableDesigns.filter((d) => {
      if (filterScope === 'custom' && !d.isCustomUpload) return false;
      if (filterScope === 'photo' && !d.assetUrl) return false;
      if (
        !['all', 'custom', 'photo'].includes(filterScope) &&
        d.category !== filterScope
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (d.tags || []).some((t) => t.includes(q))
      );
    });
  }, [manageableDesigns, search, filterScope]);

  const handleUnlock = async (e) => {
    e.preventDefault();
    setAuthError('');
    setUnlocking(true);
    try {
      await unlockAdminSession(keyInput);
      setKeyInput('');
    } catch (err) {
      setAuthError(err.message || 'Invalid Admin API key or backend server is offline.');
    } finally {
      setUnlocking(false);
    }
  };

  const handlePickFile = (file) => {
    if (!file) return;
    setFormError('');
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setSelectedFile(file);
    setLocalPreviewUrl(URL.createObjectURL(file));
    if (!name.trim()) {
      const clean = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
      setName(clean ? clean.replace(/\b\w/g, (c) => c.toUpperCase()) : '');
    }
  };

  const resetUploadForm = () => {
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setSelectedFile(null);
    setLocalPreviewUrl('');
    setAssetUrlInput('');
    setName('');
    setCategory('Street');
    setStitchCount('12500');
    setTagsText('');
    setRemoveBg(false);
    setFormError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setActionError('');

    if (!name.trim() || name.trim().length < 2) {
      setFormError('Enter a design name (at least 2 characters).');
      return;
    }

    if (sourceMode === 'upload' && !selectedFile) {
      setFormError('Select or drop a PNG, JPG, WebP, or SVG embroidery graphic.');
      return;
    }

    if (sourceMode === 'url' && !assetUrlInput.trim()) {
      setFormError('Paste a direct image path or URL (e.g. /embroidery/patch.png or https://...).');
      return;
    }

    setUploading(true);
    try {
      await uploadCatalogDesignToBackend({
        name: name.trim(),
        category,
        stitchCount: Number(stitchCount) || 12500,
        tags: tagsText,
        file: sourceMode === 'upload' ? selectedFile : null,
        assetUrl: sourceMode === 'url' ? assetUrlInput.trim() : '',
        removeBg: sourceMode === 'upload' ? removeBg : false,
        selectNow: true,
      });
      resetUploadForm();
      setFilterScope('custom');
    } catch (err) {
      setFormError(err.message || 'Could not upload design to backend.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDesign = async (design) => {
    setActionError('');
    setDeletingId(design.id);
    try {
      await deleteCatalogDesignOnBackend(design.id, design.name);
    } catch (err) {
      setActionError(err.message || `Could not delete "${design.name}".`);
    } finally {
      setDeletingId('');
    }
  };

  const handlePreviewOnGarment = (id) => {
    setDesignId(id);
    const el = document.getElementById('customize');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const previewSrc = sourceMode === 'upload' ? localPreviewUrl : assetUrlInput.trim();
  const visibleRows = filteredDesigns.slice(0, visibleLimit);

  return (
    <section
      id="admin-section"
      aria-labelledby="admin-section-heading"
      className="bg-[#EAECE8] text-black border-t border-[#D4D7D1]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#D4D7D1]">
          <div>
            <h2
              id="admin-section-heading"
              className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-black"
            >
              Studio admin: upload and delete designs
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#4B4F56] max-w-[64ch]">
              Upload new embroidery artwork directly into the live storefront vault or delete
              existing designs. Changes persist to the MakeIt backend database and update the
              customizer and 3D preview immediately.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {adminAuthReady && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0D7A4F]/15 text-[#0D7A4F] text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Backend synced</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-black bg-white text-xs sm:text-sm font-semibold text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Orders & pricing panel</span>
            </button>
            {adminAuthReady && (
              <button
                type="button"
                onClick={lockAdminSession}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#D4D7D1] bg-white text-xs sm:text-sm font-semibold text-[#4B4F56] hover:text-black hover:border-black transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lock</span>
              </button>
            )}
          </div>
        </div>

        {/* Auth Gate when Locked */}
        {!adminAuthReady ? (
          <div className="mt-6 rounded-md bg-white border border-[#D4D7D1] p-6 sm:p-7">
            <form
              onSubmit={handleUnlock}
              noValidate
              className="flex flex-col lg:flex-row lg:items-end justify-between gap-5"
            >
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-base font-bold text-black">
                  <Lock className="w-4 h-4 text-[#1F4BFF]" aria-hidden="true" />
                  <span>Unlock admin design manager</span>
                </div>
                <p className="text-sm text-[#4B4F56] max-w-[62ch]">
                  Enter your studio Admin API key from <code className="text-black">backend/.env</code> to
                  upload new embroidery files to the server or permanently delete designs from the
                  vault.
                </p>
                {authError && (
                  <p role="alert" className="text-xs font-medium text-[#DC2626] pt-1">
                    {authError}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
                <input
                  type="password"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="Enter Admin API key"
                  aria-label="Admin section API key"
                  className="w-full sm:w-64 px-3.5 py-2.5 rounded border border-[#D4D7D1] bg-[#F7F7F5] text-sm text-black focus:bg-white focus:border-black focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={unlocking}
                  className="px-5 py-2.5 rounded-full bg-black text-white text-sm font-semibold hover:bg-[#1F4BFF] disabled:opacity-60 inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {unlocking ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Unlock className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{unlocking ? 'Verifying...' : 'Unlock studio'}</span>
                </button>
              </div>
            </form>
          </div>
        ) : (
          /* Unlocked Upload & Delete Designs Studio */
          <div className="mt-6 space-y-6">
            {/* Metrics Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="p-4 rounded-md bg-white border border-[#D4D7D1]">
                <p className="text-xs text-[#4B4F56]">Live vault designs</p>
                <p className="font-display text-2xl font-extrabold text-black mt-0.5 tnum">
                  {manageableDesigns.length}
                </p>
              </div>
              <div className="p-4 rounded-md bg-white border border-[#D4D7D1]">
                <p className="text-xs text-[#4B4F56]">Uploaded by admin</p>
                <p className="font-display text-2xl font-extrabold text-[#1F4BFF] mt-0.5 tnum">
                  {customDesigns.length}
                </p>
              </div>
              <div className="p-4 rounded-md bg-white border border-[#D4D7D1] flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-[#4B4F56]">Deleted default designs</p>
                  <p className="font-display text-2xl font-extrabold text-black mt-0.5 tnum">
                    {removedDesignIds.length}
                  </p>
                </div>
                {removedDesignIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => restoreCatalogDesignsOnBackend(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-black text-xs font-semibold text-black hover:bg-black hover:text-white transition-colors cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Restore defaults</span>
                  </button>
                )}
              </div>
            </div>

            {actionError && (
              <div
                role="alert"
                className="p-3.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
              {/* LEFT 5 COLS: Upload New Embroidery Design */}
              <div className="lg:col-span-5 rounded-md bg-white border border-[#D4D7D1] p-5 sm:p-6">
                <h3 className="font-display text-xl font-extrabold text-black">
                  Upload embroidery design
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-[#4B4F56]">
                  Drop a PNG, JPG, WebP, or SVG file. Saved to the backend server and published to
                  the live vault immediately.
                </p>

                {/* File vs URL Toggle */}
                <div
                  className="mt-4 grid grid-cols-2 gap-1.5 p-1 rounded bg-[#EAECE8] border border-[#D4D7D1]"
                  role="tablist"
                  aria-label="Admin upload source"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceMode === 'upload'}
                    onClick={() => {
                      setSourceMode('upload');
                      setFormError('');
                    }}
                    className={`py-2 px-3 rounded-xs text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      sourceMode === 'upload'
                        ? 'bg-black text-white'
                        : 'text-[#4B4F56] hover:text-black'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Upload file</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceMode === 'url'}
                    onClick={() => {
                      setSourceMode('url');
                      setFormError('');
                    }}
                    className={`py-2 px-3 rounded-xs text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      sourceMode === 'url'
                        ? 'bg-black text-white'
                        : 'text-[#4B4F56] hover:text-black'
                    }`}
                  >
                    <LinkIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Image URL</span>
                  </button>
                </div>

                <form onSubmit={handleUploadSubmit} noValidate className="mt-4 space-y-4">
                  {sourceMode === 'upload' ? (
                    <div className="space-y-2.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={(e) => handlePickFile(e.target.files?.[0])}
                        className="sr-only"
                        id="admin-section-file-input"
                        aria-label="Upload new catalog embroidery design file"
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
                          handlePickFile(e.dataTransfer.files?.[0]);
                        }}
                        className={`p-5 rounded-md border-2 border-dashed text-center transition-colors cursor-pointer ${
                          dragging
                            ? 'border-[#1F4BFF] bg-[#1F4BFF]/5'
                            : 'border-[#C7CBC3] bg-[#F7F7F5] hover:border-black'
                        }`}
                      >
                        <Upload className="w-5 h-5 mx-auto text-[#1F4BFF]" aria-hidden="true" />
                        <p className="mt-2 text-sm font-semibold text-black">
                          {selectedFile ? selectedFile.name : 'Click or drop PNG, JPG, WebP, or SVG'}
                        </p>
                        <p className="mt-0.5 text-xs text-[#4B4F56]">
                          Up to 10 MB, stored on the MakeIt backend server
                        </p>
                      </div>

                      <label className="inline-flex items-center gap-2 text-xs text-black cursor-pointer">
                        <input
                          type="checkbox"
                          checked={removeBg}
                          onChange={(e) => setRemoveBg(e.target.checked)}
                          className="accent-[#1F4BFF] w-3.5 h-3.5"
                        />
                        <span>Auto-remove solid background with AI (rembg)</span>
                      </label>
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="admin-sec-url"
                        className="block text-xs font-semibold text-black mb-1.5"
                      >
                        Image URL or public path
                      </label>
                      <input
                        id="admin-sec-url"
                        type="url"
                        value={assetUrlInput}
                        onChange={(e) => setAssetUrlInput(e.target.value)}
                        placeholder="/embroidery/patch.png or https://..."
                        className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Live Dual-Fabric Contrast Preview */}
                  {previewSrc && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-3 rounded bg-[#141517] flex flex-col items-center">
                        <img
                          src={previewSrc}
                          alt="Preview on Pitch Black"
                          className="w-20 h-20 object-contain embroidery-relief"
                        />
                        <span className="mt-1.5 text-[11px] text-[#B8BDC5]">On Pitch Black</span>
                      </div>
                      <div className="p-3 rounded bg-[#ECEAE2] border border-[#D4D7D1] flex flex-col items-center">
                        <img
                          src={previewSrc}
                          alt="Preview on Off-White"
                          className="w-20 h-20 object-contain embroidery-relief"
                        />
                        <span className="mt-1.5 text-[11px] text-[#4B4F56]">On Off-White</span>
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="admin-sec-name"
                      className="block text-xs font-semibold text-black mb-1.5"
                    >
                      Design name
                    </label>
                    <input
                      id="admin-sec-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Kathmandu Snow Leopard Crest"
                      className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="admin-sec-cat"
                        className="block text-xs font-semibold text-black mb-1.5"
                      >
                        Category
                      </label>
                      <select
                        id="admin-sec-cat"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                      >
                        {BASE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="admin-sec-stitches"
                        className="block text-xs font-semibold text-black mb-1.5"
                      >
                        Stitch count
                      </label>
                      <input
                        id="admin-sec-stitches"
                        type="number"
                        min={500}
                        max={60000}
                        step={1}
                        value={stitchCount}
                        onChange={(e) => setStitchCount(e.target.value)}
                        className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-sec-tags"
                      className="block text-xs font-semibold text-black mb-1.5"
                    >
                      Search tags (comma-separated)
                    </label>
                    <input
                      id="admin-sec-tags"
                      type="text"
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      placeholder="nepal, crest, streetwear, minimal"
                      className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                    />
                  </div>

                  {formError && (
                    <p role="alert" className="text-xs font-medium text-[#DC2626]">
                      {formError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={uploading}
                    className="w-full py-3 px-5 rounded-full bg-black text-white text-sm font-semibold hover:bg-[#1F4BFF] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {uploading ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Plus className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>
                      {uploading
                        ? removeBg
                          ? 'Removing background & uploading...'
                          : 'Uploading design...'
                        : 'Upload design to vault'}
                    </span>
                  </button>
                </form>
              </div>

              {/* RIGHT 7 COLS: Search & Delete Existing Designs */}
              <div className="lg:col-span-7 rounded-md bg-white border border-[#D4D7D1] overflow-hidden">
                <div className="p-5 border-b border-[#D4D7D1] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-xl font-extrabold text-black">
                        Delete or preview live designs
                      </h3>
                      <p className="text-xs text-[#4B4F56] tnum">
                        Showing {visibleRows.length} of {filteredDesigns.length} vault designs
                      </p>
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search
                        className="w-4 h-4 text-[#4B4F56] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => {
                          setSearch(e.target.value);
                          setVisibleLimit(PAGE_LIMIT);
                        }}
                        placeholder="Search name, ID, or tag"
                        aria-label="Search vault designs to delete"
                        className="w-full pl-9 pr-3 py-2 rounded border border-[#D4D7D1] bg-[#F7F7F5] text-sm text-black focus:bg-white focus:border-black focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'all', label: `All (${manageableDesigns.length})` },
                      { id: 'custom', label: `Uploaded (${customDesigns.length})` },
                      { id: 'photo', label: `Photo PNG (${photoAssetCount})` },
                      ...BASE_CATEGORIES.map((c) => ({ id: c, label: c })),
                    ].map((tab) => {
                      const active = filterScope === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setFilterScope(tab.id);
                            setVisibleLimit(PAGE_LIMIT);
                          }}
                          className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer tnum ${
                            active
                              ? 'bg-black text-white'
                              : 'bg-[#EAECE8] text-[#4B4F56] hover:text-black'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {visibleRows.length > 0 ? (
                  <>
                    <ul className="divide-y divide-[#EAECE8] max-h-[540px] overflow-y-auto vault-scroll">
                      {visibleRows.map((d) => {
                        const isDeleting = deletingId === d.id;
                        return (
                          <li
                            key={d.id}
                            className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#F7F7F5] transition-colors"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="w-12 h-12 rounded bg-[#141517] p-1.5 flex items-center justify-center shrink-0">
                                <EmbroideryArtwork design={d} withRelief={false} />
                              </div>

                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-sm font-bold text-black truncate">
                                    {d.name}
                                  </p>
                                  {d.isCustomUpload ? (
                                    <span className="px-2 py-0.5 rounded-full bg-[#0D7A4F]/15 text-[#0D7A4F] text-[10px] font-semibold">
                                      Uploaded
                                    </span>
                                  ) : d.assetUrl ? (
                                    <span className="px-2 py-0.5 rounded-full bg-[#1F4BFF]/12 text-[#1F4BFF] text-[10px] font-semibold">
                                      Photo PNG
                                    </span>
                                  ) : null}
                                </div>
                                <p className="text-xs text-[#4B4F56] tnum">
                                  {d.id}, {d.category}, {Number(d.stitchCount || 0).toLocaleString()} stitches
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handlePreviewOnGarment(d.id)}
                                aria-label={`Preview ${d.name} on garment`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs font-semibold text-black hover:border-black transition-colors cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">Preview</span>
                              </button>

                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteDesign(d)}
                                aria-label={`Delete ${d.name}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626] hover:text-white hover:border-[#DC2626] disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                {isDeleting ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                                <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>

                    {visibleLimit < filteredDesigns.length && (
                      <div className="p-4 border-t border-[#EAECE8] text-center bg-[#F7F7F5]">
                        <button
                          type="button"
                          onClick={() => setVisibleLimit((prev) => prev + PAGE_LIMIT)}
                          className="px-5 py-2 rounded-full bg-black text-white text-xs font-semibold hover:bg-[#1F4BFF] transition-colors cursor-pointer"
                        >
                          Load {PAGE_LIMIT} more ({filteredDesigns.length - visibleLimit} remaining)
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="p-10 text-center">
                    <p className="text-sm font-semibold text-black">
                      {filterScope === 'custom'
                        ? 'No uploaded designs yet'
                        : 'No designs match this filter'}
                    </p>
                    <p className="mt-1 text-xs text-[#4B4F56]">
                      {filterScope === 'custom'
                        ? 'Upload your first PNG, JPG, WebP, or SVG using the form on the left.'
                        : 'Clear your search or switch back to All designs.'}
                    </p>
                    {filterScope !== 'all' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setFilterScope('all');
                        }}
                        className="mt-2 text-xs font-semibold text-[#1F4BFF] hover:underline cursor-pointer"
                      >
                        Show all live designs
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
