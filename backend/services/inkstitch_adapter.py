"""
Ink/Stitch v3.3.0 headless CLI adapter (GPL-3.0) for SVG-based embroidery digitization
and multi-format machine file export (DST, PES, JEF, EXP).
Follows .agents/skills/inkstitch-integration/SKILL.md strictly:
- Normalizes SVG width, height, and viewBox explicitly in millimeters (mm)
- Uses vtracer when converting a raster PNG for the Ink/Stitch workflow
- Invokes inkstitch.exe --extension=output --format=<ext> via subprocess (shell=False)
- Renders a real transparent stitch preview PNG directly from pyembroidery needle coordinates
"""

import math
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

import pyembroidery
from PIL import Image, ImageDraw

from config import INKSTITCH_BIN


def normalize_svg_to_mm(svg_path: Path, out_svg_path: Path, width_mm: float, height_mm: Optional[float] = None) -> Dict[str, float]:
    """Normalize SVG width/height/viewBox strictly in mm matching customer physical size."""
    raw = svg_path.read_text(encoding="utf-8")
    ET.register_namespace("", "http://www.w3.org/2000/svg")
    root = ET.fromstring(raw)

    vb = root.attrib.get("viewBox") or root.attrib.get("viewbox")
    if vb:
        parts = [float(x) for x in re.split(r"[\s,]+", vb.strip()) if x]
        if len(parts) == 4 and parts[2] > 0 and parts[3] > 0:
            vb_w, vb_h = parts[2], parts[3]
        else:
            vb_w, vb_h = 100.0, 100.0
    else:
        w_attr = re.sub(r"[^0-9.]+", "", root.attrib.get("width", "100")) or "100"
        h_attr = re.sub(r"[^0-9.]+", "", root.attrib.get("height", "100")) or "100"
        vb_w, vb_h = max(1.0, float(w_attr)), max(1.0, float(h_attr))
        root.set("viewBox", f"0 0 {vb_w} {vb_h}")

    aspect = vb_w / max(1e-3, vb_h)
    if height_mm is None:
        target_w = float(width_mm)
        target_h = target_w / aspect
    else:
        # Fit inside (width_mm, height_mm) preserving aspect ratio
        scale = min(float(width_mm) / vb_w, float(height_mm) / vb_h)
        target_w = vb_w * scale
        target_h = vb_h * scale

    root.set("width", f"{target_w:.2f}mm")
    root.set("height", f"{target_h:.2f}mm")
    out_svg_path.write_text(ET.tostring(root, encoding="unicode", xml_declaration=True), encoding="utf-8")
    return {"width_mm": round(target_w, 2), "height_mm": round(target_h, 2)}


def raster_png_to_svg_vtracer(png_path: Path, out_svg_path: Path, max_colors: int = 6) -> Path:
    """Vectorize cleaned transparent PNG using pre-installed vtracer for Ink/Stitch export."""
    import vtracer

    # Quantize raster to max_colors first on a temporary copy so Ink/Stitch gets clean solid fills
    with Image.open(png_path) as src:
        rgba = src.convert("RGBA")
        if max(rgba.size) > 900:
            rgba.thumbnail((900, 900), Image.Resampling.LANCZOS)

        alpha = rgba.getchannel("A")
        quant_rgb = rgba.convert("RGB").quantize(colors=max(2, min(10, int(max_colors))), method=Image.Quantize.MEDIANCUT)
        quant_rgba = quant_rgb.convert("RGBA")
        quant_rgba.putalpha(alpha.point(lambda a: 255 if a >= 120 else 0))

        temp_png = out_svg_path.with_suffix(".quant.png")
        quant_rgba.save(temp_png, format="PNG")

    try:
        # vtracer >= 1.0.0 uses Config(...) + convert_file(input, output, config)
        if hasattr(vtracer, "Config") and hasattr(vtracer, "convert_file"):
            cfg = vtracer.Config(
                clustering="color-cluster",
                hierarchical="stacked",
                mode="polygon",
                filter_speckle=16,
                color_precision=6,
                layer_difference=16,
                corner_threshold=60,
                length_threshold=4.0,
                splice_threshold=45,
                path_precision=2,
                max_colors=max(2, min(10, int(max_colors))),
            )
            vtracer.convert_file(str(temp_png), str(out_svg_path), cfg)
        elif hasattr(vtracer, "convert_image_to_svg_py"):
            vtracer.convert_image_to_svg_py(
                str(temp_png),
                str(out_svg_path),
                colormode="color",
                hierarchical="stacked",
                mode="polygon",
                filter_speckle=16,
                color_precision=6,
                layer_difference=16,
                corner_threshold=60,
                length_threshold=4.0,
                splice_threshold=45,
                path_precision=2,
            )
        else:
            raise RuntimeError("Installed vtracer package does not expose convert_file or convert_image_to_svg_py.")
    finally:
        if temp_png.exists():
            temp_png.unlink(missing_ok=True)

    return out_svg_path


