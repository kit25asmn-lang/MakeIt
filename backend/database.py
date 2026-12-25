import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from config import DB_PATH, DEFAULT_PRICING_RULES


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
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS removed_catalog_ids (
                design_id TEXT PRIMARY KEY,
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
            """
        )

        row = conn.execute("SELECT id FROM pricing_config WHERE id = 1").fetchone()
        if row is None:
            conn.execute(
                "INSERT INTO pricing_config (id, rules_json, updated_at) VALUES (1, ?, ?)",
                (json.dumps(DEFAULT_PRICING_RULES), utc_now_iso()),
            )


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
        "featured": True,
        "motif": "himalaya",
        "colors": ["#F5F5F2", "#1F4BFF", "#94A3B8"],
        "frame": "none",
        "createdAt": d["created_at"],
        "updatedAt": d["updated_at"],
    }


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
        public_item = {k: v for k, v in item.items() if k != "assetPath"}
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
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO catalog_designs (
                id, name, category, stitch_count, tags_json,
                asset_path, asset_url, is_custom, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                category = excluded.category,
                stitch_count = excluded.stitch_count,
                tags_json = excluded.tags_json,
                asset_path = COALESCE(excluded.asset_path, catalog_designs.asset_path),
                asset_url = COALESCE(excluded.asset_url, catalog_designs.asset_url),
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
                created_at,
                now,
            ),
        )
        # Ensure restored if previously deleted
        conn.execute("DELETE FROM removed_catalog_ids WHERE design_id = ?", (record["id"],))
    saved = get_catalog_design(record["id"])
    return {k: v for k, v in saved.items() if k != "assetPath"}


def delete_catalog_design(design_id: str) -> Dict[str, Any]:
    existing = get_catalog_design(design_id)
    deleted_path = None
    was_custom = False
    with get_conn() as conn:
        if existing and existing["isCustomUpload"]:
            was_custom = True
            deleted_path = existing.get("assetPath")
            conn.execute("DELETE FROM catalog_designs WHERE id = ?", (design_id,))
        else:
            # Built-in vault item: hide in removed_catalog_ids
            conn.execute(
                "INSERT OR REPLACE INTO removed_catalog_ids (design_id, removed_at) VALUES (?, ?)",
                (design_id, utc_now_iso()),
            )
    return {"deleted_id": design_id, "was_custom": was_custom, "asset_path": deleted_path}


def restore_catalog_builtins(design_id: Optional[str] = None) -> int:
    with get_conn() as conn:
        if design_id:
            cur = conn.execute(
                "DELETE FROM removed_catalog_ids WHERE design_id = ?", (design_id,)
            )
            return cur.rowcount
        cur = conn.execute("DELETE FROM removed_catalog_ids")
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
