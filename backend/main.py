"""
MakeIt AI-Powered Embroidery Backend (FastAPI + SQLite + Async Job Workers).
Integrates:
- Image security & suitability analysis (services/quality.py)
- AI Background removal via rembg (services/bg_removal.py)
- Real digitization via @lilo/engine Node worker (workers/lilo_bridge.mjs)
- SVG & secondary export via Ink/Stitch v3.3.0 CLI (services/inkstitch_adapter.py)
- Mandatory post-export validation via pyembroidery (services/validator.py)
- Dynamic configurable NPR pricing (services/pricing.py)
"""

import asyncio
import base64
import gc
import hashlib
import hmac
import json
import secrets
import shutil
import subprocess
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from PIL import Image
from pydantic import BaseModel, Field

from config import (
    ADMIN_API_KEY,
    ADMIN_COOKIE_SECURE,
    ADMIN_EMAIL,
    ADMIN_OTP_TTL_SECONDS,
    ADMIN_PASSWORD,
    ADMIN_SESSION_SECRET,
    ADMIN_SESSION_TTL_SECONDS,
    ADMIN_USERNAME,
    ALLOWED_ORIGINS,
    CATALOG_DIR,
    DESIGNS_DIR,
    DIST_DIR,
    INKSTITCH_BIN,
    LILO_BRIDGE_SCRIPT,
    MAX_UPLOAD_BYTES,
    ORDER_STATUSES,
    PLACEMENT_HOOPS,
    PREMADE_DIR,
    PUBLIC_APP_URL,
    REMBG_MODEL,
    STARTER_PACK_DIR,
    SUPPORTED_EXPORT_FORMATS,
)
from database import (
    create_admin_email_challenge,
    create_design,
    create_job,
    create_order,
    delete_catalog_design,
    delete_premade_product,
    find_orders_for_tracking,
    get_active_admin_challenge_by_token_hash,
    get_catalog_design,
    get_design,
    get_job,
    get_latest_active_admin_challenge,
    get_order,
    get_premade_product,
    get_pricing_rules,
    get_user_profile,
    increment_admin_challenge_attempts,
    init_db,
    list_catalog_state,
    list_orders,
    list_premade_state,
    mark_admin_challenge_used,
    restore_catalog_builtins,
    restore_premade_builtins,
    save_pricing_rules,
    seed_starter_pack,
    update_design_fields,
    update_job,
    update_order_status,
    upsert_catalog_design,
    upsert_premade_product,
    upsert_user_profile,
    utc_now_iso,
)
from services.bg_removal import apply_artwork_edits, prepare_for_digitization, remove_background_file
from services.inkstitch_adapter import (
    export_with_inkstitch,
    raster_png_to_svg_vtracer,
    render_stitch_preview_from_pattern,
)
from services.mailer import send_admin_verification_email
from services.pricing import calculate_dynamic_price
from services.pro_digitizer import digitize_artwork_pro
from services.quality import ArtworkValidationError, validate_and_analyze_upload
from services.validator import validate_machine_file

init_db()
seed_starter_pack()