def render_stitch_preview_from_pattern(machine_file: Path, out_png_path: Path, fallback_colors: Optional[List[str]] = None) -> Path:
    """Render a transparent stitch preview PNG directly from pyembroidery parsed needle moves."""
    pattern = pyembroidery.read(str(machine_file))
    min_x, min_y, max_x, max_y = pattern.bounds()
    span = max(10.0, max_x - min_x, max_y - min_y)
    pad = 25.0
    scale = 760.0 / (span + pad * 2)
    w = max(32, int(math.ceil((max_x - min_x + pad * 2) * scale)))
    h = max(32, int(math.ceil((max_y - min_y + pad * 2) * scale)))

    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")

    palette = []
    for t in getattr(pattern, "threadlist", []) or []:
        try:
            hx = t.hex_color()
            if hx:
                palette.append(hx if hx.startswith("#") else f"#{hx}")
        except Exception:
            pass
    if not palette:
        palette = fallback_colors or ["#1F4BFF", "#F5F5F2", "#EF4444", "#FACC15", "#10B981"]

    def hex_to_rgba(hx: str, alpha: int = 255):
        hx = hx.lstrip("#")
        if len(hx) != 6:
            return (31, 75, 255, alpha)
        return (int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16), alpha)

    thread_idx = 0
    prev = None
    stroke_w = max(2, int(round(3.6 * scale)))

    for x, y, cmd in pattern.stitches:
        base_cmd = cmd & pyembroidery.COMMAND_MASK
        px = (x - min_x + pad) * scale
        py = (y - min_y + pad) * scale
        if base_cmd in (pyembroidery.COLOR_CHANGE, pyembroidery.NEEDLE_SET):
            thread_idx += 1
            prev = None
            continue
        if base_cmd != pyembroidery.STITCH:
            prev = (px, py)
            continue
        if prev is not None:
            col_hex = palette[thread_idx % len(palette)]
            r, g, b, _ = hex_to_rgba(col_hex)
            # Subtle shadow under stitch + lit thread core
            draw.line([(prev[0] + 1, prev[1] + 1), (px + 1, py + 1)], fill=(0, 0, 0, 80), width=stroke_w)
            draw.line([prev, (px, py)], fill=(r, g, b, 250), width=stroke_w)
        prev = (px, py)

    img.save(out_png_path, format="PNG", optimize=True)
    return out_png_path


def export_with_inkstitch(
    svg_source_path: Path,
    output_dir: Path,
    *,
    width_mm: float,
    height_mm: Optional[float] = None,
    formats: Iterable[str] = ("pes", "dst", "jef", "exp"),
    timeout_sec: int = 75,
) -> Dict[str, Any]:
    """Run Ink/Stitch v3.3.0 headless CLI on a normalized SVG to export real machine files."""
    if not INKSTITCH_BIN.exists():
        raise FileNotFoundError(f"Ink/Stitch binary not found at {INKSTITCH_BIN}")

    output_dir.mkdir(parents=True, exist_ok=True)
    exported: Dict[str, str] = {}
    warnings: List[Dict[str, str]] = []

    with tempfile.TemporaryDirectory(prefix="inkstitch_job_") as tmpdir:
        tmp_path = Path(tmpdir)
        norm_svg = tmp_path / "normalized.svg"
        dims = normalize_svg_to_mm(svg_source_path, norm_svg, width_mm=width_mm, height_mm=height_mm)

        for fmt in formats:
            ext = str(fmt).lower().lstrip(".")
            out_file = output_dir / f"design.{ext}"
            cmd = [
                str(INKSTITCH_BIN),
                "--extension=output",
                f"--format={ext}",
                str(norm_svg),
            ]
            proc = subprocess.run(
                cmd,
                cwd=str(tmp_path),
                capture_output=True,
                shell=False,
                timeout=timeout_sec,
            )
            if proc.returncode != 0:
                stderr_txt = proc.stderr.decode("utf-8", errors="replace").strip()
                raise RuntimeError(
                    f"Ink/Stitch failed exporting .{ext} (exit {proc.returncode}): {stderr_txt or 'Unknown error'}"
                )
            if not proc.stdout or len(proc.stdout) < 16:
                stderr_txt = proc.stderr.decode("utf-8", errors="replace").strip()
                raise RuntimeError(
                    f"Ink/Stitch returned empty .{ext} output. {stderr_txt}"
                )
            out_file.write_bytes(proc.stdout)
            exported[ext] = str(out_file)

            stderr_msg = proc.stderr.decode("utf-8", errors="replace").strip()
            if stderr_msg and len(warnings) < 4:
                # Filter out harmless GTK/theme info lines
                useful = [
                    ln.strip()
                    for ln in stderr_msg.splitlines()
                    if ln.strip() and "Gtk" not in ln and "DeprecationWarning" not in ln
                ]
                if useful:
                    warnings.append({"code": f"inkstitch-{ext}", "message": useful[0][:200]})

    # Render stitch simulation preview directly from validated PES (color-preserving) or first format
    preview_src = Path(exported.get("pes") or next(iter(exported.values())))
    preview_png = output_dir / "stitch_preview.png"
    render_stitch_preview_from_pattern(preview_src, preview_png)

    return {
        "ok": True,
        "engine": "inkstitch",
        "files": exported,
        "preview_png_path": str(preview_png),
        "normalized_dimensions": dims,
        "warnings": warnings,
    }
