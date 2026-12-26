"""
Background removal (rembg) and customer artwork editing service.
Follows .agents/skills/background-removal/SKILL.md:
- Reuses a single ONNX session per worker process
- Downscales > 2048px before inference to avoid OOM / slow CPU runs
- Supports optional alpha matting, edge cleanup, cropping, contrast adjustment, and transparent trim
"""

import gc
import io
import threading
from pathlib import Path
from typing import Any, Dict, Optional

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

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
            # Keep only 1 ONNX session resident and disable arena hoarding for 512MB-1GB cloud containers
            _REMBG_SESSIONS.clear()
            sess_opts = ort.SessionOptions()
            sess_opts.intra_op_num_threads = 2
            sess_opts.inter_op_num_threads = 1
            sess_opts.enable_cpu_mem_arena = False
            sess_opts.enable_mem_pattern = False
            _REMBG_SESSIONS[model_name] = rembg.new_session(model_name, sess_opts=sess_opts)
        return _REMBG_SESSIONS[model_name]


def _trim_transparent_margins(img: Image.Image, pad_ratio: float = 0.03) -> Image.Image:
    rgba = img.convert("RGBA")
    alpha = rgba.getchannel("A")
    # Treat ultra-faint residual noise (< 14 alpha) as empty margin
    clean_alpha = alpha.point(lambda a: 255 if a >= 14 else 0)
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
    """Clean semi-transparent halo noise around removed edges for sharper digitization."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    alpha = arr[:, :, 3]

    # Remove faint halo pixels (< 48) and solidify near-opaque core (> 215)
    cutoff = 38 + min(3, max(0, strength)) * 14
    alpha = np.where(alpha < cutoff, 0, alpha)
    alpha = np.where(alpha > 215, 255, alpha)
    arr[:, :, 3] = alpha
    out = Image.fromarray(arr, mode="RGBA")

    if strength >= 2:
        # Mild 1px morphological erosion on alpha to strip background color fringe
        a_ch = out.getchannel("A").filter(ImageFilter.MinFilter(3))
        out.putalpha(a_ch)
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
    model_name: str = REMBG_MODEL,
) -> Dict[str, Any]:
    """Run rembg (or skip if already transparent) and write RGBA PNG to output_path."""
    with Image.open(original_path) as src:
        rgba = src.convert("RGBA")

    if max(rgba.size) > MAX_REMBG_EDGE:
        rgba.thumbnail((MAX_REMBG_EDGE, MAX_REMBG_EDGE), Image.Resampling.LANCZOS)

    if skip_removal:
        result = rgba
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
            # Retry without alpha matting if pymatting struggles on very flat masks
            if alpha_matting:
                out_bytes = rembg.remove(buf.getvalue(), session=session, alpha_matting=False)
            else:
                raise

        with Image.open(io.BytesIO(out_bytes)) as parsed:
            result = parsed.convert("RGBA")
        del out_bytes
        gc.collect()

    if edge_cleanup and not skip_removal:
        result = _cleanup_alpha_edges(result, strength=1)

    if trim_margins:
        result = _trim_transparent_margins(result)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    result.save(output_path, format="PNG", optimize=True)

    return {
        "width_px": result.width,
        "height_px": result.height,
        "skipped": skip_removal,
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