app = FastAPI(
    title="MakeIt Embroidery Engine API",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serialized worker queue so heavy ONNX (rembg) and Node (Lilo) jobs never overlap and OOM cloud containers
EXECUTOR = ThreadPoolExecutor(max_workers=1, thread_name_prefix="makeit-worker")

_THREADS_CACHE: Optional[Dict[str, Any]] = None
_THREADS_LOCK = threading.Lock()


# ================= Security, Signed HttpOnly Sessions & Rate Limiting =================

ADMIN_SESSION_COOKIE = "makeit_admin_session"
_LOGIN_ATTEMPTS: Dict[str, List[float]] = {}
_EMAIL_OTP_REQUESTS: Dict[str, List[float]] = {}
_LOGIN_LOCK = threading.Lock()
LOGIN_MAX_ATTEMPTS = 5
LOGIN_WINDOW_SECONDS = 300
EMAIL_OTP_MAX_REQUESTS = 5
EMAIL_OTP_WINDOW_SECONDS = 600


def _hash_challenge_secret(raw_value: str) -> str:
    return hmac.new(
        ADMIN_SESSION_SECRET.encode("utf-8"),
        raw_value.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _check_email_otp_rate_limit(client_ip: str) -> None:
    now = time.time()
    with _LOGIN_LOCK:
        recent = [
            ts
            for ts in _EMAIL_OTP_REQUESTS.get(client_ip, [])
            if now - ts < EMAIL_OTP_WINDOW_SECONDS
        ]
        _EMAIL_OTP_REQUESTS[client_ip] = recent
        if len(recent) >= EMAIL_OTP_MAX_REQUESTS:
            wait_sec = int(EMAIL_OTP_WINDOW_SECONDS - (now - recent[0]))
            raise HTTPException(
                status_code=429,
                detail=f"Too many verification email requests. Try again in {max(1, wait_sec)} seconds.",
            )
        recent.append(now)


def _set_admin_session_cookie(response: Response, subject: str) -> None:
    token = _sign_admin_token(subject)
    response.set_cookie(
        key=ADMIN_SESSION_COOKIE,
        value=token,
        max_age=ADMIN_SESSION_TTL_SECONDS,
        httponly=True,
        samesite="strict",
        secure=ADMIN_COOKIE_SECURE,
        path="/api",
    )


def _sign_admin_token(username: str) -> str:
    exp = int(time.time()) + ADMIN_SESSION_TTL_SECONDS
    raw_payload = f"{username}|{exp}".encode("utf-8")
    b64_payload = base64.urlsafe_b64encode(raw_payload).decode("ascii")
    sig = hmac.new(
        ADMIN_SESSION_SECRET.encode("utf-8"),
        b64_payload.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    return f"{b64_payload}.{sig}"


def _verify_admin_token(token: Optional[str]) -> Optional[str]:
    if not token or "." not in token:
        return None
    try:
        b64_payload, provided_sig = token.split(".", 1)
        expected_sig = hmac.new(
            ADMIN_SESSION_SECRET.encode("utf-8"),
            b64_payload.encode("ascii"),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(provided_sig, expected_sig):
            return None
        decoded = base64.urlsafe_b64decode(b64_payload.encode("ascii")).decode("utf-8")
        username, exp_str = decoded.rsplit("|", 1)
        if int(exp_str) < int(time.time()):
            return None
        return username
    except Exception:
        return None


def _check_login_rate_limit(client_ip: str) -> None:
    now = time.time()
    with _LOGIN_LOCK:
        recent = [ts for ts in _LOGIN_ATTEMPTS.get(client_ip, []) if now - ts < LOGIN_WINDOW_SECONDS]
        _LOGIN_ATTEMPTS[client_ip] = recent
        if len(recent) >= LOGIN_MAX_ATTEMPTS:
            wait_sec = int(LOGIN_WINDOW_SECONDS - (now - recent[0]))
            raise HTTPException(
                status_code=429,
                detail=f"Too many failed login attempts. Try again in {max(1, wait_sec)} seconds.",
            )


def _record_login_failure(client_ip: str) -> None:
    now = time.time()
    with _LOGIN_LOCK:
        recent = [ts for ts in _LOGIN_ATTEMPTS.get(client_ip, []) if now - ts < LOGIN_WINDOW_SECONDS]
        recent.append(now)
        _LOGIN_ATTEMPTS[client_ip] = recent


def _clear_login_failures(client_ip: str) -> None:
    with _LOGIN_LOCK:
        _LOGIN_ATTEMPTS.pop(client_ip, None)


def require_admin(
    request: Request,
    x_admin_key: Optional[str] = Header(default=None, alias="X-Admin-Key"),
) -> str:
    # 1. Primary browser auth: HttpOnly signed session cookie (invisible to JS/XSS)
    cookie_user = _verify_admin_token(request.cookies.get(ADMIN_SESSION_COOKIE))
    if cookie_user:
        return cookie_user
    # 2. Secondary programmatic auth: X-Admin-Key header
    if x_admin_key and secrets.compare_digest(x_admin_key.strip(), ADMIN_API_KEY):
        return ADMIN_USERNAME
    raise HTTPException(status_code=401, detail="Admin authentication required.")


class AdminLoginRequest(BaseModel):
    username: str
    password: str


class AdminEmailChallengeRequest(BaseModel):
    email: str
    source: str = "storefront"


class AdminEmailVerifyCodeRequest(BaseModel):
    email: str
    code: str


class AdminEmailVerifyTokenRequest(BaseModel):
    token: str


def _format_design_response(d: Dict[str, Any]) -> Dict[str, Any]:
    did = d["id"]
    previews: Dict[str, Optional[str]] = {
        "original": f"/api/designs/{did}/preview/original" if d.get("original_path") else None,
        "transparent": f"/api/designs/{did}/preview/transparent" if d.get("transparent_path") else None,
        "edited": f"/api/designs/{did}/preview/edited" if d.get("edited_path") else None,
        "stitch_preview": f"/api/designs/{did}/preview/stitch_preview" if d.get("stitch_preview_path") else None,
    }
    return {
        "id": did,
        "original_filename": d["original_filename"],
        "mime_type": d["mime_type"],
        "is_svg": d["is_svg"],
        "bg_removed": d["bg_removed"],
        "bg_skipped": d["bg_skipped"],
        "placement": d["placement"],
        "target_width_mm": d["target_width_mm"],
        "target_height_mm": d["target_height_mm"],
        "max_colors": d["max_colors"],
        "engine": d["engine"],
        "quality_report": d["quality_report"],
        "thread_overrides": d["thread_overrides"],
        "stitch_metadata": d["stitch_metadata"],
        "validation_report": d["validation_report"],
        "available_formats": list((d.get("machine_files") or {}).keys()),
        "pricing": d["pricing"],
        "approved": d["approved"],
        "approved_at": d["approved_at"],
        "previews": previews,
        "created_at": d["created_at"],
        "updated_at": d["updated_at"],
    }


def _load_thread_palette() -> Dict[str, Any]:
    global _THREADS_CACHE
    with _THREADS_LOCK:
        if _THREADS_CACHE is not None:
            return _THREADS_CACHE
        proc = subprocess.run(
            ["node", str(LILO_BRIDGE_SCRIPT), "--list-threads"],
            capture_output=True,
            text=True,
            shell=False,
            timeout=25,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"Failed loading Lilo thread catalogue: {proc.stderr}")
        _THREADS_CACHE = json.loads(proc.stdout)
        return _THREADS_CACHE


def _run_lilo_worker(
    *,
    source_path: Path,
    is_svg: bool,
    output_dir: Path,
    placement: str,
    width_mm: float,
    height_mm: Optional[float],
    max_colors: int,
    thread_overrides: Dict[str, Any],
    formats: List[str],
) -> Dict[str, Any]:
    hoop = PLACEMENT_HOOPS.get(placement, PLACEMENT_HOOPS["left-chest"])
    payload: Dict[str, Any] = {
        "outputDir": str(output_dir),
        "inputType": "svg" if is_svg else "png",
        "widthMm": float(width_mm),
        "heightMm": float(height_mm) if height_mm else None,
        "maxColors": int(max_colors),
        "hoopName": hoop["name"],
        "hoopWidthMm": hoop["max_width_mm"],
        "hoopHeightMm": hoop["max_height_mm"],
        "removeBackground": True,
        "threadOverrides": thread_overrides or {},
        "formats": formats,
        "label": "MAKEIT",
    }

    temp_rgba_path: Optional[Path] = None
    if is_svg:
        payload["inputPath"] = str(source_path)
    else:
        with Image.open(source_path) as img:
            # Edge-preserving 860px pre-conditioning flattens JPEG/mockup texture noise
            # while keeping crisp black outlines, white rims, and sharp transparency
            rgba = prepare_for_digitization(img, max_edge=860)
            payload["removeBackground"] = True
            temp_rgba_path = output_dir / "input.rgba"
            output_dir.mkdir(parents=True, exist_ok=True)
            temp_rgba_path.write_bytes(rgba.tobytes())
            payload["rgbaPath"] = str(temp_rgba_path)
            payload["imageWidth"] = rgba.width
            payload["imageHeight"] = rgba.height

    try:
        proc = subprocess.run(
            ["node", "--max-old-space-size=384", str(LILO_BRIDGE_SCRIPT)],
            input=json.dumps(payload),
            capture_output=True,
            text=True,
            shell=False,
            timeout=120,
        )
    finally:
        if temp_rgba_path and temp_rgba_path.exists():
            temp_rgba_path.unlink(missing_ok=True)

    if proc.returncode != 0:
        err_msg = proc.stderr.strip() or proc.stdout.strip() or "Lilo worker failed."
        try:
            parsed = json.loads(err_msg)
            err_msg = parsed.get("error", err_msg)
        except Exception:
            pass
        raise RuntimeError(err_msg)

    return json.loads(proc.stdout)


# ================= Background Job Runners =================

def _bg_remove_job_runner(job_id: str, design_id: str, options: Dict[str, Any]) -> None:
    try:
        bg_mode = str(options.get("bg_mode") or "auto").lower()
        if bg_mode not in ("auto", "solid", "ai"):
            bg_mode = "auto"
        update_job(
            job_id,
            "processing",
            "Removing background (Smart Auto: flood-fill + silueta AI)..."
            if bg_mode == "auto"
            else ("Removing solid background..." if bg_mode == "solid" else f"Removing photo background with {REMBG_MODEL} AI..."),
        )
        design = get_design(design_id)
        if not design:
            raise RuntimeError("Design record not found.")

        design_dir = DESIGNS_DIR / design_id
        orig_path = Path(design["original_path"])
        transparent_path = design_dir / "transparent.png"

        if design["is_svg"]:
            update_design_fields(
                design_id,
                {"bg_removed": False, "bg_skipped": True},
            )
            update_job(
                job_id,
                "completed",
                "SVG vector preserved cleanly (background removal skipped).",
                result={"design": _format_design_response(get_design(design_id))},
            )
            return

        info = remove_background_file(
            orig_path,
            transparent_path,
            alpha_matting=bool(options.get("alpha_matting", False)),
            foreground_threshold=int(options.get("foreground_threshold", 240)),
            background_threshold=int(options.get("background_threshold", 10)),
            erode_size=int(options.get("erode_size", 10)),
            edge_cleanup=bool(options.get("edge_cleanup", True)),
            trim_margins=bool(options.get("trim_margins", True)),
            skip_removal=bool(options.get("skip", False)),
            bg_mode=bg_mode,
        )

        # Reset edited copy when background is re-processed
        edited_path = design_dir / "edited.png"
        shutil.copy2(transparent_path, edited_path)

        updated = update_design_fields(
            design_id,
            {
                "transparent_path": str(transparent_path),
                "edited_path": str(edited_path),
                "bg_removed": not bool(options.get("skip", False)),
                "bg_skipped": bool(options.get("skip", False)),
                "approved": False,
                "approved_at": None,
            },
        )
        update_job(
            job_id,
            "completed",
            "Transparent PNG ready for preview and digitization.",
            result={"info": info, "design": _format_design_response(updated)},
        )
    except Exception as exc:
        update_job(
            job_id,
            "failed",
            "Background removal failed.",
            error={"code": "BG_REMOVAL_FAILED", "message": str(exc), "retryable": True},
        )
    finally:
        gc.collect()


def _digitize_job_runner(job_id: str, design_id: str, options: Dict[str, Any]) -> None:
    try:
        design = get_design(design_id)
        if not design:
            raise RuntimeError("Design record not found.")

        placement = options.get("placement") or design["placement"] or "left-chest"
        if placement not in PLACEMENT_HOOPS:
            placement = "left-chest"
        hoop = PLACEMENT_HOOPS[placement]

        width_mm = max(
            hoop["min_width_mm"],
            min(hoop["max_width_mm"], float(options.get("width_mm") or design["target_width_mm"] or hoop["default_width_mm"])),
        )
        raw_h = options.get("height_mm")
        height_mm = (
            max(15.0, min(hoop["max_height_mm"], float(raw_h))) if raw_h is not None else hoop["max_height_mm"]
        )
        max_colors = max(2, min(12, int(options.get("max_colors", 8))))
        engine_choice = (options.get("engine") or "pro").lower()
        if engine_choice not in ("pro", "lilo", "inkstitch"):
            engine_choice = "pro"
        inkstitch_fallback_note: Optional[str] = None
        if engine_choice == "inkstitch" and not INKSTITCH_BIN.exists():
            engine_choice = "lilo" if design["is_svg"] else "pro"
            inkstitch_fallback_note = (
                "Ink/Stitch CLI is not installed on this server; digitized cleanly via Pro Embroidery AI."
            )
        # Native SVG vector uploads route through Lilo vector curves when Pro is selected
        if engine_choice == "pro" and design["is_svg"]:
            engine_choice = "lilo"
        thread_overrides = options.get("thread_overrides") or {}
        garment_type = options.get("garment_type") or "tshirt"
        formats = [
            f.lower()
            for f in (options.get("formats") or list(SUPPORTED_EXPORT_FORMATS))
            if str(f).lower() in SUPPORTED_EXPORT_FORMATS
        ] or list(SUPPORTED_EXPORT_FORMATS)

        design_dir = DESIGNS_DIR / design_id
        out_dir = design_dir / "output"
        out_dir.mkdir(parents=True, exist_ok=True)

        # Pick best cleaned source file
        if design["is_svg"]:
            source_path = Path(design["original_path"])
        else:
            cand = design.get("edited_path") or design.get("transparent_path") or design["original_path"]
            source_path = Path(cand)

        engine_label = (
            "Pro Embroidery AI"
            if engine_choice == "pro"
            else ("Lilo Vector" if engine_choice == "lilo" else "Ink/Stitch")
        )
        update_job(
            job_id,
            "processing",
            f"Digitizing artwork via {engine_label} ({int(round(width_mm))} mm)...",
        )

        engine_warnings: List[Dict[str, str]] = []
        threads_meta: List[Dict[str, Any]] = []
        est_minutes = 0.0

        if engine_choice == "pro":
            pro_res = digitize_artwork_pro(
                source_path=source_path,
                output_dir=out_dir,
                placement=placement,
                width_mm=width_mm,
                height_mm=height_mm,
                max_colors=max_colors,
                thread_overrides=thread_overrides,
                formats=formats,
            )
            machine_files = pro_res["files"]
            preview_png_path = pro_res["previewPngPath"]
            engine_warnings = list(pro_res.get("warnings", []))
            if inkstitch_fallback_note:
                engine_warnings.insert(0, {"code": "inkstitch-fallback", "message": inkstitch_fallback_note})
            threads_meta = pro_res.get("threads", [])
            est_minutes = float(pro_res["stats"].get("estimatedMinutes", 0.0))
        elif engine_choice == "inkstitch":
            if design["is_svg"]:
                svg_for_ink = source_path
            else:
                svg_for_ink = out_dir / "vtracer_input.svg"
                raster_png_to_svg_vtracer(source_path, svg_for_ink, max_colors=max_colors)

            ink_res = export_with_inkstitch(
                svg_for_ink,
                out_dir,
                width_mm=width_mm,
                height_mm=height_mm,
                formats=formats,
            )
            machine_files = ink_res["files"]
            preview_png_path = ink_res["preview_png_path"]
            engine_warnings = ink_res.get("warnings", [])
        else:
            lilo_res = _run_lilo_worker(
                source_path=source_path,
                is_svg=design["is_svg"],
                output_dir=out_dir,
                placement=placement,
                width_mm=width_mm,
                height_mm=height_mm,
                max_colors=max_colors,
                thread_overrides=thread_overrides,
                formats=formats,
            )
            machine_files = lilo_res["files"]
            preview_png_path = lilo_res["previewPngPath"]
            engine_warnings = list(lilo_res.get("warnings", []))
            if inkstitch_fallback_note:
                engine_warnings.insert(0, {"code": "inkstitch-fallback", "message": inkstitch_fallback_note})
            threads_meta = lilo_res.get("threads", [])
            est_minutes = float(lilo_res["stats"].get("estimatedMinutes", 0.0))

        # Mandatory Step E: Validate EVERY exported machine file with pyembroidery
        update_job(job_id, "validating", "Validating generated machine files with pyembroidery...")
        per_format_reports: Dict[str, Any] = {}
        all_errors: List[str] = []
        all_warnings: List[str] = [w["message"] for w in engine_warnings if w.get("message")]

        for ext, fpath in machine_files.items():
            rep = validate_machine_file(fpath, placement=placement, expected_ext=ext)
            per_format_reports[ext] = rep
            if not rep["valid"]:
                for err in rep["errors"]:
                    all_errors.append(f"{ext.upper()}: {err}")
            for warn in rep["warnings"]:
                if warn not in all_warnings:
                    all_warnings.append(warn)

        # Prefer PES metrics as canonical (preserves thread colors), else first valid format
        primary_rep = per_format_reports.get("pes") or next(iter(per_format_reports.values()))
        primary_metrics = primary_rep.get("metrics") or {}
        overall_valid = all(r["valid"] for r in per_format_reports.values()) and len(per_format_reports) > 0

        if not threads_meta and primary_metrics.get("threads_in_file"):
            threads_meta = [
                {
                    "index": idx,
                    "code": t.get("catalog_number") or f"T{idx + 1}",
                    "name": t.get("description") or f"Thread {idx + 1}",
                    "brand": t.get("brand") or "Embroidery Thread",
                    "hex": t.get("hex") or "#1F4BFF",
                }
                for idx, t in enumerate(primary_metrics["threads_in_file"])
            ]

        stitch_count = int(primary_metrics.get("stitch_count", 0))
        thread_count = max(1, len(threads_meta) or int(primary_metrics.get("thread_stops", 1)))
        out_w_mm = float(primary_metrics.get("width_mm", width_mm))
        out_h_mm = float(primary_metrics.get("height_mm", width_mm))
        if est_minutes <= 0 and stitch_count > 0:
            est_minutes = round(((stitch_count / 850.0) + thread_count * 0.6) * 1.2, 1)

        stitch_metadata = {
            "engine": engine_choice,
            "stitch_count": stitch_count,
            "jump_count": int(primary_metrics.get("jump_count", 0)),
            "trim_count": int(primary_metrics.get("trim_count", 0)),
            "color_changes": int(primary_metrics.get("color_changes", 0)),
            "thread_count": thread_count,
            "width_mm": out_w_mm,
            "height_mm": out_h_mm,
            "estimated_minutes": est_minutes,
            "threads": threads_meta,
        }

        validation_report = {
            "valid": overall_valid,
            "placement": placement,
            "hoop_limit": hoop,
            "formats": per_format_reports,
            "warnings": all_warnings,
            "errors": all_errors,
            "validated_at": utc_now_iso(),
        }

        # Persist validation report JSON on disk beside generated machine files
        (out_dir / "validation_report.json").write_text(
            json.dumps(validation_report, indent=2), encoding="utf-8"
        )

        # Dynamic NPR pricing from live SQLite rules
        rules = get_pricing_rules()
        pricing = calculate_dynamic_price(
            garment_type=garment_type,
            stitch_count=stitch_count,
            thread_count=thread_count,
            width_mm=out_w_mm,
            height_mm=out_h_mm,
            rules=rules,
            include_base_garment=True,
        )

        updated = update_design_fields(
            design_id,
            {
                "placement": placement,
                "target_width_mm": width_mm,
                "target_height_mm": height_mm,
                "max_colors": max_colors,
                "engine": engine_choice,
                "thread_overrides": thread_overrides,
                "stitch_preview_path": str(preview_png_path),
                "stitch_metadata": stitch_metadata,
                "validation_report": validation_report,
                "machine_files": machine_files,
                "pricing": pricing,
                "approved": False,
                "approved_at": None,
            },
        )

        if not overall_valid:
            update_job(
                job_id,
                "failed",
                "Machine file validation failed.",
                result={"design": _format_design_response(updated)},
                error={
                    "code": "VALIDATION_FAILED",
                    "message": "; ".join(all_errors) or "Generated stitch file failed pyembroidery validation.",
                    "retryable": True,
                },
            )
            return

        update_job(
            job_id,
            "completed",
            f"Validated {stitch_count:,} stitches across {', '.join(f.upper() for f in machine_files)}.",
            result={"design": _format_design_response(updated)},
        )
    except Exception as exc:
        update_job(
            job_id,
            "failed",
            "Digitization failed.",
            error={"code": "DIGITIZATION_FAILED", "message": str(exc), "retryable": True},
        )
    finally:
        gc.collect()


# ================= Request Models =================

class RemoveBgRequest(BaseModel):
    skip: bool = False
    alpha_matting: bool = False
    foreground_threshold: int = Field(default=240, ge=100, le=255)
    background_threshold: int = Field(default=10, ge=0, le=120)
    erode_size: int = Field(default=10, ge=0, le=40)
    edge_cleanup: bool = True
    trim_margins: bool = True
    bg_mode: str = "auto"


class EditArtworkRequest(BaseModel):
    crop: Optional[Dict[str, float]] = None
    trim_margins: bool = True
    edge_cleanup_strength: int = Field(default=0, ge=0, le=3)
    contrast: float = Field(default=1.0, ge=0.6, le=1.6)


class DigitizeRequest(BaseModel):
    placement: str = "left-chest"
    width_mm: float = Field(default=85.0, ge=20.0, le=280.0)
    height_mm: Optional[float] = Field(default=None, ge=20.0, le=280.0)
    max_colors: int = Field(default=8, ge=2, le=12)
    engine: str = "pro"
    garment_type: str = "tshirt"
    thread_overrides: Dict[str, Any] = Field(default_factory=dict)
    formats: List[str] = Field(default_factory=lambda: ["pes", "dst", "jef", "exp"])


class PriceEstimateRequest(BaseModel):
    garment_type: str = "tshirt"
    stitch_count: int = Field(ge=0, le=150000)
    thread_count: int = Field(ge=1, le=12)
    width_mm: float = Field(ge=10.0, le=300.0)
    height_mm: float = Field(ge=10.0, le=300.0)
    include_base_garment: bool = True


class OrderCreateRequest(BaseModel):
    order_number: Optional[str] = None
    customer_email: str
    customer_name: str
    phone: str
    address: str
    payment_method: str
    delivery_window: str
    subtotal_npr: float
    delivery_fee_npr: float
    total_npr: float
    items: List[Dict[str, Any]]
    notes: str = ""


class OrderStatusRequest(BaseModel):
    status: str


class PricingRulesUpdateRequest(BaseModel):
    tshirt_base_price: Optional[float] = None
    hoodie_base_price: Optional[float] = None
    jersey_base_price: Optional[float] = None
    per_1000_stitches_rate: Optional[float] = None
    per_thread_color_fee: Optional[float] = None
    setup_customization_fee: Optional[float] = None
    size_tier_small_max_mm: Optional[float] = None
    size_tier_small_fee: Optional[float] = None
    size_tier_medium_max_mm: Optional[float] = None
    size_tier_medium_fee: Optional[float] = None
    size_tier_large_fee: Optional[float] = None
    delivery_fee: Optional[float] = None
    free_delivery_threshold: Optional[float] = None


# ================= Public Storefront Routes =================

@app.get("/api/health")
def health_check():
    return {
        "ok": True,
        "frontend_built": (DIST_DIR / "index.html").is_file(),
        "tools": {
            "pro_digitizer": True,
            "bg_model": REMBG_MODEL,
            "lilo_bridge": LILO_BRIDGE_SCRIPT.exists(),
            "inkstitch_bin": INKSTITCH_BIN.exists(),
        },
        "hoops": PLACEMENT_HOOPS,
    }


@app.get("/api/threads")
def get_threads():
    return _load_thread_palette()


@app.get("/api/pricing")
def get_public_pricing():
    return {
        "currency": "NPR",
        "rules": get_pricing_rules(),
        "hoops": PLACEMENT_HOOPS,
        "tools": {
            "pro_digitizer": True,
            "bg_model": REMBG_MODEL,
            "lilo_bridge": LILO_BRIDGE_SCRIPT.exists(),
            "inkstitch_bin": INKSTITCH_BIN.exists(),
        },
    }


@app.post("/api/pricing/estimate")
def estimate_price(req: PriceEstimateRequest):
    rules = get_pricing_rules()
    return calculate_dynamic_price(
        garment_type=req.garment_type,
        stitch_count=req.stitch_count,
        thread_count=req.thread_count,
        width_mm=req.width_mm,
        height_mm=req.height_mm,
        rules=rules,
        include_base_garment=req.include_base_garment,
    )


@app.post("/api/designs/upload")
async def upload_artwork(
    file: UploadFile = File(...),
    placement: str = Form(default="left-chest"),
    target_width_mm: float = Form(default=85.0),
):
    raw = await file.read()
    try:
        checked = await asyncio.to_thread(
            validate_and_analyze_upload,
            raw,
            file.filename or "artwork.png",
            target_width_mm,
        )
    except ArtworkValidationError as exc:
        raise HTTPException(
            status_code=400,
            detail={"code": exc.code, "message": exc.message, "retryable": False},
        ) from exc

    design_id = f"AI-{uuid.uuid4().hex[:10].upper()}"
    design_dir = DESIGNS_DIR / design_id
    design_dir.mkdir(parents=True, exist_ok=True)

    ext = checked["kind"]
    orig_path = design_dir / f"original.{ext}"
    orig_path.write_bytes(checked["sanitized_bytes"])

    hoop = PLACEMENT_HOOPS.get(placement, PLACEMENT_HOOPS["left-chest"])
    clamped_w = max(hoop["min_width_mm"], min(hoop["max_width_mm"], float(target_width_mm)))

    record = create_design(
        {
            "id": design_id,
            "original_filename": checked["safe_filename"],
            "original_path": str(orig_path),
            "mime_type": checked["mime"],
            "is_svg": ext == "svg",
            "placement": placement if placement in PLACEMENT_HOOPS else "left-chest",
            "target_width_mm": clamped_w,
            "quality_report": checked["report"],
            "bg_skipped": ext == "svg",
        }
    )

    return {"design": _format_design_response(record)}


@app.post("/api/designs/{design_id}/remove-bg")
def enqueue_remove_bg(design_id: str, req: RemoveBgRequest):
    design = get_design(design_id)
    if not design:
        raise HTTPException(status_code=404, detail="Design not found.")

    job_id = f"job-{uuid.uuid4().hex[:12]}"
    job = create_job(job_id, design_id, "remove_bg", "Queued for background removal")
    EXECUTOR.submit(_bg_remove_job_runner, job_id, design_id, req.model_dump())
    return {"job": job}


@app.post("/api/designs/{design_id}/edit")
def edit_artwork(design_id: str, req: EditArtworkRequest):
    design = get_design(design_id)
    if not design:
        raise HTTPException(status_code=404, detail="Design not found.")
    if design["is_svg"]:
        return {"design": _format_design_response(design)}

    source = Path(design.get("transparent_path") or design["original_path"])
    edited_path = (DESIGNS_DIR / design_id) / "edited.png"

    try:
        info = apply_artwork_edits(
            source,
            edited_path,
            crop=req.crop,
            trim_margins=req.trim_margins,
            edge_cleanup_strength=req.edge_cleanup_strength,
            contrast=req.contrast,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Artwork edit failed: {exc}") from exc

    updated = update_design_fields(
        design_id,
        {
            "edited_path": str(edited_path),
            "approved": False,
            "approved_at": None,
        },
    )
    return {"edit_info": info, "design": _format_design_response(updated)}


@app.post("/api/designs/{design_id}/digitize")
def enqueue_digitize(design_id: str, req: DigitizeRequest):
    design = get_design(design_id)
    if not design:
        raise HTTPException(status_code=404, detail="Design not found.")

    job_id = f"job-{uuid.uuid4().hex[:12]}"
    job = create_job(job_id, design_id, "digitize", "Queued for stitch digitization")
    EXECUTOR.submit(_digitize_job_runner, job_id, design_id, req.model_dump())
    return {"job": job}


@app.get("/api/jobs/{job_id}")
def poll_job(job_id: str):
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    return {"job": job}


@app.get("/api/designs/{design_id}")
def fetch_design(design_id: str):
    design = get_design(design_id)
    if not design:
        raise HTTPException(status_code=404, detail="Design not found.")
    return {"design": _format_design_response(design)}


@app.post("/api/designs/{design_id}/approve")
def approve_design(design_id: str):
    design = get_design(design_id)
    if not design:
        raise HTTPException(status_code=404, detail="Design not found.")

    val_report = design.get("validation_report") or {}
    if not val_report.get("valid"):
        raise HTTPException(
            status_code=422,
            detail="Cannot approve design until generated embroidery files pass pyembroidery validation.",
        )

    updated = update_design_fields(
        design_id,
        {"approved": True, "approved_at": utc_now_iso()},
    )
    return {"design": _format_design_response(updated)}


@app.get("/api/designs/{design_id}/preview/{kind}")
def serve_design_preview(design_id: str, kind: str):
    design = get_design(design_id)
    if not design:
        raise HTTPException(status_code=404, detail="Design not found.")

    path_map = {
        "original": design.get("original_path"),
        "transparent": design.get("transparent_path"),
        "edited": design.get("edited_path"),
        "stitch_preview": design.get("stitch_preview_path"),
    }
    raw_path = path_map.get(kind)
    if not raw_path or not Path(raw_path).exists():
        raise HTTPException(status_code=404, detail=f"Preview '{kind}' not generated yet.")

    p = Path(raw_path)
    media_type = design["mime_type"] if kind == "original" else "image/png"
    return FileResponse(str(p), media_type=media_type)


@app.post("/api/orders")
def place_order(req: OrderCreateRequest):
    if not req.items:
        raise HTTPException(status_code=400, detail="Order must include at least one garment item.")

    # Verify any linked AI-digitized designs passed pyembroidery validation and customer approval
    for item in req.items:
        for slot in item.get("embroiderySlots") or []:
            ai_id = slot.get("aiDesignId")
            if ai_id:
                d = get_design(ai_id)
                if not d:
                    raise HTTPException(status_code=404, detail=f"Custom design {ai_id} not found.")
                if not (d.get("validation_report") or {}).get("valid"):
                    raise HTTPException(
                        status_code=422,
                        detail=f"Custom design {ai_id} did not pass embroidery file validation.",
                    )
                if not d.get("approved"):
                    raise HTTPException(
                        status_code=422,
                        detail=f"Customer approval is required for custom design {ai_id} before ordering.",
                    )

    order_id = f"ord-{uuid.uuid4().hex[:10]}"
    order_number = req.order_number or f"MI-{uuid.uuid4().hex[:6].upper()}"
    saved = create_order(
        {
            "id": order_id,
            "order_number": order_number,
            "customer_email": req.customer_email.strip().lower(),
            "customer_name": req.customer_name.strip(),
            "phone": req.phone.strip(),
            "address": req.address.strip(),
            "payment_method": req.payment_method,
            "delivery_window": req.delivery_window,
            "status": "pending",
            "subtotal_npr": req.subtotal_npr,
            "delivery_fee_npr": req.delivery_fee_npr,
            "total_npr": req.total_npr,
            "items": req.items,
            "notes": req.notes,
        }
    )
    return {"order": saved}


# ================= Admin-Protected Routes =================

@app.post("/api/admin/login")
def admin_login(req: AdminLoginRequest, request: Request, response: Response):
    client_ip = (request.client.host if request.client else "unknown") or "unknown"
    _check_login_rate_limit(client_ip)

    user_ok = secrets.compare_digest(req.username.strip(), ADMIN_USERNAME)
    pass_ok = secrets.compare_digest(req.password, ADMIN_PASSWORD)
    if not (user_ok and pass_ok):
        _record_login_failure(client_ip)
        raise HTTPException(status_code=401, detail="Invalid studio admin credentials.")

    _clear_login_failures(client_ip)
    _set_admin_session_cookie(response, ADMIN_USERNAME)
    return {"ok": True, "username": ADMIN_USERNAME}


@app.post("/api/admin/email-auth/request")
def admin_email_auth_request(req: AdminEmailChallengeRequest, request: Request):
    clean_email = (req.email or "").strip().lower()
    if not clean_email or "@" not in clean_email or "." not in clean_email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Enter a valid email address.")

    source = (req.source or "storefront").strip().lower()
    client_ip = (request.client.host if request.client else "unknown") or "unknown"

    is_match = bool(ADMIN_EMAIL) and secrets.compare_digest(clean_email, ADMIN_EMAIL)
    if not is_match:
        if source == "admin":
            _check_login_rate_limit(client_ip)
            _record_login_failure(client_ip)
            raise HTTPException(
                status_code=403,
                detail="This email is not registered as the studio admin.",
            )
        return {
            "is_admin_email": False,
            "verification_required": False,
        }

    # Rate-limit verification emails so nobody can flood the owner's inbox
    _check_email_otp_rate_limit(client_ip)

    code = f"{secrets.randbelow(1_000_000):06d}"
    magic_token = secrets.token_urlsafe(32)
    expires_at = int(time.time()) + ADMIN_OTP_TTL_SECONDS
    challenge_id = f"AEM-{uuid.uuid4().hex[:10].upper()}"

    create_admin_email_challenge(
        challenge_id=challenge_id,
        email=ADMIN_EMAIL,
        code_hash=_hash_challenge_secret(f"code:{code}"),
        token_hash=_hash_challenge_secret(f"token:{magic_token}"),
        expires_at=expires_at,
        requested_ip=client_ip,
    )

    # Use whitelisted Origin if present, otherwise PUBLIC_APP_URL (prevents link-host spoofing)
    req_origin = (request.headers.get("origin") or "").strip().rstrip("/")
    app_base = req_origin if req_origin in ALLOWED_ORIGINS else PUBLIC_APP_URL
    verify_url = f"{app_base}/studio-login?verify_token={magic_token}"

    try:
        mail_result = send_admin_verification_email(
            recipient_email=ADMIN_EMAIL,
            code=code,
            verify_url=verify_url,
            requested_ip=client_ip,
            ttl_minutes=max(1, ADMIN_OTP_TTL_SECONDS // 60),
        )
    except Exception as exc:
        mark_admin_challenge_used(challenge_id)
        raise HTTPException(
            status_code=502,
            detail=f"Could not send admin verification email: {exc}",
        ) from exc

    return {
        "is_admin_email": True,
        "verification_required": True,
        "challenge_id": challenge_id,
        "expires_in_seconds": ADMIN_OTP_TTL_SECONDS,
        "delivery": mail_result["delivery"],
        "message": mail_result["detail"],
    }


@app.post("/api/admin/email-auth/verify")
def admin_email_auth_verify(
    req: AdminEmailVerifyCodeRequest,
    request: Request,
    response: Response,
):
    client_ip = (request.client.host if request.client else "unknown") or "unknown"
    _check_login_rate_limit(client_ip)

    clean_email = (req.email or "").strip().lower()
    clean_code = "".join(ch for ch in (req.code or "") if ch.isdigit())
    if not clean_email or len(clean_code) != 6:
        raise HTTPException(status_code=400, detail="Enter the 6-digit verification code.")

    if not ADMIN_EMAIL or not secrets.compare_digest(clean_email, ADMIN_EMAIL):
        _record_login_failure(client_ip)
        raise HTTPException(status_code=401, detail="Invalid verification code.")

    challenge = get_latest_active_admin_challenge(ADMIN_EMAIL, int(time.time()))
    if not challenge:
        _record_login_failure(client_ip)
        raise HTTPException(
            status_code=401,
            detail="Verification code expired or already used. Request a new code.",
        )

    expected_hash = challenge["code_hash"]
    provided_hash = _hash_challenge_secret(f"code:{clean_code}")
    if not hmac.compare_digest(provided_hash, expected_hash):
        attempts = increment_admin_challenge_attempts(challenge["id"], max_attempts=5)
        _record_login_failure(client_ip)
        remaining = max(0, 5 - attempts)
        if remaining == 0:
            raise HTTPException(
                status_code=401,
                detail="Too many wrong codes. This code has been invalidated; request a new one.",
            )
        raise HTTPException(
            status_code=401,
            detail=f"Incorrect verification code ({remaining} attempts remaining).",
        )

    mark_admin_challenge_used(challenge["id"])
    _clear_login_failures(client_ip)
    _set_admin_session_cookie(response, ADMIN_EMAIL)
    return {"ok": True, "username": ADMIN_EMAIL}


@app.post("/api/admin/email-auth/verify-token")
def admin_email_auth_verify_token(
    req: AdminEmailVerifyTokenRequest,
    request: Request,
    response: Response,
):
    client_ip = (request.client.host if request.client else "unknown") or "unknown"
    _check_login_rate_limit(client_ip)

    raw_token = (req.token or "").strip()
    if len(raw_token) < 20:
        _record_login_failure(client_ip)
        raise HTTPException(status_code=401, detail="Invalid or malformed verification link.")

    token_hash = _hash_challenge_secret(f"token:{raw_token}")
    challenge = get_active_admin_challenge_by_token_hash(token_hash, int(time.time()))
    if not challenge:
        _record_login_failure(client_ip)
        raise HTTPException(
            status_code=401,
            detail="This verification link has expired or has already been used.",
        )

    mark_admin_challenge_used(challenge["id"])
    _clear_login_failures(client_ip)
    _set_admin_session_cookie(response, challenge["email"])
    return {"ok": True, "username": challenge["email"]}


@app.get("/api/admin/me")
def admin_me(username: str = Depends(require_admin)):
    return {"authenticated": True, "username": username}


@app.post("/api/admin/logout")
def admin_logout(response: Response):
    response.delete_cookie(
        key=ADMIN_SESSION_COOKIE,
        path="/api",
        httponly=True,
        samesite="strict",
        secure=ADMIN_COOKIE_SECURE,
    )
    return {"ok": True}


@app.post("/api/admin/verify")
def admin_verify(username: str = Depends(require_admin)):
    return {"ok": True, "username": username}


@app.get("/api/admin/orders")
def admin_list_orders(_: bool = Depends(require_admin)):
    orders = list_orders()
    enriched = []
    for ord_rec in orders:
        design_details = {}
        catalog_design_details = {}
        for item in ord_rec.get("items") or []:
            slots = item.get("embroiderySlots") or []
            candidate_cat_ids = []
            for slot in slots:
                ai_id = slot.get("aiDesignId")
                if ai_id and ai_id not in design_details:
                    d = get_design(ai_id)
                    if d:
                        design_details[ai_id] = _format_design_response(d)
                cat_id = slot.get("designId")
                if cat_id and not ai_id:
                    candidate_cat_ids.append(cat_id)
            if not slots and item.get("designId"):
                candidate_cat_ids.append(item.get("designId"))
            for cat_id in candidate_cat_ids:
                if cat_id not in catalog_design_details:
                    cd = get_catalog_design(cat_id)
                    if cd:
                        catalog_design_details[cat_id] = {
                            "id": cd["id"],
                            "name": cd["name"],
                            "stitchCount": cd["stitchCount"],
                            "widthMm": cd.get("widthMm"),
                            "heightMm": cd.get("heightMm"),
                            "assetUrl": cd.get("assetUrl"),
                            "availableFormats": cd.get("availableFormats") or [],
                        }
        enriched.append(
            {
                **ord_rec,
                "ai_designs": design_details,
                "catalog_designs": catalog_design_details,
            }
        )
    return {"orders": enriched}


@app.patch("/api/admin/orders/{order_id}/status")
def admin_change_order_status(
    order_id: str,
    req: OrderStatusRequest,
    _: bool = Depends(require_admin),
):
    status = req.status.strip().lower()
    if status not in ORDER_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid order status. Allowed: {', '.join(ORDER_STATUSES)}.",
        )
    existing = get_order(order_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Order not found.")
    updated = update_order_status(order_id, status)
    return {"order": updated}


@app.get("/api/admin/designs/{design_id}/download/{kind}")
def admin_download_asset(
    design_id: str,
    kind: str,
    _: bool = Depends(require_admin),
):
    design = get_design(design_id)
    if not design:
        raise HTTPException(status_code=404, detail="Design not found.")

    k = kind.lower().lstrip(".")
    if k in ("original", "transparent", "edited", "stitch_preview"):
        path_map = {
            "original": design.get("original_path"),
            "transparent": design.get("transparent_path"),
            "edited": design.get("edited_path"),
            "stitch_preview": design.get("stitch_preview_path"),
        }
        raw_path = path_map.get(k)
        if not raw_path or not Path(raw_path).exists():
            raise HTTPException(status_code=404, detail=f"Asset '{k}' not available.")
        p = Path(raw_path)
        return FileResponse(str(p), filename=f"{design_id}_{k}{p.suffix}")

    if k in SUPPORTED_EXPORT_FORMATS:
        val_report = design.get("validation_report") or {}
        fmt_report = (val_report.get("formats") or {}).get(k) or {}
        if not val_report.get("valid") or not fmt_report.get("valid"):
            errs = fmt_report.get("errors") or val_report.get("errors") or ["Validation failed."]
            raise HTTPException(
                status_code=422,
                detail=f"Download blocked: .{k} failed pyembroidery validation ({'; '.join(errs)}).",
            )
        file_path = (design.get("machine_files") or {}).get(k)
        if not file_path or not Path(file_path).exists():
            raise HTTPException(status_code=404, detail=f"Machine file .{k} not found.")
        return FileResponse(
            str(file_path),
            media_type="application/octet-stream",
            filename=f"{design_id}.{k}",
        )

    raise HTTPException(status_code=400, detail=f"Unsupported download asset type '{kind}'.")


@app.put("/api/admin/pricing")
def admin_update_pricing(req: PricingRulesUpdateRequest, _: bool = Depends(require_admin)):
    try:
        updated = save_pricing_rules(req.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"currency": "NPR", "rules": updated}


# ================= Storefront Catalog Upload & Delete Routes =================

CATALOG_CATEGORIES = {"Chinese", "Korean", "Anime", "Street", "Typography", "Minimal"}


def _parse_tags(raw_tags: str) -> List[str]:
    parts = [t.strip().lower() for t in (raw_tags or "").split(",") if t.strip()]
    return list(dict.fromkeys(["custom", *parts]))


def _save_catalog_upload(raw: bytes, filename: str, design_id: str, remove_bg: bool) -> Dict[str, str]:
    try:
        checked = validate_and_analyze_upload(raw, filename or "design.png", target_width_mm=90.0)
    except ArtworkValidationError as exc:
        raise HTTPException(status_code=400, detail=exc.message) from exc

    CATALOG_DIR.mkdir(parents=True, exist_ok=True)
    ext = checked["kind"]
    safe_base = "".join(ch for ch in design_id if ch.isalnum() or ch in ("-", "_"))
    target_path = CATALOG_DIR / f"{safe_base}.{ext}"
    target_path.write_bytes(checked["sanitized_bytes"])

    # Optional AI background removal for non-SVG admin design uploads
    if remove_bg and ext != "svg":
        clean_png_path = CATALOG_DIR / f"{safe_base}.png"
        try:
            remove_background_file(
                target_path,
                clean_png_path,
                alpha_matting=False,
                edge_cleanup=True,
                trim_margins=True,
                skip_removal=False,
            )
            if target_path != clean_png_path and target_path.exists():
                target_path.unlink(missing_ok=True)
            target_path = clean_png_path
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Background removal failed: {exc}") from exc

    return {
        "asset_path": str(target_path),
        "asset_url": f"/api/catalog/assets/{target_path.name}",
    }


@app.get("/api/catalog/designs")
def get_public_catalog():
    return list_catalog_state()


@app.get("/api/catalog/assets/{filename}")
def serve_catalog_asset(filename: str):
    clean_name = Path(filename).name
    if clean_name != filename or ".." in clean_name:
        raise HTTPException(status_code=400, detail="Invalid asset filename.")
    candidate = (CATALOG_DIR / clean_name).resolve()
    if CATALOG_DIR.resolve() not in candidate.parents or not candidate.exists():
        raise HTTPException(status_code=404, detail="Catalog asset not found.")

    suffix = candidate.suffix.lower()
    mime_map = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
    }
    return FileResponse(str(candidate), media_type=mime_map.get(suffix, "application/octet-stream"))


@app.get("/api/starter-pack/assets/{filename}")
def serve_starter_pack_asset(filename: str):
    clean_name = Path(filename).name
    if clean_name != filename or ".." in clean_name:
        raise HTTPException(status_code=400, detail="Invalid asset filename.")
    candidate = (STARTER_PACK_DIR / clean_name).resolve()
    if STARTER_PACK_DIR.resolve() not in candidate.parents or not candidate.exists():
        raise HTTPException(status_code=404, detail="Starter pack asset not found.")
    suffix = candidate.suffix.lower()
    mime_map = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
    }
    return FileResponse(str(candidate), media_type=mime_map.get(suffix, "application/octet-stream"))


def _save_catalog_embroidery_file(raw: bytes, filename: str, design_id: str) -> Dict[str, Any]:
    """
    Directly accept a ready-made embroidery machine file (.pes, .dst, .jef, .exp):
    - No background removal, no re-digitization.
    - Mandatory pyembroidery validation (rejects fake/corrupt/empty files).
    - Renders transparent stitch simulation PNG directly from needle coordinates for storefront previews.
    """
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded embroidery file is empty.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="Embroidery file exceeds the 10 MB upload limit.")

    ext = Path(filename or "").suffix.lower().lstrip(".")
    if ext not in SUPPORTED_EXPORT_FORMATS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported embroidery format '.{ext}'. Upload PES, DST, JEF, or EXP.",
        )

    CATALOG_DIR.mkdir(parents=True, exist_ok=True)
    safe_base = "".join(ch for ch in design_id if ch.isalnum() or ch in ("-", "_"))
    bundle_dir = CATALOG_DIR / safe_base
    bundle_dir.mkdir(parents=True, exist_ok=True)
    machine_path = bundle_dir / f"design.{ext}"
    machine_path.write_bytes(raw)

    # Validate against max catalog hoop (280 x 280 mm back-print) so chest & back designs both pass cleanly
    rep = validate_machine_file(machine_path, placement="back-print", expected_ext=ext)
    if not rep.get("valid"):
        shutil.rmtree(bundle_dir, ignore_errors=True)
        errs = "; ".join(rep.get("errors") or ["Invalid embroidery file."])
        raise HTTPException(status_code=400, detail=f"Embroidery file rejected: {errs}")

    metrics = rep.get("metrics") or {}
    stitch_count = int(metrics.get("stitch_count") or 0)
    width_mm = float(metrics.get("width_mm") or 85.0)
    height_mm = float(metrics.get("height_mm") or 85.0)
    raw_threads = metrics.get("threads_in_file") or []
    threads_meta = [
        {
            "index": idx,
            "code": t.get("catalog_number") or f"T{idx + 1}",
            "name": t.get("description") or f"Thread {idx + 1}",
            "brand": t.get("brand") or "Embroidery Thread",
            "hex": t.get("hex") or "#1F4BFF",
        }
        for idx, t in enumerate(raw_threads)
    ]
    thread_count = max(1, len(threads_meta) or int(metrics.get("thread_stops") or 1))

    preview_png_path = CATALOG_DIR / f"{safe_base}_preview.png"
    try:
        render_stitch_preview_from_pattern(machine_path, preview_png_path)
    except Exception as exc:
        shutil.rmtree(bundle_dir, ignore_errors=True)
        raise HTTPException(
            status_code=500,
            detail=f"Could not render stitch preview from .{ext} file: {exc}",
        ) from exc

    validation_report = {
        "valid": True,
        "placement": "back-print",
        "formats": {ext: rep},
        "warnings": rep.get("warnings") or [],
        "errors": [],
        "validated_at": utc_now_iso(),
    }
    (bundle_dir / "validation_report.json").write_text(
        json.dumps(validation_report, indent=2), encoding="utf-8"
    )

    return {
        "asset_path": str(preview_png_path),
        "asset_url": f"/api/catalog/assets/{preview_png_path.name}",
        "source_type": "embroidery_file",
        "stitch_count": stitch_count,
        "width_mm": width_mm,
        "height_mm": height_mm,
        "thread_count": thread_count,
        "threads": threads_meta,
        "machine_files": {ext: str(machine_path)},
        "validation_report": validation_report,
    }


def _catalog_photo_digitize_runner(job_id: str, design_id: str, params: Dict[str, Any]) -> None:
    """
    Background worker for Admin Photo -> Smart Hybrid BG Removal (flood-fill / silueta AI) ->
    Pro Embroidery AI Digitization (PES/DST/JEF/EXP) -> Validate (pyembroidery) -> Publish to Vault.
    Runs asynchronously so Railway never hits an HTTP timeout.
    """
    safe_base = "".join(ch for ch in design_id if ch.isalnum() or ch in ("-", "_"))
    bundle_dir = CATALOG_DIR / safe_base
    try:
        orig_path = Path(params["original_path"])
        is_svg = bool(params["is_svg"])
        do_remove_bg = bool(params.get("remove_bg", True)) and not is_svg
        target_width_mm = float(params.get("target_width_mm", 90.0))
        max_colors = int(params.get("max_colors", 8))

        source_for_digitize = orig_path
        if do_remove_bg:
            update_job(job_id, "processing", "Removing background (Smart Auto: flood-fill + silueta AI)...")
            clean_png = bundle_dir / "transparent.png"
            remove_background_file(
                orig_path,
                clean_png,
                alpha_matting=False,
                edge_cleanup=True,
                trim_margins=True,
                skip_removal=False,
                bg_mode="auto",
            )
            source_for_digitize = clean_png
        else:
            update_job(job_id, "processing", "Preparing clean artwork for stitch digitization...")

        update_job(
            job_id,
            "processing",
            "Digitizing with Pro Embroidery AI (PES, DST, JEF, EXP)...",
        )
        out_dir = bundle_dir / "stitches"
        out_dir.mkdir(parents=True, exist_ok=True)
        placement_for_hoop = "back-print" if target_width_mm > 100.0 else "left-chest"

        if is_svg:
            dig_res = _run_lilo_worker(
                source_path=source_for_digitize,
                is_svg=True,
                output_dir=out_dir,
                placement=placement_for_hoop,
                width_mm=target_width_mm,
                height_mm=None,
                max_colors=max_colors,
                thread_overrides={},
                formats=list(SUPPORTED_EXPORT_FORMATS),
            )
        else:
            dig_res = digitize_artwork_pro(
                source_path=source_for_digitize,
                output_dir=out_dir,
                placement=placement_for_hoop,
                width_mm=target_width_mm,
                height_mm=None,
                max_colors=max_colors,
                thread_overrides={},
                formats=list(SUPPORTED_EXPORT_FORMATS),
            )
        machine_files = dig_res["files"]
        preview_src = Path(dig_res["previewPngPath"])
        threads_meta = dig_res.get("threads", [])
        engine_warnings = dig_res.get("warnings", [])

        update_job(job_id, "validating", "Validating generated machine files with pyembroidery...")
        per_format_reports: Dict[str, Any] = {}
        all_errors: List[str] = []
        all_warnings: List[str] = [w["message"] for w in engine_warnings if w.get("message")]

        for ext, fpath in machine_files.items():
            rep = validate_machine_file(fpath, placement="back-print", expected_ext=ext)
            per_format_reports[ext] = rep
            if not rep["valid"]:
                for err in rep["errors"]:
                    all_errors.append(f"{ext.upper()}: {err}")
            for warn in rep["warnings"]:
                if warn not in all_warnings:
                    all_warnings.append(warn)

        overall_valid = all(r["valid"] for r in per_format_reports.values()) and len(per_format_reports) > 0
        if not overall_valid:
            shutil.rmtree(bundle_dir, ignore_errors=True)
            update_job(
                job_id,
                "failed",
                "Generated embroidery file failed pyembroidery validation.",
                error={
                    "code": "VALIDATION_FAILED",
                    "message": "; ".join(all_errors) or "Invalid generated stitch file.",
                    "retryable": True,
                },
            )
            return

        primary_rep = per_format_reports.get("pes") or next(iter(per_format_reports.values()))
        primary_metrics = primary_rep.get("metrics") or {}
        stitch_count = int(primary_metrics.get("stitch_count", 0))
        width_mm = float(primary_metrics.get("width_mm", target_width_mm))
        height_mm = float(primary_metrics.get("height_mm", target_width_mm))
        thread_count = max(1, len(threads_meta) or int(primary_metrics.get("thread_stops", 1)))

        validation_report = {
            "valid": True,
            "placement": "back-print",
            "formats": per_format_reports,
            "warnings": all_warnings,
            "errors": [],
            "validated_at": utc_now_iso(),
        }
        (out_dir / "validation_report.json").write_text(
            json.dumps(validation_report, indent=2), encoding="utf-8"
        )

        # Publish crisp stitch simulation PNG as the storefront design preview
        public_preview = CATALOG_DIR / f"{safe_base}_preview.png"
        shutil.copyfile(preview_src, public_preview)

        saved_design = upsert_catalog_design(
            {
                "id": design_id,
                "name": params["name"],
                "category": params["category"],
                "stitch_count": stitch_count,
                "tags": params["tags"],
                "asset_path": str(public_preview),
                "asset_url": f"/api/catalog/assets/{public_preview.name}",
                "is_custom": params.get("is_custom", True),
                "source_type": "photo_digitized",
                "machine_files": machine_files,
                "validation_report": validation_report,
                "width_mm": width_mm,
                "height_mm": height_mm,
                "thread_count": thread_count,
                "threads": threads_meta,
            }
        )

        update_job(
            job_id,
            "completed",
            f"Digitized & published ({stitch_count:,} stitches, PES/DST/JEF/EXP ready).",
            result={"design": saved_design, "catalog": list_catalog_state()},
        )
    except Exception as exc:
        shutil.rmtree(bundle_dir, ignore_errors=True)
        update_job(
            job_id,
            "failed",
            "Photo-to-embroidery conversion failed.",
            error={"code": "CATALOG_DIGITIZE_FAILED", "message": str(exc), "retryable": True},
        )
    finally:
        gc.collect()


@app.post("/api/admin/catalog/designs/from-photo")
async def admin_upload_catalog_photo_and_digitize(
    name: str = Form(...),
    category: str = Form(default="Street"),
    tags: str = Form(default=""),
    target_width_mm: float = Form(default=90.0),
    max_colors: int = Form(default=8),
    remove_bg: bool = Form(default=True),
    design_id_override: str = Form(default=""),
    file: UploadFile = File(...),
    _: bool = Depends(require_admin),
):
    """
    Upload a photo/artwork (PNG, JPG, WebP, SVG) and asynchronously:
    1) remove its background (u2netp), 2) digitize into PES/DST/JEF/EXP,
    3) validate with pyembroidery, and 4) publish straight into the live vault.
    """
    clean_name = name.strip()
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Design name must be at least 2 characters.")
    clean_cat = category.strip() if category.strip() in CATALOG_CATEGORIES else "Street"

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded photo file is empty.")

    try:
        checked = await asyncio.to_thread(
            validate_and_analyze_upload,
            raw,
            file.filename or "artwork.png",
            target_width_mm,
        )
    except ArtworkValidationError as exc:
        raise HTTPException(status_code=400, detail=exc.message) from exc

    clean_override = design_id_override.strip()
    existing = get_catalog_design(clean_override) if clean_override else None
    design_id = clean_override if clean_override else f"MI-ADM-{uuid.uuid4().hex[:6].upper()}"
    is_custom = existing["isCustomUpload"] if existing else (not clean_override or clean_override.startswith("MI-ADM-"))

    CATALOG_DIR.mkdir(parents=True, exist_ok=True)
    safe_base = "".join(ch for ch in design_id if ch.isalnum() or ch in ("-", "_"))
    bundle_dir = CATALOG_DIR / safe_base
    bundle_dir.mkdir(parents=True, exist_ok=True)

    ext = checked["kind"]
    orig_path = bundle_dir / f"original.{ext}"
    orig_path.write_bytes(checked["sanitized_bytes"])

    clamped_w = max(35.0, min(260.0, float(target_width_mm or 90.0)))
    clamped_colors = max(2, min(12, int(max_colors or 8)))

    job_id = f"job-{uuid.uuid4().hex[:12]}"
    job = create_job(
        job_id,
        design_id,
        "catalog_photo_digitize",
        "Queued for background removal & embroidery digitization...",
    )
    EXECUTOR.submit(
        _catalog_photo_digitize_runner,
        job_id,
        design_id,
        {
            "name": clean_name,
            "category": clean_cat,
            "tags": _parse_tags(tags),
            "original_path": str(orig_path),
            "is_svg": ext == "svg",
            "remove_bg": bool(remove_bg),
            "target_width_mm": clamped_w,
            "max_colors": clamped_colors,
            "is_custom": is_custom,
        },
    )
    return {"job": job, "design_id": design_id}


@app.post("/api/admin/catalog/designs")
async def admin_upload_catalog_design(
    name: str = Form(...),
    category: str = Form(default="Street"),
    stitch_count: int = Form(default=12500),
    tags: str = Form(default=""),
    asset_url: str = Form(default=""),
    remove_bg: bool = Form(default=False),
    file: Optional[UploadFile] = File(default=None),
    _: bool = Depends(require_admin),
):
    clean_name = name.strip()
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Design name must be at least 2 characters.")
    clean_cat = category.strip() if category.strip() in CATALOG_CATEGORIES else "Street"
    design_id = f"MI-ADM-{uuid.uuid4().hex[:6].upper()}"

    saved_path: Optional[str] = None
    final_url: Optional[str] = asset_url.strip() or None
    extra_meta: Dict[str, Any] = {"source_type": "photo"}
    final_stitch_count = max(500, min(60000, int(stitch_count or 12500)))

    if file is not None and file.filename:
        raw = await file.read()
        if not raw:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")
        ext = Path(file.filename).suffix.lower().lstrip(".")
        if ext in SUPPORTED_EXPORT_FORMATS:
            saved = await asyncio.to_thread(
                _save_catalog_embroidery_file, raw, file.filename, design_id
            )
            saved_path = saved["asset_path"]
            final_url = saved["asset_url"]
            final_stitch_count = saved["stitch_count"]
            extra_meta = {
                "source_type": "embroidery_file",
                "machine_files": saved["machine_files"],
                "validation_report": saved["validation_report"],
                "width_mm": saved["width_mm"],
                "height_mm": saved["height_mm"],
                "thread_count": saved["thread_count"],
                "threads": saved["threads"],
            }
        else:
            saved = await asyncio.to_thread(_save_catalog_upload, raw, file.filename, design_id, remove_bg)
            saved_path = saved["asset_path"]
            final_url = saved["asset_url"]

    if not final_url:
        raise HTTPException(
            status_code=400,
            detail="Upload an embroidery file (.pes/.dst/.jef/.exp), an image file, or provide an image URL.",
        )

    saved_design = upsert_catalog_design(
        {
            "id": design_id,
            "name": clean_name,
            "category": clean_cat,
            "stitch_count": final_stitch_count,
            "tags": _parse_tags(tags),
            "asset_path": saved_path,
            "asset_url": final_url,
            "is_custom": True,
            **extra_meta,
        }
    )
    return {"design": saved_design, "catalog": list_catalog_state()}


@app.put("/api/admin/catalog/designs/{design_id}")
async def admin_update_catalog_design(
    design_id: str,
    name: str = Form(...),
    category: str = Form(default="Street"),
    stitch_count: int = Form(default=12500),
    tags: str = Form(default=""),
    asset_url: str = Form(default=""),
    remove_bg: bool = Form(default=False),
    file: Optional[UploadFile] = File(default=None),
    _: bool = Depends(require_admin),
):
    clean_name = name.strip()
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Design name must be at least 2 characters.")
    clean_cat = category.strip() if category.strip() in CATALOG_CATEGORIES else "Street"
    existing = get_catalog_design(design_id)
    is_custom = existing["isCustomUpload"] if existing else design_id.startswith("MI-ADM-")

    saved_path: Optional[str] = existing.get("assetPath") if existing else None
    final_url: Optional[str] = asset_url.strip() or (existing.get("assetUrl") if existing else None)
    final_stitch_count = max(500, min(150000, int(stitch_count or (existing.get("stitchCount") if existing else 12500))))
    extra_meta: Dict[str, Any] = {}

    if file is not None and file.filename:
        raw = await file.read()
        if raw:
            ext = Path(file.filename).suffix.lower().lstrip(".")
            if ext in SUPPORTED_EXPORT_FORMATS:
                saved = await asyncio.to_thread(
                    _save_catalog_embroidery_file, raw, file.filename, design_id
                )
                saved_path = saved["asset_path"]
                final_url = saved["asset_url"]
                final_stitch_count = saved["stitch_count"]
                extra_meta = {
                    "source_type": "embroidery_file",
                    "machine_files": saved["machine_files"],
                    "validation_report": saved["validation_report"],
                    "width_mm": saved["width_mm"],
                    "height_mm": saved["height_mm"],
                    "thread_count": saved["thread_count"],
                    "threads": saved["threads"],
                }
            else:
                saved = await asyncio.to_thread(_save_catalog_upload, raw, file.filename, design_id, remove_bg)
                saved_path = saved["asset_path"]
                final_url = saved["asset_url"]

    saved_design = upsert_catalog_design(
        {
            "id": design_id,
            "name": clean_name,
            "category": clean_cat,
            "stitch_count": final_stitch_count,
            "tags": _parse_tags(tags),
            "asset_path": saved_path,
            "asset_url": final_url,
            "is_custom": is_custom,
            **extra_meta,
        }
    )
    return {"design": saved_design, "catalog": list_catalog_state()}


@app.get("/api/admin/catalog/designs/{design_id}/download/{fmt}")
def admin_download_catalog_machine_file(
    design_id: str,
    fmt: str,
    _: bool = Depends(require_admin),
):
    ext = fmt.lower().lstrip(".")
    if ext not in SUPPORTED_EXPORT_FORMATS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported machine format '.{ext}'. Allowed: {', '.join(SUPPORTED_EXPORT_FORMATS)}.",
        )
    design = get_catalog_design(design_id)
    if not design:
        raise HTTPException(status_code=404, detail="Catalog design not found.")

    val_report = design.get("validationReport") or {}
    fmt_report = (val_report.get("formats") or {}).get(ext) or {}
    if not val_report.get("valid") or not fmt_report.get("valid"):
        errs = fmt_report.get("errors") or val_report.get("errors") or ["Validation required."]
        raise HTTPException(
            status_code=422,
            detail=f"Download blocked: .{ext} failed pyembroidery validation ({'; '.join(errs)}).",
        )

    file_path = (design.get("machineFiles") or {}).get(ext)
    if not file_path or not Path(file_path).exists():
        starter_fallback = (STARTER_PACK_DIR / design_id / f"design.{ext}").resolve()
        if STARTER_PACK_DIR.resolve() in starter_fallback.parents and starter_fallback.is_file():
            file_path = str(starter_fallback)
        else:
            raise HTTPException(status_code=404, detail=f"Machine file .{ext} not available for this design.")

    safe_slug = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in design["name"]).strip("_") or design_id
    return FileResponse(
        str(file_path),
        media_type="application/octet-stream",
        filename=f"{safe_slug}_{design_id}.{ext}",
    )


