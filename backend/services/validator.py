"""
Mandatory post-export embroidery machine file validator using pyembroidery.
Follows .agents/skills/machine-file-validation/SKILL.md strictly:
- Verifies binary file signature (rejects fake renamed PNG/SVG/text or empty files)
- Reads every generated .pes / .dst / .jef / .exp back via pyembroidery.read()
- Extracts actual STITCH commands, jumps, trims, color changes, threads, and mm bounds
- Checks placement hoop fit, stitch count bounds, long stitches (> 12 mm), and stitch density
"""

import math
from pathlib import Path
from typing import Any, Dict, List

import pyembroidery

from config import MAX_LONG_STITCH_MM, MAX_STITCH_COUNT, MIN_STITCH_COUNT, PLACEMENT_HOOPS


def _check_file_header(path: Path, expected_ext: str) -> str | None:
    """Return an error string if the raw file header is clearly fake or corrupt."""
    if not path.exists():
        return "Machine file does not exist on disk."
    size = path.stat().st_size
    if size == 0:
        return "Machine file is empty (0 bytes)."

    head = path.read_bytes()[:64]

    # Explicitly reject disguised images / HTML / SVG / JSON
    if head.startswith(b"\x89PNG\r\n\x1a\n") or head.startswith(b"\xff\xd8\xff") or head.startswith(b"RIFF"):
        return "File appears to be a raster image renamed to an embroidery extension."
    stripped = head.lstrip().lower()
    if stripped.startswith(b"<svg") or stripped.startswith(b"<?xml") or stripped.startswith(b"<!doctype") or stripped.startswith(b"<html"):
        return "File appears to be XML/SVG/HTML rather than a binary embroidery stitch file."

    ext = expected_ext.lower().lstrip(".")
    if ext == "pes" and not (head.startswith(b"#PES") or head.startswith(b"#PEC")):
        return "Invalid PES header (expected #PES signature)."
    if ext == "dst" and size < 512:
        return "Invalid DST file (missing 512-byte Tajima header)."

    return None


