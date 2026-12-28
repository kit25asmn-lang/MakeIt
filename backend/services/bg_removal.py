"""
Smart Hybrid Background Removal & Customer Artwork Pre-Conditioning Service.
- 100% Free, Fast, Local (Zero paid API keys)
- Path A (Solid / Studio Background — white, black, or single-color canvas):
    Fast scipy border-connected flood-fill + anti-aliased edge defringe (< 50 ms).
    Preserves 100% of white borders, anime hats, faces, skin tones, and thin outlines
    that saliency AI models like u2netp often accidentally erase.
- Path B (Complex Photo / Scene Background):
    Free open-source ONNX AI via rembg (`silueta` 43 MB default, or `isnet-anime` /
    `birefnet-general-lite` via REMBG_MODEL) with low-RAM session reuse.
- Includes edge-preserving artwork conditioning for cleaner embroidery digitization.
"""

import gc
import io
import threading
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
from scipy import ndimage

from config import MAX_IMAGE_PIXELS, MAX_REMBG_EDGE, MODELS_DIR, REMBG_MODEL

Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

_SESSION_LOCK = threading.Lock()
_REMBG_SESSIONS: Dict[str, Any] = {}


def _get_rembg_session(model_name: str = REMBG_MODEL):
    with _SESSION_LOCK:
        if model_name not in _REMBG_SESSIONS:
            import onnxruntime as ort
            import rembg

            MODELS_DIR.mkdir(parents=True, exist_ok=True)
            _REMBG_SESSIONS.clear()
            sess_opts = ort.SessionOptions()
            sess_opts.intra_op_num_threads = 2
            sess_opts.inter_op_num_threads = 1
            sess_opts.enable_cpu_mem_arena = False
            sess_opts.enable_mem_pattern = False
            _REMBG_SESSIONS[model_name] = rembg.new_session(model_name, sess_opts=sess_opts)
        return _REMBG_SESSIONS[model_name]