@app.delete("/api/admin/catalog/designs/{design_id}")
def admin_delete_catalog_design(design_id: str, _: bool = Depends(require_admin)):
    res = delete_catalog_design(design_id)
    if res.get("asset_path"):
        try:
            p = Path(res["asset_path"]).resolve()
            if CATALOG_DIR.resolve() in p.parents and p.exists():
                p.unlink(missing_ok=True)
        except Exception:
            pass
    if res.get("was_custom"):
        safe_base = "".join(ch for ch in design_id if ch.isalnum() or ch in ("-", "_"))
        bundle_dir = (CATALOG_DIR / safe_base).resolve()
        if CATALOG_DIR.resolve() in bundle_dir.parents and bundle_dir.is_dir():
            shutil.rmtree(bundle_dir, ignore_errors=True)
    return {
        "deleted": {"id": design_id, "was_custom": res["was_custom"]},
        "catalog": list_catalog_state(),
    }


class RestoreCatalogRequest(BaseModel):
    design_id: Optional[str] = None


@app.post("/api/admin/catalog/restore")
def admin_restore_catalog_designs(
    req: RestoreCatalogRequest,
    _: bool = Depends(require_admin),
):
    count = restore_catalog_builtins(req.design_id)
    return {"restored_count": count, "catalog": list_catalog_state()}


