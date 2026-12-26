"""
Pre-upload security validation and embroidery suitability analysis.
Follows .agents/skills/image-quality/SKILL.md strictly:
- Magic-byte verification (rejects disguised .exe/.html/corrupt files)
- SVG sanitization (strips <script>, event handlers, external <image href>, foreignObject)
- Decompression-bomb guard & 10 MB upload cap
- Resolution / effective DPI checks, photographic complexity notice, thin detail hints
"""

import io
import re
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Tuple

import numpy as np
from PIL import Image

from config import MAX_IMAGE_PIXELS, MAX_UPLOAD_BYTES

Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

ALLOWED_RASTER_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
ALLOWED_SVG_EXTS = {".svg"}
ALLOWED_EXTS = ALLOWED_RASTER_EXTS | ALLOWED_SVG_EXTS


class ArtworkValidationError(ValueError):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def sanitize_filename(name: str) -> str:
    base = re.sub(r"[^A-Za-z0-9._-]+", "_", (name or "artwork.png").strip())
    base = base.strip("._") or "artwork.png"
    return base[:96]


def _detect_magic(data: bytes) -> Tuple[str, str]:
    """Return (kind, mime) strictly from magic bytes."""
    if len(data) < 12:
        raise ArtworkValidationError("EMPTY_OR_TRUNCATED", "File is empty or truncated.")
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png", "image/png"
    if data[:3] == b"\xff\xd8\xff":
        return "jpg", "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp", "image/webp"

    # Check SVG text signature safely
    head = data[:1024].lstrip(b"\xef\xbb\xbf \t\r\n").lower()
    if head.startswith(b"<svg") or (head.startswith(b"<?xml") and b"<svg" in data[:4096].lower()):
        return "svg", "image/svg+xml"

    raise ArtworkValidationError(
        "INVALID_FILE_TYPE",
        "Unsupported or disguised file format. Upload a valid PNG, JPG, WebP, or SVG image.",
    )