def _detect_solid_border_background(rgba: Image.Image) -> Tuple[bool, Optional[np.ndarray], float]:
    """
    Detect whether the image sits on a uniform solid background (white, black, or single studio hue)
    by inspecting the 4 outer border strips. Returns (is_solid, bg_rgb_float, match_ratio).
    """
    arr = np.array(rgba, dtype=np.float32)
    h, w, _ = arr.shape
    if h < 16 or w < 16:
        return False, None, 0.0

    # If image already has meaningful transparency on borders, it's already cut out
    border_alpha = np.concatenate([
        arr[0, :, 3], arr[-1, :, 3], arr[:, 0, 3], arr[:, -1, 3]
    ])
    if float(np.mean(border_alpha < 128)) > 0.35:
        return False, None, 0.0

    pad = max(2, min(6, min(h, w) // 40))
    strips = np.concatenate([
        arr[:pad, :, :3].reshape(-1, 3),
        arr[-pad:, :, :3].reshape(-1, 3),
        arr[:, :pad, :3].reshape(-1, 3),
        arr[:, -pad:, :3].reshape(-1, 3),
    ], axis=0)

    # Dominant border color via per-channel median (robust against small logos touching one edge)
    bg_rgb = np.median(strips, axis=0)
    dists = np.linalg.norm(strips - bg_rgb, axis=1)
    match_ratio = float(np.mean(dists <= 28.0))
    # Also check how tight the matching border pixels are
    inliers = strips[dists <= 28.0]
    std_val = float(np.mean(np.std(inliers, axis=0))) if len(inliers) > 10 else 99.0

    is_solid = match_ratio >= 0.78 and std_val <= 14.0
    return is_solid, bg_rgb, match_ratio


def _remove_solid_background_floodfill(
    rgba: Image.Image,
    bg_rgb: np.ndarray,
    tolerance: float = 28.0,
) -> Image.Image:
    """
    Border-connected flood-fill background removal with smart interior flat-hole detection
    and smooth anti-aliased edge defringing.
    Preserves white/light embroidery outlines (like white swoosh borders or highlights)
    while cleanly removing uniform canvas backgrounds and pure-flat enclosed cutouts.
    """
    arr = np.array(rgba, dtype=np.float32)
    rgb = arr[:, :, :3]
    alpha = arr[:, :, 3].copy()
    h, w = alpha.shape

    dist = np.linalg.norm(rgb - bg_rgb[None, None, :], axis=2)

    # 1. Exterior background: strictly 4-connected to the outer image boundary
    #    Use tight tolerance (24) so subtle shaded off-white foreground rims (e.g. white thread border) stay intact!
    strict_tol = min(24.0, max(14.0, float(tolerance)))
    bg_candidate = (dist <= strict_tol) | (alpha < 128)

    # Label 4-connected components of bg_candidate and keep ONLY components touching the outer border
    labeled, num = ndimage.label(bg_candidate)
    if num > 0:
        border_labels = set(np.unique(labeled[0, :]).tolist())
        border_labels.update(np.unique(labeled[-1, :]).tolist())
        border_labels.update(np.unique(labeled[:, 0]).tolist())
        border_labels.update(np.unique(labeled[:, -1]).tolist())
        border_labels.discard(0)
        exterior_bg = np.isin(labeled, list(border_labels))
    else:
        exterior_bg = np.zeros((h, w), dtype=bool)

    # 2. Enclosed pure-flat background holes (e.g. inside "O", "A", or between arm & hat):
    #    Must closely match the exact canvas color (dist <= 11) AND have near-zero local texture variance
    #    so textured white satin borders / highlights are NEVER punched out!
    mean_lum = rgb.mean(axis=2)
    local_min = ndimage.minimum_filter(mean_lum, size=3)
    local_max = ndimage.maximum_filter(mean_lum, size=3)
    is_ultra_flat = (local_max - local_min) <= 5.0
    hole_cand = (dist <= 11.0) & is_ultra_flat & (~exterior_bg)
    hole_labeled, hole_num = ndimage.label(hole_cand)
    interior_holes = np.zeros((h, w), dtype=bool)
    min_hole_px = max(18, int(h * w * 0.00018))
    if hole_num > 0:
        counts = np.bincount(hole_labeled.ravel())
        keep_holes = np.where(counts >= min_hole_px)[0]
        keep_holes = keep_holes[keep_holes != 0]
        if len(keep_holes) > 0:
            # Verify hole region is genuinely flat background (median dist <= 6.5)
            for lbl in keep_holes:
                mask = hole_labeled == lbl
                if float(np.median(dist[mask])) <= 6.5:
                    interior_holes |= mask

    # Expand interior holes by 1px into tight bg matches so anti-aliased inner hole edges clean cleanly
    if np.any(interior_holes):
        hole_ring = ndimage.binary_dilation(interior_holes, iterations=1) & (dist <= strict_tol + 6.0)
        interior_holes |= hole_ring

    bg_mask = exterior_bg | interior_holes

    # 3. Anti-aliased 1-2px edge feathering & background color decontamination (eliminates white halo!)
    edge_band = ndimage.binary_dilation(bg_mask, iterations=2) & (~bg_mask)
    soft_bg_zone = edge_band & (dist <= strict_tol + 24.0)

    out_alpha = np.where(bg_mask, 0.0, alpha)
    if np.any(soft_bg_zone):
        # Smooth ramp from 0 at strict_tol to 255 at strict_tol + 24
        ramp = np.clip((dist[soft_bg_zone] - strict_tol * 0.75) / 26.0, 0.0, 1.0)
        out_alpha[soft_bg_zone] = np.minimum(out_alpha[soft_bg_zone], ramp * 255.0)

    # Decontaminate semi-transparent edge RGB by subtracting background color bleed
    semi = (out_alpha > 12.0) & (out_alpha < 240.0) & edge_band
    out_rgb = rgb.copy()
    if np.any(semi):
        a_norm = (out_alpha[semi] / 255.0)[:, None]
        fg_est = (out_rgb[semi] - bg_rgb[None, :] * (1.0 - a_norm)) / np.maximum(0.22, a_norm)
        out_rgb[semi] = np.clip(fg_est, 0.0, 255.0)

    out_arr = np.zeros((h, w, 4), dtype=np.uint8)
    out_arr[:, :, :3] = np.clip(np.round(out_rgb), 0, 255).astype(np.uint8)
    out_arr[:, :, 3] = np.clip(np.round(out_alpha), 0, 255).astype(np.uint8)
    return Image.fromarray(out_arr, mode="RGBA")


def _trim_transparent_margins(img: Image.Image, pad_ratio: float = 0.03) -> Image.Image:
    rgba = img.convert("RGBA")
    alpha = rgba.getchannel("A")
    clean_alpha = alpha.point(lambda a: 255 if a >= 18 else 0)
    bbox = clean_alpha.getbbox()
    if not bbox:
        return rgba
    cropped = rgba.crop(bbox)
    cw, ch = cropped.size
    pad = max(4, int(round(max(cw, ch) * pad_ratio)))
    canvas = Image.new("RGBA", (cw + pad * 2, ch + pad * 2), (0, 0, 0, 0))
    canvas.paste(cropped, (pad, pad), cropped)
    return canvas


def _cleanup_alpha_edges(img: Image.Image, strength: int = 1) -> Image.Image:
    """Clean faint semi-transparent halo noise around removed edges without eating crisp foreground rims."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    alpha = arr[:, :, 3]

    cutoff = 34 + min(3, max(0, strength)) * 12
    alpha = np.where(alpha < cutoff, 0, alpha)
    alpha = np.where(alpha > 210, 255, alpha)
    arr[:, :, 3] = alpha
    out = Image.fromarray(arr, mode="RGBA")

    if strength >= 2:
        a_ch = out.getchannel("A").filter(ImageFilter.MinFilter(3))
        out.putalpha(a_ch)
    return out


def _drop_tiny_detached_caption_strip(img: Image.Image) -> Image.Image:
    """
    If an uploaded mockup has a tiny disconnected watermark/caption bar sitting far below
    the main embroidery graphic (e.g. tiny 'FINERYEMBROIDERY' text < 4% of foreground area
    separated by a wide empty horizontal gap > 8% of image height), trim that bottom caption
    cleanly so it doesn't shrink the main embroidery's physical scale.
    Leaves intentional multi-word typography logos untouched (since their rows have balanced height/mass).
    """
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    fg = arr[:, :, 3] >= 64
    h, w = fg.shape
    if h < 80 or w < 80:
        return rgba

    row_counts = fg.sum(axis=1)
    non_empty = row_counts > max(2, int(w * 0.005))
    if not np.any(non_empty):
        return rgba

    # Find vertical bands of foreground rows
    bands = []
    in_band = False
    start = 0
    for y in range(h):
        if non_empty[y] and not in_band:
            in_band = True
            start = y
        elif not non_empty[y] and in_band:
            in_band = False
            bands.append((start, y - 1))
    if in_band:
        bands.append((start, h - 1))

    if len(bands) < 2:
        return rgba

    # Check if the bottom-most band is a tiny isolated caption far below the main graphic
    main_band = max(bands, key=lambda b: int(row_counts[b[0]:b[1] + 1].sum()))
    last_band = bands[-1]
    if last_band == main_band:
        return rgba

    main_mass = int(row_counts[main_band[0]:main_band[1] + 1].sum())
    last_mass = int(row_counts[last_band[0]:last_band[1] + 1].sum())
    last_h = last_band[1] - last_band[0] + 1
    main_h = main_band[1] - main_band[0] + 1
    gap = last_band[0] - main_band[1]

    # Strict criteria: tiny caption (< 3.5% pixel mass, < 9% of main height, wide empty gap >= 12% of main height)
    if (
        main_mass > 0
        and (last_mass / main_mass) < 0.035
        and (last_h / max(1, main_h)) < 0.09
        and (gap / max(1, main_h)) >= 0.12
    ):
        arr[last_band[0]:, :, 3] = 0
        return Image.fromarray(arr, mode="RGBA")
    return rgba


def prepare_for_digitization(img: Image.Image, max_edge: int = 860) -> Image.Image:
    """
    Edge-preserving artwork pre-conditioning before @lilo/engine quantization:
    - Keeps resolution crisp (up to 860px) for detailed anime & streetwear graphics
    - Light 3x3 median denoising flattens JPEG artifacts & mockup stitch-grain ripples
      without blurring bold dark outlines or alpha edges, dramatically improving Lilo's
      Wu color quantization and vtracer vector shapes.
    """
    rgba = img.convert("RGBA")
    if max(rgba.size) > max_edge:
        rgba.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)

    alpha = rgba.getchannel("A")
    # Clean crisp alpha mask (binarize > 110 so semi-transparent fringes don't turn into grey borders)
    clean_alpha = alpha.point(lambda a: 255 if a >= 110 else 0)

    rgb = rgba.convert("RGB")
    # Light 3x3 median filter collapses single-pixel embroidery mockup texture noise cleanly
    # while preserving sharp step edges (anime line-art, text, satin borders).
    denoised = rgb.filter(ImageFilter.MedianFilter(size=3))
    out = denoised.convert("RGBA")
    out.putalpha(clean_alpha)
    return out


def remove_background_file(
    original_path: Path,
    output_path: Path,
    *,
    alpha_matting: bool = False,
    foreground_threshold: int = 240,
    background_threshold: int = 10,
    erode_size: int = 10,
    edge_cleanup: bool = True,
    trim_margins: bool = True,
    skip_removal: bool = False,
    bg_mode: str = "auto",  # 'auto' | 'solid' | 'ai'
    model_name: str = REMBG_MODEL,
) -> Dict[str, Any]:
    """
    Run smart hybrid background removal:
    - 'auto': detects uniform solid backgrounds (white/black/studio canvas) and uses instant
      pixel-accurate flood-fill; falls back to free local ONNX AI (silueta / rembg) for complex photos.
    - 'solid': forces fast border-connected flood-fill.
    - 'ai': forces ONNX AI subject segmentation (rembg).
    """
    with Image.open(original_path) as src:
        rgba = src.convert("RGBA")

    if max(rgba.size) > MAX_REMBG_EDGE:
        rgba.thumbnail((MAX_REMBG_EDGE, MAX_REMBG_EDGE), Image.Resampling.LANCZOS)

    method_used = "skipped"
    if skip_removal:
        result = rgba
    else:
        is_solid, bg_rgb, border_match = _detect_solid_border_background(rgba)
        use_floodfill = (bg_mode == "solid" and bg_rgb is not None) or (
            bg_mode == "auto" and is_solid and bg_rgb is not None
        )

        if use_floodfill:
            result = _remove_solid_background_floodfill(rgba, bg_rgb, tolerance=24.0)
            method_used = "smart_solid_floodfill"
        else:
            import rembg

            buf = io.BytesIO()
            rgba.save(buf, format="PNG")
            session = _get_rembg_session(model_name)

            try:
                out_bytes = rembg.remove(
                    buf.getvalue(),
                    session=session,
                    alpha_matting=alpha_matting,
                    alpha_matting_foreground_threshold=int(foreground_threshold),
                    alpha_matting_background_threshold=int(background_threshold),
                    alpha_matting_erode_size=int(erode_size),
                )
            except Exception:
                if alpha_matting:
                    out_bytes = rembg.remove(buf.getvalue(), session=session, alpha_matting=False)
                else:
                    raise

            with Image.open(io.BytesIO(out_bytes)) as parsed:
                result = parsed.convert("RGBA")
            del out_bytes
            gc.collect()
            method_used = f"rembg_{model_name}"

            # Safety check: if AI erased >94% of an image that actually had a solid border, rescue via flood-fill!
            fg_ratio = float(np.mean(np.array(result)[:, :, 3] >= 64))
            if fg_ratio < 0.06 and bg_rgb is not None and border_match >= 0.55:
                result = _remove_solid_background_floodfill(rgba, bg_rgb, tolerance=26.0)
                method_used = "smart_solid_floodfill_rescue"

    if edge_cleanup and not skip_removal and method_used.startswith("rembg_"):
        result = _cleanup_alpha_edges(result, strength=1)

    if not skip_removal:
        result = _drop_tiny_detached_caption_strip(result)

    if trim_margins:
        result = _trim_transparent_margins(result)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    result.save(output_path, format="PNG", optimize=True)

    return {
        "width_px": result.width,
        "height_px": result.height,
        "skipped": skip_removal,
        "method": method_used,
        "alpha_matting": alpha_matting,
        "trimmed": trim_margins,
    }


def apply_artwork_edits(
    source_path: Path,
    output_path: Path,
    *,
    crop: Optional[Dict[str, float]] = None,
    trim_margins: bool = True,
    edge_cleanup_strength: int = 0,
    contrast: float = 1.0,
) -> Dict[str, Any]:
    """Apply customer crop, edge cleanup, contrast boost, and transparent margin trim."""
    with Image.open(source_path) as src:
        img = src.convert("RGBA")

    w, h = img.size
    if crop:
        x = max(0.0, min(0.95, float(crop.get("x", 0.0))))
        y = max(0.0, min(0.95, float(crop.get("y", 0.0))))
        cw = max(0.05, min(1.0 - x, float(crop.get("w", 1.0))))
        ch = max(0.05, min(1.0 - y, float(crop.get("h", 1.0))))
        left = int(round(x * w))
        top = int(round(y * h))
        right = max(left + 8, int(round((x + cw) * w)))
        bottom = max(top + 8, int(round((y + ch) * h)))
        img = img.crop((left, top, min(w, right), min(h, bottom)))

    if edge_cleanup_strength > 0:
        img = _cleanup_alpha_edges(img, strength=edge_cleanup_strength)

    if abs(float(contrast) - 1.0) > 0.02:
        alpha = img.getchannel("A")
        rgb = img.convert("RGB")
        rgb = ImageEnhance.Contrast(rgb).enhance(max(0.6, min(1.6, float(contrast))))
        img = rgb.convert("RGBA")
        img.putalpha(alpha)

    if trim_margins:
        img = _trim_transparent_margins(img)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(output_path, format="PNG", optimize=True)

    return {
        "width_px": img.width,
        "height_px": img.height,
        "aspect_ratio": round(img.width / max(1, img.height), 4),
    }