# ================= Public Customer Order Status Tracking =================

_ORDER_TRACK_META = {
    "pending": {
        "step": 0,
        "label": "Order received",
        "message": "Queued for this week's embroidery batch. We'll start stitching soon.",
    },
    "processing": {
        "step": 1,
        "label": "Being stitched",
        "message": "Your garment is being stitched right now in our Kathmandu studio.",
    },
    "completed": {
        "step": 2,
        "label": "Completed & ready",
        "message": "Embroidery is completed and quality-checked, packed for weekend delivery.",
    },
    "delivered": {
        "step": 3,
        "label": "Delivered",
        "message": "Your MakeIt order has been delivered.",
    },
}


def _format_customer_tracking_order(ord_rec: Dict[str, Any]) -> Dict[str, Any]:
    status = (ord_rec.get("status") or "pending").lower()
    meta = _ORDER_TRACK_META.get(status, _ORDER_TRACK_META["pending"])
    full_name = (ord_rec.get("customer_name") or "").strip()
    first_name = full_name.split()[0] if full_name else "Customer"

    safe_items = []
    for item in ord_rec.get("items") or []:
        slots = item.get("embroiderySlots") or []
        safe_items.append(
            {
                "garmentName": item.get("garmentName") or "Custom garment",
                "colorName": item.get("colorName") or "",
                "size": item.get("size") or "",
                "quantity": int(item.get("quantity") or 1),
                "placementName": item.get("placementName") or "",
                "designName": item.get("designName") or "",
                "unitPrice": float(item.get("unitPrice") or 0),
                "embroiderySlots": [
                    {
                        "placementName": s.get("placementName") or "",
                        "designName": s.get("designName") or "",
                    }
                    for s in slots
                ],
            }
        )

    return {
        "order_number": ord_rec["order_number"],
        "status": status,
        "status_step": meta["step"],
        "status_label": meta["label"],
        "status_message": meta["message"],
        "customer_first_name": first_name,
        "delivery_window": ord_rec.get("delivery_window") or "",
        "payment_method": ord_rec.get("payment_method") or "",
        "total_npr": float(ord_rec.get("total_npr") or 0),
        "items": safe_items,
        "created_at": ord_rec.get("created_at"),
        "updated_at": ord_rec.get("updated_at"),
    }


