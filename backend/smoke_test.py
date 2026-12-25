"""
End-to-end automated smoke test for MakeIt AI Embroidery Backend:
1. Security & quality analysis (disguised file, low-res, photo complexity, SVG XSS sanitization)
2. PNG -> rembg background removal -> Lilo (.pes, .dst, .jef, .exp + stitch_preview.png) -> pyembroidery validation
3. SVG -> Ink/Stitch v3.3.0 (.dst, .pes + stitch_preview.png) -> pyembroidery validation
4. Negative validator checks (renamed PNG->PES, 0-byte DST, oversized hoop check)
5. Dynamic NPR pricing calculation
"""

import io
import json
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

BACKEND_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BACKEND_DIR))

from config import PLACEMENT_HOOPS
from database import get_pricing_rules, init_db
from main import _load_thread_palette, _run_lilo_worker
from services.bg_removal import remove_background_file
from services.inkstitch_adapter import export_with_inkstitch
from services.pricing import calculate_dynamic_price
from services.quality import ArtworkValidationError, validate_and_analyze_upload
from services.validator import validate_machine_file


def make_sample_badge_png(size: int = 512) -> bytes:
    """Create a crisp 3-color geometric mountain crest on a solid light-gray background."""
    img = Image.new("RGB", (size, size), (238, 240, 242))
    draw = ImageDraw.Draw(img)
    # Dark shield circle
    draw.ellipse((64, 64, size - 64, size - 64), fill=(24, 28, 38), outline=(31, 75, 255), width=22)
    # White mountain peaks
    draw.polygon([(125, 345), (225, 175), (285, 255), (335, 165), (395, 345)], fill=(245, 245, 242))
    # Golden sun
    draw.ellipse((270, 125, 330, 185), fill=(250, 204, 21))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def make_sample_svg() -> str:
    return """<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="80mm" height="80mm">
  <rect x="10" y="10" width="80" height="80" rx="12" fill="#1F4BFF"/>
  <polygon points="22,74 44,30 56,52 68,26 82,74" fill="#F5F5F2"/>
  <circle cx="34" cy="30" r="7" fill="#FACC15"/>
</svg>
"""