def sanitize_svg_bytes(data: bytes) -> bytes:
    """Strip unsafe SVG elements (<script>, <foreignObject>, external <image>, on* handlers)."""
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ArtworkValidationError("INVALID_SVG_ENCODING", "SVG must be valid UTF-8 text.") from exc

    # Block XXE / DOCTYPE entity expansion attacks
    if re.search(r"<!\s*ENTITY", text, flags=re.IGNORECASE):
        raise ArtworkValidationError("UNSAFE_SVG", "SVG contains disallowed XML entities.")

    try:
        root = ET.fromstring(text)
    except ET.ParseError as exc:
        raise ArtworkValidationError("MALFORMED_SVG", f"SVG XML could not be parsed: {exc}") from exc

    local_root = root.tag.split("}")[-1].lower()
    if local_root != "svg":
        raise ArtworkValidationError("INVALID_SVG_ROOT", "File root element is not <svg>.")

    blocked_tags = {"script", "foreignobject", "iframe", "object", "embed", "audio", "video"}

    def _clean(elem: ET.Element) -> None:
        # Remove dangerous attributes
        for attr in list(elem.attrib.keys()):
            al = attr.split("}")[-1].lower()
            val = (elem.attrib.get(attr) or "").strip().lower()
            if al.startswith("on"):
                del elem.attrib[attr]
            elif al in {"href", "xlink:href"} and (
                val.startswith("javascript:") or val.startswith("http://") or val.startswith("https://") or val.startswith("file:")
            ):
                del elem.attrib[attr]
            elif al == "style" and ("javascript:" in val or "url(http" in val):
                del elem.attrib[attr]

        for child in list(elem):
            ctag = child.tag.split("}")[-1].lower()
            if ctag in blocked_tags or ctag == "image":
                elem.remove(child)
            else:
                _clean(child)

    _clean(root)
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def validate_and_analyze_upload(
    data: bytes,
    filename: str,
    target_width_mm: float = 85.0,
) -> Dict[str, Any]:
    if not data:
        raise ArtworkValidationError("EMPTY_FILE", "Uploaded file is empty.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise ArtworkValidationError(
            "FILE_TOO_LARGE",
            f"File exceeds the 10 MB upload limit ({len(data) / (1024 * 1024):.1f} MB received).",
        )

    safe_name = sanitize_filename(filename)
    kind, mime = _detect_magic(data)

    warnings: List[Dict[str, str]] = []

    if kind == "svg":
        cleaned_svg = sanitize_svg_bytes(data)
        root = ET.fromstring(cleaned_svg)
        vb = root.attrib.get("viewBox") or root.attrib.get("viewbox") or ""
        vb_parts = [float(x) for x in re.split(r"[\s,]+", vb.strip()) if x] if vb.strip() else []
        w_val = vb_parts[2] if len(vb_parts) == 4 else 100.0
        h_val = vb_parts[3] if len(vb_parts) == 4 else 100.0

        warnings.append(
            {
                "severity": "info",
                "code": "SVG_CLEAN_VECTOR",
                "message": "Vector SVG detected. Background removal is optional and can be skipped.",
            }
        )

        return {
            "kind": "svg",
            "mime": mime,
            "sanitized_bytes": cleaned_svg,
            "safe_filename": safe_name if safe_name.lower().endswith(".svg") else f"{safe_name}.svg",
            "report": {
                "width_px": int(round(w_val)),
                "height_px": int(round(h_val)),
                "aspect_ratio": round(w_val / max(1.0, h_val), 4),
                "has_transparency": True,
                "can_skip_bg_removal": True,
                "effective_dpi": 300,
                "is_photographic": False,
                "estimated_colors": 0,
                "suitability_score": 96,
                "suitability_label": "Excellent for embroidery",
                "warnings": warnings,
            },
        }

    # Verify raster bytes & decompression bomb guard
    try:
        with Image.open(io.BytesIO(data)) as probe:
            probe.verify()
    except Image.DecompressionBombError as exc:
        raise ArtworkValidationError(
            "DECOMPRESSION_BOMB",
            "Image pixel dimensions exceed safe processing limits (max 25 megapixels).",
        ) from exc
    except Exception as exc:
        raise ArtworkValidationError(
            "CORRUPT_IMAGE",
            "Image appears corrupted or is not a valid PNG, JPG, or WebP file.",
        ) from exc

    with Image.open(io.BytesIO(data)) as img:
        width_px, height_px = img.size
        if width_px < 16 or height_px < 16:
            raise ArtworkValidationError("IMAGE_TOO_SMALL", "Image dimensions must be at least 16 x 16 pixels.")
        if width_px * height_px > MAX_IMAGE_PIXELS:
            raise ArtworkValidationError("DECOMPRESSION_BOMB", "Image exceeds 25 megapixel safety limit.")

        # Downsample BEFORE converting to RGBA/NumPy so large uploads use ~250 KB instead of 200 MB RAM
        sample_img = img.copy()
        sample_img.thumbnail((256, 256), Image.Resampling.BILINEAR)
        sample_rgba = sample_img.convert("RGBA")
        s_arr = np.asarray(sample_rgba)

    # Check existing transparency (percentage of pixels with alpha < 240)
    alpha = s_arr[:, :, 3]
    transparent_ratio = float(np.mean(alpha < 240))
    has_transparency = transparent_ratio > 0.03

    # Effective DPI at customer's target embroidery width
    target_inches = max(0.5, float(target_width_mm) / 25.4)
    effective_dpi = int(round(width_px / target_inches))

    fg_mask = s_arr[:, :, 3] > 32
    fg_rgb = s_arr[fg_mask][:, :3] if np.any(fg_mask) else s_arr[:, :, :3].reshape(-1, 3)

    # Quantize to 5-bit buckets to count perceptual color richness
    buckets = (fg_rgb[:, 0].astype(np.int32) >> 3) * 1024 + (fg_rgb[:, 1].astype(np.int32) >> 3) * 32 + (
        fg_rgb[:, 2].astype(np.int32) >> 3
    )
    unique_buckets = int(len(np.unique(buckets)))

    # Edge variance / gradient richness check
    gray = (
        0.299 * s_arr[:, :, 0].astype(np.float32)
        + 0.587 * s_arr[:, :, 1].astype(np.float32)
        + 0.114 * s_arr[:, :, 2].astype(np.float32)
    )
    gx = np.abs(np.diff(gray, axis=1))
    gy = np.abs(np.diff(gray, axis=0))
    high_freq_ratio = float(np.mean(gx > 22) + np.mean(gy > 22)) / 2.0

    is_photographic = unique_buckets > 240 or (unique_buckets > 135 and high_freq_ratio > 0.22)
    score = 95

    if effective_dpi < 150:
        score -= 25
        warnings.append(
            {
                "severity": "warning",
                "code": "LOW_RESOLUTION",
                "message": (
                    f"Low resolution ({width_px} x {height_px} px, ~{effective_dpi} DPI at "
                    f"{int(round(target_width_mm))} mm). Upload artwork at least 600 px wide for sharper stitch edges."
                ),
            }
        )

    if is_photographic:
        score -= 28
        warnings.append(
            {
                "severity": "warning",
                "code": "PHOTOGRAPHIC_COMPLEXITY",
                "message": (
                    "This image looks photographic or contains smooth color gradients. Flat logos, bold text, "
                    "and clean graphics auto-digitize best; complex photos will be color-reduced and may need "
                    "manual cleanup or studio digitizer review."
                ),
            }
        )
    elif unique_buckets > 70:
        score -= 10
        warnings.append(
            {
                "severity": "info",
                "code": "MULTI_COLOR_REDUCTION",
                "message": (
                    "Artwork contains many shades and will be simplified into your chosen thread count "
                    "(2 to 10 threads) during digitization."
                ),
            }
        )

    if high_freq_ratio > 0.28:
        score -= 10
        warnings.append(
            {
                "severity": "warning",
                "code": "FINE_DETAILS",
                "message": (
                    "Very fine strokes or tiny text (< 1.2 mm) may merge or drop out with standard 40wt "
                    "embroidery thread. Consider increasing design size or simplifying thin lines."
                ),
            }
        )

    if has_transparency:
        warnings.append(
            {
                "severity": "info",
                "code": "ALREADY_TRANSPARENT",
                "message": "Transparent background detected. You can skip AI background removal or run cleanup if needed.",
            }
        )

    score = max(35, min(98, score))
    if score >= 80:
        label = "Great for embroidery"
    elif score >= 60:
        label = "Good with color simplification"
    else:
        label = "Best reviewed before stitching"

    return {
        "kind": kind,
        "mime": mime,
        "sanitized_bytes": data,
        "safe_filename": safe_name,
        "report": {
            "width_px": width_px,
            "height_px": height_px,
            "aspect_ratio": round(width_px / max(1, height_px), 4),
            "has_transparency": has_transparency,
            "can_skip_bg_removal": has_transparency,
            "effective_dpi": effective_dpi,
            "is_photographic": is_photographic,
            "estimated_colors": min(999, unique_buckets),
            "suitability_score": score,
            "suitability_label": label,
            "warnings": warnings,
        },
    }