@app.get("/api/orders/track")
def track_customer_orders(
    email: Optional[str] = None,
    order_number: Optional[str] = None,
    order_numbers: Optional[str] = None,
):
    clean_email = (email or "").strip().lower() or None
    clean_order_num = (order_number or "").strip().upper() or None
    parsed_nums = [
        part.strip().upper()
        for part in (order_numbers or "").split(",")
        if part.strip()
    ][:15]

    if clean_email and ("@" not in clean_email or "." not in clean_email.split("@")[-1]):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")
    if clean_order_num and len(clean_order_num) < 4:
        raise HTTPException(status_code=400, detail="Enter a valid order number (e.g. MI-B52-1234).")
    if not clean_email and not clean_order_num and not parsed_nums:
        raise HTTPException(
            status_code=400,
            detail="Provide your email address or order number to track order status.",
        )

    matched = find_orders_for_tracking(
        email=clean_email,
        order_number=clean_order_num,
        order_numbers=parsed_nums,
    )
    return {
        "orders": [_format_customer_tracking_order(o) for o in matched],
        "checked_at": utc_now_iso(),
    }


# ================= Customer Profile & Saved Designs Sync =================

class UserProfileUpdateRequest(BaseModel):
    email: str
    display_name: str = ""
    preferred_size: str = "L"
    saved_builds: List[Dict[str, Any]] = Field(default_factory=list)
    saved_stitches: List[Dict[str, Any]] = Field(default_factory=list)


