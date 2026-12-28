import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from config import DB_PATH, DEFAULT_PRICING_RULES, STARTER_PACK_DIR


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def get_conn():
    conn = sqlite3.connect(str(DB_PATH), timeout=30, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            PRAGMA journal_mode=WAL;

            CREATE TABLE IF NOT EXISTS designs (
                id TEXT PRIMARY KEY,
                original_filename TEXT NOT NULL,
                original_path TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                is_svg INTEGER NOT NULL DEFAULT 0,
                transparent_path TEXT,
                edited_path TEXT,
                stitch_preview_path TEXT,
                quality_report_json TEXT,
                bg_removed INTEGER NOT NULL DEFAULT 0,
                bg_skipped INTEGER NOT NULL DEFAULT 0,
                placement TEXT NOT NULL DEFAULT 'left-chest',
                target_width_mm REAL NOT NULL DEFAULT 85.0,
                target_height_mm REAL,
                max_colors INTEGER NOT NULL DEFAULT 6,
                engine TEXT NOT NULL DEFAULT 'lilo',
                thread_overrides_json TEXT,
                stitch_metadata_json TEXT,
                validation_report_json TEXT,
                machine_files_json TEXT,
                pricing_json TEXT,
                approved INTEGER NOT NULL DEFAULT 0,
                approved_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                design_id TEXT NOT NULL,
                job_type TEXT NOT NULL,
                status TEXT NOT NULL,
                stage_message TEXT NOT NULL,
                result_json TEXT,
                error_json TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY(design_id) REFERENCES designs(id)
            );

            CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                order_number TEXT UNIQUE NOT NULL,
                customer_email TEXT NOT NULL,
                customer_name TEXT NOT NULL,
                phone TEXT NOT NULL,
                address TEXT NOT NULL,
                payment_method TEXT NOT NULL,
                delivery_window TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                subtotal_npr REAL NOT NULL,
                delivery_fee_npr REAL NOT NULL,
                total_npr REAL NOT NULL,
                items_json TEXT NOT NULL,
                notes TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS pricing_config (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                rules_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS catalog_designs (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                stitch_count INTEGER NOT NULL DEFAULT 12000,
                tags_json TEXT NOT NULL DEFAULT '[]',
                asset_path TEXT,
                asset_url TEXT,
                is_custom INTEGER NOT NULL DEFAULT 1,
                source_type TEXT NOT NULL DEFAULT 'photo',
                machine_files_json TEXT,
                validation_report_json TEXT,
                width_mm REAL,
                height_mm REAL,
                thread_count INTEGER,
                threads_json TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS removed_catalog_ids (
                design_id TEXT PRIMARY KEY,
                removed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS premade_products (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                garment_id TEXT NOT NULL,
                color_id TEXT NOT NULL,
                default_view TEXT NOT NULL DEFAULT 'front',
                tag TEXT NOT NULL DEFAULT '',
                subtitle TEXT NOT NULL DEFAULT '',
                slot_designs_json TEXT NOT NULL DEFAULT '{}',
                price_override_npr REAL,
                photo_path TEXT,
                photo_url TEXT,
                is_custom INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS removed_premade_ids (
                product_id TEXT PRIMARY KEY,
                removed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS admin_email_challenges (
                id TEXT PRIMARY KEY,
                email TEXT NOT NULL,
                code_hash TEXT NOT NULL,
                token_hash TEXT NOT NULL,
                expires_at INTEGER NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                used INTEGER NOT NULL DEFAULT 0,
                requested_ip TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS user_profiles (
                email TEXT PRIMARY KEY,
                display_name TEXT NOT NULL DEFAULT '',
                preferred_size TEXT NOT NULL DEFAULT 'L',
                saved_builds_json TEXT NOT NULL DEFAULT '[]',
                saved_stitches_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """
        )

        row = conn.execute("SELECT id FROM pricing_config WHERE id = 1").fetchone()
        if row is None:
            conn.execute(
                "INSERT INTO pricing_config (id, rules_json, updated_at) VALUES (1, ?, ?)",
                (json.dumps(DEFAULT_PRICING_RULES), utc_now_iso()),
            )

        # Safe incremental column migration for existing SQLite databases (Railway volume)
        existing_cols = {
            r["name"] for r in conn.execute("PRAGMA table_info(catalog_designs)").fetchall()
        }
        migrations = [
            ("source_type", "TEXT NOT NULL DEFAULT 'photo'"),
            ("machine_files_json", "TEXT"),
            ("validation_report_json", "TEXT"),
            ("width_mm", "REAL"),
            ("height_mm", "REAL"),
            ("thread_count", "INTEGER"),
            ("threads_json", "TEXT"),
        ]
        for col_name, col_def in migrations:
            if col_name not in existing_cols:
                conn.execute(f"ALTER TABLE catalog_designs ADD COLUMN {col_name} {col_def}")


def _decode_json(val: Optional[str], default: Any = None) -> Any:
    if not val:
        return default
    try:
        return json.loads(val)
    except Exception:
        return default


def row_to_design(row: Optional[sqlite3.Row]) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    d = dict(row)
    d["is_svg"] = bool(d["is_svg"])
    d["bg_removed"] = bool(d["bg_removed"])
    d["bg_skipped"] = bool(d["bg_skipped"])
    d["approved"] = bool(d["approved"])
    d["quality_report"] = _decode_json(d.pop("quality_report_json", None), {})
    d["thread_overrides"] = _decode_json(d.pop("thread_overrides_json", None), {})
    d["stitch_metadata"] = _decode_json(d.pop("stitch_metadata_json", None), None)
    d["validation_report"] = _decode_json(d.pop("validation_report_json", None), None)
    d["machine_files"] = _decode_json(d.pop("machine_files_json", None), {})
    d["pricing"] = _decode_json(d.pop("pricing_json", None), None)
    return d


def row_to_job(row: Optional[sqlite3.Row]) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    d = dict(row)
    d["result"] = _decode_json(d.pop("result_json", None), None)
    d["error"] = _decode_json(d.pop("error_json", None), None)
    return d


def row_to_order(row: Optional[sqlite3.Row]) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    d = dict(row)
    d["items"] = _decode_json(d.pop("items_json", None), [])
    return d


def get_pricing_rules() -> Dict[str, float]:
    with get_conn() as conn:
        row = conn.execute("SELECT rules_json FROM pricing_config WHERE id = 1").fetchone()
    saved = _decode_json(row["rules_json"], {}) if row else {}
    return {**DEFAULT_PRICING_RULES, **{k: float(v) for k, v in saved.items() if k in DEFAULT_PRICING_RULES}}


def save_pricing_rules(updates: Dict[str, Any]) -> Dict[str, float]:
    current = get_pricing_rules()
    for key in DEFAULT_PRICING_RULES:
        if key in updates and updates[key] is not None:
            val = float(updates[key])
            if val < 0:
                raise ValueError(f"{key} cannot be negative")
            current[key] = val
    with get_conn() as conn:
        conn.execute(
            "UPDATE pricing_config SET rules_json = ?, updated_at = ? WHERE id = 1",
            (json.dumps(current), utc_now_iso()),
        )
    return current


def create_design(record: Dict[str, Any]) -> Dict[str, Any]:
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO designs (
                id, original_filename, original_path, mime_type, is_svg,
                transparent_path, edited_path, quality_report_json,
                bg_removed, bg_skipped, placement, target_width_mm,
                target_height_mm, max_colors, engine, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["id"],
                record["original_filename"],
                record["original_path"],
                record["mime_type"],
                1 if record.get("is_svg") else 0,
                record.get("transparent_path"),
                record.get("edited_path"),
                json.dumps(record.get("quality_report", {})),
                1 if record.get("bg_removed") else 0,
                1 if record.get("bg_skipped") else 0,
                record.get("placement", "left-chest"),
                float(record.get("target_width_mm", 85.0)),
                record.get("target_height_mm"),
                int(record.get("max_colors", 6)),
                record.get("engine", "lilo"),
                now,
                now,
            ),
        )
    return get_design(record["id"])


def get_design(design_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM designs WHERE id = ?", (design_id,)).fetchone()
    return row_to_design(row)


def update_design_fields(design_id: str, fields: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if not fields:
        return get_design(design_id)
    json_cols = {
        "quality_report": "quality_report_json",
        "thread_overrides": "thread_overrides_json",
        "stitch_metadata": "stitch_metadata_json",
        "validation_report": "validation_report_json",
        "machine_files": "machine_files_json",
        "pricing": "pricing_json",
    }
    bool_cols = {"is_svg", "bg_removed", "bg_skipped", "approved"}
    set_parts = []
    values = []
    for k, v in fields.items():
        if k in json_cols:
            set_parts.append(f"{json_cols[k]} = ?")
            values.append(json.dumps(v) if v is not None else None)
        elif k in bool_cols:
            set_parts.append(f"{k} = ?")
            values.append(1 if v else 0)
        else:
            set_parts.append(f"{k} = ?")
            values.append(v)
    set_parts.append("updated_at = ?")
    values.append(utc_now_iso())
    values.append(design_id)

    with get_conn() as conn:
        conn.execute(f"UPDATE designs SET {', '.join(set_parts)} WHERE id = ?", values)
    return get_design(design_id)


def create_job(job_id: str, design_id: str, job_type: str, stage_message: str = "Queued") -> Dict[str, Any]:
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO jobs (id, design_id, job_type, status, stage_message, created_at, updated_at)
            VALUES (?, ?, ?, 'queued', ?, ?, ?)
            """,
            (job_id, design_id, job_type, stage_message, now, now),
        )
    return get_job(job_id)


def update_job(
    job_id: str,
    status: str,
    stage_message: str,
    result: Optional[Dict[str, Any]] = None,
    error: Optional[Dict[str, Any]] = None,
) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE jobs
            SET status = ?, stage_message = ?, result_json = ?, error_json = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                status,
                stage_message,
                json.dumps(result) if result is not None else None,
                json.dumps(error) if error is not None else None,
                utc_now_iso(),
                job_id,
            ),
        )
    return get_job(job_id)


def get_job(job_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
    return row_to_job(row)


def create_order(record: Dict[str, Any]) -> Dict[str, Any]:
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO orders (
                id, order_number, customer_email, customer_name, phone, address,
                payment_method, delivery_window, status, subtotal_npr,
                delivery_fee_npr, total_npr, items_json, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["id"],
                record["order_number"],
                record["customer_email"],
                record["customer_name"],
                record["phone"],
                record["address"],
                record["payment_method"],
                record["delivery_window"],
                record.get("status", "pending"),
                float(record["subtotal_npr"]),
                float(record["delivery_fee_npr"]),
                float(record["total_npr"]),
                json.dumps(record.get("items", [])),
                record.get("notes", ""),
                now,
                now,
            ),
        )
    return get_order(record["id"])


def get_order(order_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
    return row_to_order(row)


def list_orders() -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM orders ORDER BY created_at DESC").fetchall()
    return [row_to_order(r) for r in rows]


def find_orders_for_tracking(
    *,
    email: Optional[str] = None,
    order_number: Optional[str] = None,
    order_numbers: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    clauses: List[str] = []
    params: List[Any] = []

    if email and email.strip():
        clauses.append("LOWER(customer_email) = ?")
        params.append(email.strip().lower())

    if order_number and order_number.strip():
        clauses.append("UPPER(order_number) = ?")
        params.append(order_number.strip().upper())

    clean_nums = [n.strip().upper() for n in (order_numbers or []) if n and n.strip()][:15]
    if clean_nums:
        placeholders = ",".join("?" for _ in clean_nums)
        clauses.append(f"UPPER(order_number) IN ({placeholders})")
        params.extend(clean_nums)

    if not clauses:
        return []

    sql = f"SELECT * FROM orders WHERE {' OR '.join(clauses)} ORDER BY created_at DESC LIMIT 30"
    with get_conn() as conn:
        rows = conn.execute(sql, params).fetchall()
    return [row_to_order(r) for r in rows]


def update_order_status(order_id: str, status: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        conn.execute(
            "UPDATE orders SET status = ?, updated_at = ? WHERE id = ?",
            (status, utc_now_iso(), order_id),
        )
    return get_order(order_id)


# ================= Storefront Catalog Designs CRUD (Admin Upload / Delete) =================

def row_to_catalog_design(row: Optional[sqlite3.Row]) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    d = dict(row)
    machine_files = _decode_json(d.get("machine_files_json"), {}) or {}
    validation_report = _decode_json(d.get("validation_report_json"), None)
    threads = _decode_json(d.get("threads_json"), []) or []
    thread_hexes = [t.get("hex") for t in threads if isinstance(t, dict) and t.get("hex")][:3]
    return {
        "id": d["id"],
        "name": d["name"],
        "category": d["category"],
        "stitchCount": int(d["stitch_count"]),
        "tags": _decode_json(d.get("tags_json"), []),
        "assetPath": d.get("asset_path"),
        "assetUrl": d.get("asset_url"),
        "isCustomUpload": bool(d["is_custom"]),
        "isEdited": not bool(d["is_custom"]),
        "sourceType": d.get("source_type") or "photo",
        "machineFiles": machine_files,
        "availableFormats": list(machine_files.keys()),
        "validationReport": validation_report,
        "validationValid": bool(validation_report.get("valid")) if isinstance(validation_report, dict) else False,
        "widthMm": float(d["width_mm"]) if d.get("width_mm") is not None else None,
        "heightMm": float(d["height_mm"]) if d.get("height_mm") is not None else None,
        "threadCount": int(d["thread_count"]) if d.get("thread_count") is not None else None,
        "threads": threads,
        "featured": True,
        "motif": "himalaya",
        "colors": thread_hexes if thread_hexes else ["#F5F5F2", "#1F4BFF", "#94A3B8"],
        "frame": "none",
        "createdAt": d["created_at"],
        "updatedAt": d["updated_at"],
    }


def _strip_private_catalog_fields(item: Dict[str, Any]) -> Dict[str, Any]:
    return {k: v for k, v in item.items() if k not in ("assetPath", "machineFiles", "validationReport")}


def list_catalog_state() -> Dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM catalog_designs ORDER BY created_at DESC"
        ).fetchall()
        rem_rows = conn.execute(
            "SELECT design_id FROM removed_catalog_ids ORDER BY removed_at DESC"
        ).fetchall()

    custom_designs: List[Dict[str, Any]] = []
    edited_builtins: Dict[str, Dict[str, Any]] = {}

    for r in rows:
        item = row_to_catalog_design(r)
        if not item:
            continue
        public_item = _strip_private_catalog_fields(item)
        if item["isCustomUpload"]:
            custom_designs.append(public_item)
        else:
            edited_builtins[item["id"]] = public_item

    return {
        "custom_designs": custom_designs,
        "edited_builtins": edited_builtins,
        "removed_ids": [r["design_id"] for r in rem_rows],
    }


def get_catalog_design(design_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM catalog_designs WHERE id = ?", (design_id,)
        ).fetchone()
    return row_to_catalog_design(row)


def upsert_catalog_design(record: Dict[str, Any]) -> Dict[str, Any]:
    now = utc_now_iso()
    existing = get_catalog_design(record["id"])
    created_at = existing["createdAt"] if existing else now
    is_custom = 1 if record.get("is_custom", True) else 0
    source_type = record.get("source_type") or (existing.get("sourceType") if existing else "photo")
    machine_files = record.get("machine_files")
    validation_report = record.get("validation_report")
    threads = record.get("threads")

    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO catalog_designs (
                id, name, category, stitch_count, tags_json,
                asset_path, asset_url, is_custom,
                source_type, machine_files_json, validation_report_json,
                width_mm, height_mm, thread_count, threads_json,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                category = excluded.category,
                stitch_count = excluded.stitch_count,
                tags_json = excluded.tags_json,
                asset_path = COALESCE(excluded.asset_path, catalog_designs.asset_path),
                asset_url = COALESCE(excluded.asset_url, catalog_designs.asset_url),
                source_type = COALESCE(excluded.source_type, catalog_designs.source_type),
                machine_files_json = COALESCE(excluded.machine_files_json, catalog_designs.machine_files_json),
                validation_report_json = COALESCE(excluded.validation_report_json, catalog_designs.validation_report_json),
                width_mm = COALESCE(excluded.width_mm, catalog_designs.width_mm),
                height_mm = COALESCE(excluded.height_mm, catalog_designs.height_mm),
                thread_count = COALESCE(excluded.thread_count, catalog_designs.thread_count),
                threads_json = COALESCE(excluded.threads_json, catalog_designs.threads_json),
                updated_at = excluded.updated_at
            """,
            (
                record["id"],
                record["name"],
                record["category"],
                int(record.get("stitch_count", 12000)),
                json.dumps(record.get("tags", [])),
                record.get("asset_path"),
                record.get("asset_url"),
                is_custom,
                source_type,
                json.dumps(machine_files) if machine_files is not None else None,
                json.dumps(validation_report) if validation_report is not None else None,
                float(record["width_mm"]) if record.get("width_mm") is not None else None,
                float(record["height_mm"]) if record.get("height_mm") is not None else None,
                int(record["thread_count"]) if record.get("thread_count") is not None else None,
                json.dumps(threads) if threads is not None else None,
                created_at,
                now,
            ),
        )
        # Ensure restored if previously deleted
        conn.execute("DELETE FROM removed_catalog_ids WHERE design_id = ?", (record["id"],))
    saved = get_catalog_design(record["id"])
    return _strip_private_catalog_fields(saved)


def delete_catalog_design(design_id: str) -> Dict[str, Any]:
    existing = get_catalog_design(design_id)
    deleted_path = None
    machine_files = {}
    was_custom = False
    is_starter = design_id.startswith(("MI-PACK-", "MI-CN-", "MI-KR-", "MI-AN-", "MI-ST-", "MI-TY-"))
    with get_conn() as conn:
        if is_starter:
            # Starter pack item: remove from active catalog and record in removed_catalog_ids so it stays hidden (restorable)
            conn.execute("DELETE FROM catalog_designs WHERE id = ?", (design_id,))
            conn.execute(
                "INSERT OR REPLACE INTO removed_catalog_ids (design_id, removed_at) VALUES (?, ?)",
                (design_id, utc_now_iso()),
            )
        elif existing and existing["isCustomUpload"]:
            was_custom = True
            deleted_path = existing.get("assetPath")
            machine_files = existing.get("machineFiles") or {}
            conn.execute("DELETE FROM catalog_designs WHERE id = ?", (design_id,))
        else:
            # Built-in vault item: hide in removed_catalog_ids
            conn.execute(
                "INSERT OR REPLACE INTO removed_catalog_ids (design_id, removed_at) VALUES (?, ?)",
                (design_id, utc_now_iso()),
            )
    return {
        "deleted_id": design_id,
        "was_custom": was_custom,
        "asset_path": deleted_path,
        "machine_files": machine_files,
    }


def seed_starter_pack() -> int:
    """
    Auto-seed bundled royalty-free digitized embroidery packs (backend/starter_pack/manifest.json)
    into catalog_designs on startup (works identically on Windows dev and Linux Railway containers).
    Respects admin deletions recorded in removed_catalog_ids.
    """
    manifest_path = STARTER_PACK_DIR / "manifest.json"
    if not manifest_path.is_file():
        return 0
    try:
        items = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception:
        return 0
    if not isinstance(items, list):
        return 0

    with get_conn() as conn:
        removed_ids = {
            r["design_id"] for r in conn.execute("SELECT design_id FROM removed_catalog_ids").fetchall()
        }

    seeded = 0
    for item in items:
        did = str(item.get("id") or "").strip()
        if not did or did in removed_ids:
            continue

        rel_files = item.get("files") or {}
        resolved_files = {}
        for ext, rel in rel_files.items():
            fpath = (STARTER_PACK_DIR / rel).resolve()
            if fpath.is_file():
                resolved_files[ext] = str(fpath)
        if not resolved_files:
            continue

        preview_rel = item.get("preview") or ""
        preview_path = (STARTER_PACK_DIR / preview_rel).resolve() if preview_rel else None
        asset_url = f"/api/starter-pack/assets/{preview_path.name}?v=6" if (preview_path and preview_path.is_file()) else None

        existing = get_catalog_design(did)
        if existing:
            # Refresh if OS paths changed (Windows -> Linux Railway) or bundled starter pack was upgraded
            existing_files = existing.get("machineFiles") or {}
            needs_path_refresh = any(not Path(p).is_file() for p in existing_files.values()) or not existing_files
            needs_pack_refresh = (
                not existing.get("isCustomUpload")
                and (
                    existing.get("assetUrl") != asset_url
                    or int(existing.get("stitchCount") or 0) != int(item.get("stitch_count", 8000))
                )
            )
            if not needs_path_refresh and not needs_pack_refresh:
                continue

        val_report = item.get("validation_report") or {
            "valid": True,
            "placement": "back-print",
            "formats": {ext: {"valid": True, "format": ext} for ext in resolved_files},
            "warnings": [],
            "errors": [],
        }

        upsert_catalog_design(
            {
                "id": did,
                "name": item["name"],
                "category": item.get("category", "Anime"),
                "stitch_count": int(item.get("stitch_count", 8000)),
                "tags": item.get("tags") or [],
                "asset_path": str(preview_path) if (preview_path and preview_path.is_file()) else None,
                "asset_url": asset_url,
                "is_custom": False,
                "source_type": "embroidery_file",
                "machine_files": resolved_files,
                "validation_report": val_report,
                "width_mm": item.get("width_mm"),
                "height_mm": item.get("height_mm"),
                "thread_count": item.get("thread_count"),
                "threads": item.get("threads") or [],
            }
        )
        seeded += 1
    return seeded


def restore_catalog_builtins(design_id: Optional[str] = None) -> int:
    with get_conn() as conn:
        if design_id:
            cur = conn.execute(
                "DELETE FROM removed_catalog_ids WHERE design_id = ?", (design_id,)
            )
            count = cur.rowcount
        else:
            cur = conn.execute("DELETE FROM removed_catalog_ids")
            count = cur.rowcount
    seed_starter_pack()
    return count


# ================= Storefront Pre-Made / Ready-Made Clothes CRUD =================

def row_to_premade_product(row: Optional[sqlite3.Row]) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    d = dict(row)
    raw_slots = _decode_json(d.get("slot_designs_json"), {})
    slot_designs = {
        "left-chest": raw_slots.get("left-chest") or None,
        "center-chest": raw_slots.get("center-chest") or None,
        "back-print": raw_slots.get("back-print") or None,
    }
    price_override = d.get("price_override_npr")
    return {
        "id": d["id"],
        "name": d["name"],
        "garmentId": d["garment_id"],
        "colorId": d["color_id"],
        "defaultView": d.get("default_view") or "front",
        "tag": d.get("tag") or "",
        "subtitle": d.get("subtitle") or "",
        "slotDesigns": slot_designs,
        "priceOverrideNpr": float(price_override) if price_override is not None else None,
        "photoPath": d.get("photo_path"),
        "photoUrl": d.get("photo_url"),
        "isCustom": bool(d["is_custom"]),
        "isEdited": not bool(d["is_custom"]),
        "createdAt": d["created_at"],
        "updatedAt": d["updated_at"],
    }


def list_premade_state() -> Dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM premade_products ORDER BY created_at DESC"
        ).fetchall()
        rem_rows = conn.execute(
            "SELECT product_id FROM removed_premade_ids ORDER BY removed_at DESC"
        ).fetchall()

    custom_products: List[Dict[str, Any]] = []
    edited_builtins: Dict[str, Dict[str, Any]] = {}

    for r in rows:
        item = row_to_premade_product(r)
        if not item:
            continue
        public_item = {k: v for k, v in item.items() if k != "photoPath"}
        if item["isCustom"]:
            custom_products.append(public_item)
        else:
            edited_builtins[item["id"]] = public_item

    return {
        "custom_products": custom_products,
        "edited_builtins": edited_builtins,
        "removed_ids": [r["product_id"] for r in rem_rows],
    }


def get_premade_product(product_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM premade_products WHERE id = ?", (product_id,)
        ).fetchone()
    return row_to_premade_product(row)


def upsert_premade_product(record: Dict[str, Any]) -> Dict[str, Any]:
    now = utc_now_iso()
    existing = get_premade_product(record["id"])
    created_at = existing["createdAt"] if existing else now
    is_custom = 1 if record.get("is_custom", True) else 0
    price_override = record.get("price_override_npr")
    if price_override is not None:
        price_override = float(price_override)

    slot_designs = record.get("slot_designs") or {}
    clean_slots = {
        "left-chest": slot_designs.get("left-chest") or None,
        "center-chest": slot_designs.get("center-chest") or None,
        "back-print": slot_designs.get("back-print") or None,
    }

    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO premade_products (
                id, name, garment_id, color_id, default_view, tag, subtitle,
                slot_designs_json, price_override_npr, photo_path, photo_url,
                is_custom, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                garment_id = excluded.garment_id,
                color_id = excluded.color_id,
                default_view = excluded.default_view,
                tag = excluded.tag,
                subtitle = excluded.subtitle,
                slot_designs_json = excluded.slot_designs_json,
                price_override_npr = excluded.price_override_npr,
                photo_path = excluded.photo_path,
                photo_url = excluded.photo_url,
                updated_at = excluded.updated_at
            """,
            (
                record["id"],
                record["name"],
                record["garment_id"],
                record["color_id"],
                record.get("default_view", "front"),
                record.get("tag", ""),
                record.get("subtitle", ""),
                json.dumps(clean_slots),
                price_override,
                record.get("photo_path"),
                record.get("photo_url"),
                is_custom,
                created_at,
                now,
            ),
        )
        conn.execute("DELETE FROM removed_premade_ids WHERE product_id = ?", (record["id"],))

    saved = get_premade_product(record["id"])
    return {k: v for k, v in saved.items() if k != "photoPath"}


def delete_premade_product(product_id: str) -> Dict[str, Any]:
    existing = get_premade_product(product_id)
    deleted_path = None
    was_custom = False
    with get_conn() as conn:
        if existing and existing["isCustom"]:
            was_custom = True
            deleted_path = existing.get("photoPath")
            conn.execute("DELETE FROM premade_products WHERE id = ?", (product_id,))
        else:
            conn.execute(
                "INSERT OR REPLACE INTO removed_premade_ids (product_id, removed_at) VALUES (?, ?)",
                (product_id, utc_now_iso()),
            )
    return {"deleted_id": product_id, "was_custom": was_custom, "photo_path": deleted_path}


def restore_premade_builtins(product_id: Optional[str] = None) -> int:
    with get_conn() as conn:
        if product_id:
            cur = conn.execute(
                "DELETE FROM removed_premade_ids WHERE product_id = ?", (product_id,)
            )
            return cur.rowcount
        cur = conn.execute("DELETE FROM removed_premade_ids")
        return cur.rowcount


def create_admin_email_challenge(
    challenge_id: str,
    email: str,
    code_hash: str,
    token_hash: str,
    expires_at: int,
    requested_ip: str = "",
) -> Dict[str, Any]:
    now = utc_now_iso()
    clean_email = email.strip().lower()
    with get_conn() as conn:
        # Invalidate any previous unused challenges for this email so only the newest code/link works
        conn.execute(
            "UPDATE admin_email_challenges SET used = 1 WHERE email = ? AND used = 0",
            (clean_email,),
        )
        conn.execute(
            """
            INSERT INTO admin_email_challenges (
                id, email, code_hash, token_hash, expires_at, attempts, used, requested_ip, created_at
            ) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)
            """,
            (challenge_id, clean_email, code_hash, token_hash, int(expires_at), requested_ip, now),
        )
    return {"id": challenge_id, "email": clean_email, "expires_at": int(expires_at)}


def get_latest_active_admin_challenge(email: str, now_ts: int) -> Optional[Dict[str, Any]]:
    clean_email = email.strip().lower()
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT * FROM admin_email_challenges
            WHERE email = ? AND used = 0 AND expires_at >= ?
            ORDER BY created_at DESC
            LIMIT 1
            """,
            (clean_email, int(now_ts)),
        ).fetchone()
    return dict(row) if row else None


def get_active_admin_challenge_by_token_hash(
    token_hash: str, now_ts: int
) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT * FROM admin_email_challenges
            WHERE token_hash = ? AND used = 0 AND expires_at >= ?
            LIMIT 1
            """,
            (token_hash, int(now_ts)),
        ).fetchone()
    return dict(row) if row else None


def increment_admin_challenge_attempts(challenge_id: str, max_attempts: int = 5) -> int:
    with get_conn() as conn:
        conn.execute(
            "UPDATE admin_email_challenges SET attempts = attempts + 1 WHERE id = ?",
            (challenge_id,),
        )
        row = conn.execute(
            "SELECT attempts FROM admin_email_challenges WHERE id = ?",
            (challenge_id,),
        ).fetchone()
        attempts = int(row["attempts"]) if row else max_attempts
        if attempts >= max_attempts:
            conn.execute(
                "UPDATE admin_email_challenges SET used = 1 WHERE id = ?",
                (challenge_id,),
            )
    return attempts


def mark_admin_challenge_used(challenge_id: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "UPDATE admin_email_challenges SET used = 1 WHERE id = ?",
            (challenge_id,),
        )


def get_user_profile(email: str) -> Dict[str, Any]:
    clean_email = email.strip().lower()
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM user_profiles WHERE email = ?",
            (clean_email,),
        ).fetchone()
    if not row:
        return {
            "email": clean_email,
            "display_name": "",
            "preferred_size": "L",
            "saved_builds": [],
            "saved_stitches": [],
            "updated_at": None,
        }
    return {
        "email": row["email"],
        "display_name": row["display_name"] or "",
        "preferred_size": row["preferred_size"] or "L",
        "saved_builds": _decode_json(row["saved_builds_json"], []),
        "saved_stitches": _decode_json(row["saved_stitches_json"], []),
        "updated_at": row["updated_at"],
    }


def upsert_user_profile(
    email: str,
    display_name: str,
    preferred_size: str,
    saved_builds: List[Dict[str, Any]],
    saved_stitches: List[Dict[str, Any]],
) -> Dict[str, Any]:
    clean_email = email.strip().lower()
    clean_name = (display_name or "").strip()[:60]
    clean_size = (preferred_size or "L").strip().upper()
    if clean_size not in ("S", "M", "L", "XL"):
        clean_size = "L"
    clean_builds = [b for b in (saved_builds or []) if isinstance(b, dict)][:50]
    clean_stitches = [s for s in (saved_stitches or []) if isinstance(s, dict)][:60]
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO user_profiles (
                email, display_name, preferred_size,
                saved_builds_json, saved_stitches_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(email) DO UPDATE SET
                display_name = excluded.display_name,
                preferred_size = excluded.preferred_size,
                saved_builds_json = excluded.saved_builds_json,
                saved_stitches_json = excluded.saved_stitches_json,
                updated_at = excluded.updated_at
            """,
            (
                clean_email,
                clean_name,
                clean_size,
                json.dumps(clean_builds),
                json.dumps(clean_stitches),
                now,
                now,
            ),
        )
    return get_user_profile(clean_email)