def run_all_tests():
    init_db()
    print("=== 1. Security & Image Quality Checks ===")
    # 1a. Disguised HTML renamed to .png must fail
    try:
        validate_and_analyze_upload(b"<html><body>not a png</body></html>", "evil.png")
        raise AssertionError("Disguised HTML should have failed validation!")
    except ArtworkValidationError as err:
        assert err.code == "INVALID_FILE_TYPE", f"Unexpected code: {err.code}"
        print("  [PASS] Disguised HTML rejected:", err.code)

    # 1b. Tiny 50x50 image triggers LOW_RESOLUTION warning
    tiny = Image.new("RGB", (50, 50), (31, 75, 255))
    tbuf = io.BytesIO()
    tiny.save(tbuf, format="PNG")
    tiny_res = validate_and_analyze_upload(tbuf.getvalue(), "tiny.png", target_width_mm=100.0)
    codes = [w["code"] for w in tiny_res["report"]["warnings"]]
    assert "LOW_RESOLUTION" in codes, f"Expected LOW_RESOLUTION in {codes}"
    print("  [PASS] 50x50px low-res warning triggered:", tiny_res["report"]["effective_dpi"], "DPI")

    # 1c. Noisy multi-color photo triggers PHOTOGRAPHIC_COMPLEXITY notice
    rng = np.random.default_rng(42)
    noisy = Image.fromarray(rng.integers(0, 256, size=(240, 240, 3), dtype=np.uint8), mode="RGB")
    nbuf = io.BytesIO()
    noisy.save(nbuf, format="PNG")
    photo_res = validate_and_analyze_upload(nbuf.getvalue(), "photo.png", target_width_mm=100.0)
    pcodes = [w["code"] for w in photo_res["report"]["warnings"]]
    assert "PHOTOGRAPHIC_COMPLEXITY" in pcodes, f"Expected PHOTOGRAPHIC_COMPLEXITY in {pcodes}"
    print("  [PASS] Photographic complexity notice triggered (score:", photo_res["report"]["suitability_score"], ")")

    # 1d. SVG XSS <script> sanitization
    evil_svg = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><script>alert(1)</script><rect width="80" height="80" fill="#000" onclick="evil()"/></svg>'
    svg_res = validate_and_analyze_upload(evil_svg, "badge.svg")
    cleaned = svg_res["sanitized_bytes"].decode("utf-8")
    assert "<script" not in cleaned and "onclick" not in cleaned
    print("  [PASS] SVG script & event handler stripped cleanly")

    print("\n=== 2. Thread Catalogue Check (Lilo) ===")
    palette = _load_thread_palette()
    assert len(palette["threads"]) > 20, "Expected real Brother thread catalogue"
    print(f"  [PASS] Loaded {len(palette['threads'])} real threads ({palette['label']})")

    with tempfile.TemporaryDirectory(prefix="makeit_smoke_") as tmp:
        tmp_dir = Path(tmp)

        print("\n=== 3. PNG -> rembg -> Lilo (.pes/.dst/.jef/.exp) -> pyembroidery ===")
        orig_png = tmp_dir / "original.png"
        orig_png.write_bytes(make_sample_badge_png(512))
        trans_png = tmp_dir / "transparent.png"

        bg_info = remove_background_file(orig_png, trans_png, trim_margins=True, edge_cleanup=True)
        with Image.open(trans_png) as check_img:
            assert check_img.mode == "RGBA", f"Expected RGBA, got {check_img.mode}"
            alpha_arr = np.asarray(check_img)[:, :, 3]
            assert int(alpha_arr[0, 0]) == 0, "Expected transparent corner after rembg"
        print(f"  [PASS] rembg produced RGBA transparent PNG ({bg_info['width_px']}x{bg_info['height_px']}px)")

        lilo_out = tmp_dir / "lilo_out"
        lilo_res = _run_lilo_worker(
            source_path=trans_png,
            is_svg=False,
            output_dir=lilo_out,
            placement="left-chest",
            width_mm=85.0,
            height_mm=85.0,
            max_colors=4,
            thread_overrides={"0": {"hex": "#1f4bff", "name": "MakeIt Cobalt"}},
            formats=["pes", "dst", "jef", "exp"],
        )
        assert Path(lilo_res["previewPngPath"]).exists(), "Missing Lilo stitch_preview.png"
        print(
            f"  [PASS] Lilo generated {lilo_res['stats']['stitchCount']:,} stitches "
            f"({lilo_res['stats']['widthMm']} x {lilo_res['stats']['heightMm']} mm, "
            f"{lilo_res['stats']['threadCount']} threads, ~{lilo_res['stats']['estimatedMinutes']} min)"
        )

        for ext, fpath in lilo_res["files"].items():
            rep = validate_machine_file(fpath, placement="left-chest", expected_ext=ext)
            assert rep["valid"], f"Lilo .{ext} failed pyembroidery validation: {rep['errors']}"
            m = rep["metrics"]
            print(
                f"  [PASS] pyembroidery validated Lilo .{ext.upper()}: "
                f"{m['stitch_count']:,} stitches, {m['width_mm']} x {m['height_mm']} mm, "
                f"{m['color_changes']} color changes ({rep['file_size_bytes']:,} bytes)"
            )

        print("\n=== 4. SVG -> Ink/Stitch v3.3.0 (.dst/.pes) -> pyembroidery ===")
        svg_file = tmp_dir / "crest.svg"
        svg_file.write_text(make_sample_svg(), encoding="utf-8")
        ink_out = tmp_dir / "ink_out"
        ink_res = export_with_inkstitch(
            svg_file,
            ink_out,
            width_mm=80.0,
            height_mm=80.0,
            formats=("dst", "pes"),
        )
        assert Path(ink_res["preview_png_path"]).exists(), "Missing Ink/Stitch preview PNG"
        for ext, fpath in ink_res["files"].items():
            rep = validate_machine_file(fpath, placement="left-chest", expected_ext=ext)
            assert rep["valid"], f"Ink/Stitch .{ext} failed pyembroidery validation: {rep['errors']}"
            m = rep["metrics"]
            print(
                f"  [PASS] pyembroidery validated Ink/Stitch .{ext.upper()}: "
                f"{m['stitch_count']:,} stitches, {m['width_mm']} x {m['height_mm']} mm "
                f"({rep['file_size_bytes']:,} bytes)"
            )

        print("\n=== 5. Negative Machine File Validation Checks ===")
        fake_pes = tmp_dir / "fake.pes"
        fake_pes.write_bytes(orig_png.read_bytes())
        fake_rep = validate_machine_file(fake_pes, placement="left-chest", expected_ext="pes")
        assert not fake_rep["valid"], "Renamed PNG->PES should have been rejected!"
        print("  [PASS] Renamed PNG->PES rejected:", fake_rep["errors"][0])

        empty_dst = tmp_dir / "empty.dst"
        empty_dst.write_bytes(b"")
        empty_rep = validate_machine_file(empty_dst, placement="left-chest", expected_ext="dst")
        assert not empty_rep["valid"], "0-byte DST should have been rejected!"
        print("  [PASS] 0-byte DST rejected:", empty_rep["errors"][0])

        # Generate an oversized 140mm design and validate against left-chest (100x100mm) -> must fail hoop bounds
        big_out = tmp_dir / "big_out"
        big_res = _run_lilo_worker(
            source_path=trans_png,
            is_svg=False,
            output_dir=big_out,
            placement="back-print",
            width_mm=145.0,
            height_mm=145.0,
            max_colors=3,
            thread_overrides={},
            formats=["pes"],
        )
        hoop_rep = validate_machine_file(big_res["files"]["pes"], placement="left-chest", expected_ext="pes")
        assert not hoop_rep["valid"], "145mm design should fail 100x100mm left-chest hoop validation!"
        print("  [PASS] Oversized design rejected for left-chest hoop:", hoop_rep["errors"][0])

        print("\n=== 6. Dynamic Pricing Engine ===")
        rules = get_pricing_rules()
        price = calculate_dynamic_price(
            garment_type="tshirt",
            stitch_count=lilo_res["stats"]["stitchCount"],
            thread_count=lilo_res["stats"]["threadCount"],
            width_mm=lilo_res["stats"]["widthMm"],
            height_mm=lilo_res["stats"]["heightMm"],
            rules=rules,
        )
        assert price["total_npr"] > rules["tshirt_base_price"]
        print(
            f"  [PASS] Dynamic NPR price calculated: NPR {price['total_npr']:,} "
            f"(Base {price['base_garment_npr']} + Stitches {price['stitch_fee_npr']} + "
            f"Colors {price['color_fee_npr']} + Tier {price['size_tier_fee_npr']} + Setup {price['setup_fee_npr']})"
        )

    print("\nALL END-TO-END SMOKE TESTS PASSED!")


if __name__ == "__main__":
    run_all_tests()