def _validate_profile_email(raw_email: str) -> str:
    clean_email = (raw_email or "").strip().lower()
    if (
        not clean_email
        or len(clean_email) > 160
        or "@" not in clean_email
        or "." not in clean_email.split("@")[-1]
    ):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")
    return clean_email


@app.get("/api/profile")
def fetch_customer_profile(email: str):
    clean_email = _validate_profile_email(email)
    return {"profile": get_user_profile(clean_email)}


@app.put("/api/profile")
def update_customer_profile(req: UserProfileUpdateRequest):
    clean_email = _validate_profile_email(req.email)
    saved = upsert_user_profile(
        email=clean_email,
        display_name=req.display_name,
        preferred_size=req.preferred_size,
        saved_builds=req.saved_builds,
        saved_stitches=req.saved_stitches,
    )
    return {"profile": saved}


# ================= Storefront Pre-Made / Ready-Made Clothes CRUD =================

PREMADE_GARMENTS = {"hoodie", "tshirt", "jersey"}
PREMADE_COLORS = {"black", "off-white", "charcoal", "forest"}
PREMADE_VIEWS = {"front", "back"}


def _save_premade_photo(raw: bytes, filename: str, product_id: str) -> Dict[str, str]:
    try:
        checked = validate_and_analyze_upload(raw, filename or "garment.png", target_width_mm=200.0)
    except ArtworkValidationError as exc:
        raise HTTPException(status_code=400, detail=exc.message) from exc

    PREMADE_DIR.mkdir(parents=True, exist_ok=True)
    ext = checked["kind"]
    safe_base = "".join(ch for ch in product_id if ch.isalnum() or ch in ("-", "_"))
    target_path = PREMADE_DIR / f"{safe_base}.{ext}"
    target_path.write_bytes(checked["sanitized_bytes"])
    return {
        "photo_path": str(target_path),
        "photo_url": f"/api/premade/assets/{target_path.name}",
    }