def validate_machine_file(
    file_path: str | Path,
    placement: str = "left-chest",
    expected_ext: str | None = None,
) -> Dict[str, Any]:
    path = Path(file_path)
    ext = (expected_ext or path.suffix).lower().lstrip(".")
    hoop = PLACEMENT_HOOPS.get(placement, PLACEMENT_HOOPS["left-chest"])

    errors: List[str] = []
    warnings: List[str] = []

    header_err = _check_file_header(path, ext)
    if header_err:
        return {
            "valid": False,
            "format": ext,
            "file_size_bytes": path.stat().st_size if path.exists() else 0,
            "metrics": None,
            "warnings": [],
            "errors": [header_err],
        }

    try:
        pattern = pyembroidery.read(str(path))
    except Exception as exc:
        return {
            "valid": False,
            "format": ext,
            "file_size_bytes": path.stat().st_size,
            "metrics": None,
            "warnings": [],
            "errors": [f"pyembroidery failed to parse .{ext} file: {exc}"],
        }

    if pattern is None or not getattr(pattern, "stitches", None):
        return {
            "valid": False,
            "format": ext,
            "file_size_bytes": path.stat().st_size,
            "metrics": None,
            "warnings": [],
            "errors": [f"Parsed .{ext} file contains no stitch instructions."],
        }

    stitch_count = 0
    jump_count = 0
    trim_count = 0
    color_changes = 0
    long_stitches = 0
    max_stitch_len_mm = 0.0

    prev_x = None
    prev_y = None
    has_prev_needle = False

    for x, y, cmd in pattern.stitches:
        base_cmd = cmd & pyembroidery.COMMAND_MASK
        if base_cmd == pyembroidery.STITCH:
            stitch_count += 1
            if has_prev_needle and prev_x is not None and prev_y is not None:
                dist_mm = math.hypot(x - prev_x, y - prev_y) / 10.0
                if dist_mm > max_stitch_len_mm:
                    max_stitch_len_mm = dist_mm
                if dist_mm > MAX_LONG_STITCH_MM:
                    long_stitches += 1
            prev_x, prev_y = x, y
            has_prev_needle = True
        elif base_cmd == pyembroidery.JUMP:
            jump_count += 1
            prev_x, prev_y = x, y
            has_prev_needle = False
        elif base_cmd == pyembroidery.TRIM:
            trim_count += 1
            has_prev_needle = False
        elif base_cmd in (pyembroidery.COLOR_CHANGE, pyembroidery.NEEDLE_SET):
            color_changes += 1
            has_prev_needle = False
        elif base_cmd in (pyembroidery.STOP, pyembroidery.END):
            has_prev_needle = False

    try:
        min_x, min_y, max_x, max_y = pattern.bounds()
        width_mm = round((max_x - min_x) / 10.0, 2)
        height_mm = round((max_y - min_y) / 10.0, 2)
    except Exception:
        width_mm = 0.0
        height_mm = 0.0

    # Extract preserved thread colors (PES/JEF preserve RGB; DST/EXP store stops only)
    threads = []
    for t in getattr(pattern, "threadlist", []) or []:
        hex_color = None
        try:
            hex_color = t.hex_color()
            if hex_color and not hex_color.startswith("#"):
                hex_color = f"#{hex_color}"
        except Exception:
            hex_color = None
        threads.append(
            {
                "hex": hex_color,
                "description": getattr(t, "description", None),
                "catalog_number": getattr(t, "catalog_number", None),
                "brand": getattr(t, "brand", None),
            }
        )

    # Mandatory production safety checks
    if stitch_count < MIN_STITCH_COUNT:
        errors.append(
            f"Stitch count ({stitch_count}) is below the minimum production threshold ({MIN_STITCH_COUNT})."
        )
    if stitch_count > MAX_STITCH_COUNT:
        errors.append(
            f"Stitch count ({stitch_count:,}) exceeds safe single-run limit ({MAX_STITCH_COUNT:,})."
        )

    if width_mm <= 0.5 or height_mm <= 0.5:
        errors.append(f"Degenerate stitch bounds ({width_mm} x {height_mm} mm).")

    # Allow 2.5 mm tolerance for pull compensation / tie stitches at hoop edge
    max_w = hoop["max_width_mm"] + 2.5
    max_h = hoop["max_height_mm"] + 2.5
    if width_mm > max_w or height_mm > max_h:
        errors.append(
            f"Design dimensions ({width_mm:.1f} x {height_mm:.1f} mm) exceed {hoop['name']} hoop limit."
        )

    if long_stitches > 0:
        warnings.append(
            f"{long_stitches} stitch(es) exceed {MAX_LONG_STITCH_MM:.0f} mm (max {max_stitch_len_mm:.1f} mm); inspect for snag risk on jersey fabric."
        )

    area_mm2 = max(1.0, width_mm * height_mm)
    density = stitch_count / area_mm2
    if density > 4.2:
        warnings.append(
            f"High average stitch density ({density:.2f} stitches/mm²). Use medium cutaway stabilizer on T-shirt knit."
        )

    if ext in ("dst", "exp"):
        warnings.append(
            f"{ext.upper()} files store color-change stops without RGB values; use the thread sheet from the Admin Dashboard when loading spools."
        )

    return {
        "valid": len(errors) == 0,
        "format": ext,
        "file_size_bytes": path.stat().st_size,
        "metrics": {
            "stitch_count": stitch_count,
            "jump_count": jump_count,
            "trim_count": trim_count,
            "color_changes": color_changes,
            "thread_stops": max(1, color_changes + 1),
            "width_mm": width_mm,
            "height_mm": height_mm,
            "max_stitch_length_mm": round(max_stitch_len_mm, 2),
            "density_per_mm2": round(density, 2),
            "threads_in_file": threads,
        },
        "warnings": warnings,
        "errors": errors,
    }