def _parse_optional_price(raw_val: str) -> Optional[float]:
    cleaned = (raw_val or "").strip()
    if not cleaned:
        return None
    try:
        num = float(cleaned)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Custom price must be a valid number in NPR.") from exc
    if num < 100 or num > 100000:
        raise HTTPException(status_code=400, detail="Custom price must be between NPR 100 and NPR 100,000.")
    return round(num, 2)


@app.get("/api/premade/products")
def get_public_premade_products():
    return list_premade_state()


@app.get("/api/premade/assets/{filename}")
def serve_premade_asset(filename: str):
    clean_name = Path(filename).name
    if clean_name != filename or ".." in clean_name:
        raise HTTPException(status_code=400, detail="Invalid asset filename.")
    candidate = (PREMADE_DIR / clean_name).resolve()
    if PREMADE_DIR.resolve() not in candidate.parents or not candidate.exists():
        raise HTTPException(status_code=404, detail="Pre-made asset not found.")

    suffix = candidate.suffix.lower()
    mime_map = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
    }
    return FileResponse(str(candidate), media_type=mime_map.get(suffix, "application/octet-stream"))


@app.get("/api/starter-pack/assets/{filename}")
def serve_starter_pack_asset(filename: str):
    clean_name = Path(filename).name
    if clean_name != filename or ".." in clean_name:
        raise HTTPException(status_code=400, detail="Invalid asset filename.")
    candidate = (STARTER_PACK_DIR / clean_name).resolve()
    if STARTER_PACK_DIR.resolve() not in candidate.parents or not candidate.exists():
        raise HTTPException(status_code=404, detail="Starter pack asset not found.")
    suffix = candidate.suffix.lower()
    mime_map = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
    }
    return FileResponse(str(candidate), media_type=mime_map.get(suffix, "application/octet-stream"))


@app.post("/api/admin/premade/products")
async def admin_create_premade_product(
    name: str = Form(...),
    garment_id: str = Form(default="hoodie"),
    color_id: str = Form(default="black"),
    default_view: str = Form(default="front"),
    tag: str = Form(default=""),
    subtitle: str = Form(default=""),
    left_chest_design_id: str = Form(default=""),
    center_chest_design_id: str = Form(default=""),
    back_print_design_id: str = Form(default=""),
    price_override_npr: str = Form(default=""),
    photo_url: str = Form(default=""),
    file: Optional[UploadFile] = File(default=None),
    _: bool = Depends(require_admin),
):
    clean_name = name.strip()
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Product name must be at least 2 characters.")
    clean_garment = garment_id.strip().lower()
    if clean_garment not in PREMADE_GARMENTS:
        clean_garment = "hoodie"
    clean_color = color_id.strip().lower()
    if clean_color not in PREMADE_COLORS:
        clean_color = "black"
    clean_view = default_view.strip().lower()
    if clean_view not in PREMADE_VIEWS:
        clean_view = "front"

    product_id = f"PM-ADM-{uuid.uuid4().hex[:6].upper()}"
    saved_photo_path: Optional[str] = None
    final_photo_url: Optional[str] = photo_url.strip() or None

    if file is not None and file.filename:
        raw = await file.read()
        if raw:
            saved = await asyncio.to_thread(_save_premade_photo, raw, file.filename, product_id)
            saved_photo_path = saved["photo_path"]
            final_photo_url = saved["photo_url"]

    slot_designs = {
        "left-chest": left_chest_design_id.strip() or None,
        "center-chest": center_chest_design_id.strip() or None,
        "back-print": back_print_design_id.strip() or None,
    }

    saved_product = upsert_premade_product(
        {
            "id": product_id,
            "name": clean_name,
            "garment_id": clean_garment,
            "color_id": clean_color,
            "default_view": clean_view,
            "tag": tag.strip()[:40],
            "subtitle": subtitle.strip()[:160],
            "slot_designs": slot_designs,
            "price_override_npr": _parse_optional_price(price_override_npr),
            "photo_path": saved_photo_path,
            "photo_url": final_photo_url,
            "is_custom": True,
        }
    )
    return {"product": saved_product, "premade": list_premade_state()}


@app.put("/api/admin/premade/products/{product_id}")
async def admin_update_premade_product(
    product_id: str,
    name: str = Form(...),
    garment_id: str = Form(default="hoodie"),
    color_id: str = Form(default="black"),
    default_view: str = Form(default="front"),
    tag: str = Form(default=""),
    subtitle: str = Form(default=""),
    left_chest_design_id: str = Form(default=""),
    center_chest_design_id: str = Form(default=""),
    back_print_design_id: str = Form(default=""),
    price_override_npr: str = Form(default=""),
    photo_url: str = Form(default=""),
    clear_photo: bool = Form(default=False),
    file: Optional[UploadFile] = File(default=None),
    _: bool = Depends(require_admin),
):
    clean_name = name.strip()
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Product name must be at least 2 characters.")
    clean_garment = garment_id.strip().lower()
    if clean_garment not in PREMADE_GARMENTS:
        clean_garment = "hoodie"
    clean_color = color_id.strip().lower()
    if clean_color not in PREMADE_COLORS:
        clean_color = "black"
    clean_view = default_view.strip().lower()
    if clean_view not in PREMADE_VIEWS:
        clean_view = "front"

    existing = get_premade_product(product_id)
    is_custom = existing["isCustom"] if existing else product_id.startswith("PM-ADM-")

    saved_photo_path: Optional[str] = existing.get("photoPath") if existing else None
    final_photo_url: Optional[str] = existing.get("photoUrl") if existing else None

    if clear_photo:
        if saved_photo_path:
            try:
                p = Path(saved_photo_path).resolve()
                if PREMADE_DIR.resolve() in p.parents and p.exists():
                    p.unlink(missing_ok=True)
            except Exception:
                pass
        saved_photo_path = None
        final_photo_url = None
    elif photo_url.strip():
        final_photo_url = photo_url.strip()

    if file is not None and file.filename:
        raw = await file.read()
        if raw:
            saved = await asyncio.to_thread(_save_premade_photo, raw, file.filename, product_id)
            saved_photo_path = saved["photo_path"]
            final_photo_url = saved["photo_url"]

    slot_designs = {
        "left-chest": left_chest_design_id.strip() or None,
        "center-chest": center_chest_design_id.strip() or None,
        "back-print": back_print_design_id.strip() or None,
    }

    saved_product = upsert_premade_product(
        {
            "id": product_id,
            "name": clean_name,
            "garment_id": clean_garment,
            "color_id": clean_color,
            "default_view": clean_view,
            "tag": tag.strip()[:40],
            "subtitle": subtitle.strip()[:160],
            "slot_designs": slot_designs,
            "price_override_npr": _parse_optional_price(price_override_npr),
            "photo_path": saved_photo_path,
            "photo_url": final_photo_url,
            "is_custom": is_custom,
        }
    )
    return {"product": saved_product, "premade": list_premade_state()}


@app.delete("/api/admin/premade/products/{product_id}")
def admin_delete_premade_product(product_id: str, _: bool = Depends(require_admin)):
    res = delete_premade_product(product_id)
    if res.get("photo_path"):
        try:
            p = Path(res["photo_path"]).resolve()
            if PREMADE_DIR.resolve() in p.parents and p.exists():
                p.unlink(missing_ok=True)
        except Exception:
            pass
    return {
        "deleted": {"id": product_id, "was_custom": res["was_custom"]},
        "premade": list_premade_state(),
    }


class RestorePremadeRequest(BaseModel):
    product_id: Optional[str] = None


@app.post("/api/admin/premade/restore")
def admin_restore_premade_products(
    req: RestorePremadeRequest,
    _: bool = Depends(require_admin),
):
    count = restore_premade_builtins(req.product_id)
    return {"restored_count": count, "premade": list_premade_state()}


# ================= Production Single-Server Frontend (dist/ + SPA Fallback) =================

_STATIC_ASSET_EXTS = {
    ".js", ".mjs", ".css", ".map",
    ".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".ico", ".avif",
    ".woff", ".woff2", ".ttf", ".otf", ".eot",
    ".glb", ".gltf", ".bin", ".json", ".txt", ".xml", ".wasm",
}


@app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
def serve_spa_frontend(full_path: str):
    """
    Serves the compiled React/Vite frontend (dist/) from the same FastAPI server in production,
    with SPA fallback to dist/index.html for routes like /, /studio-login, and /studio-admin.
    Never intercepts /api/* paths or allows path traversal outside dist/.
    """
    cleaned = (full_path or "").lstrip("/")
    if cleaned == "api" or cleaned.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found.")

    dist_root = DIST_DIR.resolve()
    index_file = dist_root / "index.html"
    if not index_file.is_file():
        return {
            "ok": True,
            "service": "MakeIt Embroidery Engine API",
            "frontend_built": False,
            "hint": "Run 'npm run build' to compile dist/ for single-server mode, or use Vite on :5173.",
        }

    if cleaned:
        try:
            candidate = (dist_root / cleaned).resolve()
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid request path.")
        if not candidate.is_relative_to(dist_root):
            raise HTTPException(status_code=404, detail="Not found.")
        if candidate.is_file():
            headers = {}
            if cleaned.startswith("assets/"):
                headers["Cache-Control"] = "public, max-age=31536000, immutable"
            return FileResponse(str(candidate), headers=headers)
        if cleaned.startswith("assets/") or Path(cleaned).suffix.lower() in _STATIC_ASSET_EXTS:
            raise HTTPException(status_code=404, detail="Static asset not found.")

    return FileResponse(str(index_file), headers={"Cache-Control": "no-cache"})
