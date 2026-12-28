import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent


def _load_dotenv(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_dotenv(BACKEND_DIR / ".env")

ADMIN_API_KEY = os.environ.get("ADMIN_API_KEY", "").strip()
if not ADMIN_API_KEY:
    raise RuntimeError("ADMIN_API_KEY must be set in backend/.env")

ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "makeit-owner").strip()
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "").strip() or ADMIN_API_KEY
ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "shresthasuman1510@gmail.com").strip().lower()
ADMIN_SESSION_SECRET = os.environ.get("ADMIN_SESSION_SECRET", "").strip() or ADMIN_API_KEY
PUBLIC_APP_URL = os.environ.get("PUBLIC_APP_URL", "http://127.0.0.1:5173").strip().rstrip("/")
_cookie_secure_env = os.environ.get("ADMIN_COOKIE_SECURE", "").strip().lower()
if _cookie_secure_env in ("true", "1", "yes"):
    ADMIN_COOKIE_SECURE = True
elif _cookie_secure_env in ("false", "0", "no"):
    ADMIN_COOKIE_SECURE = False
else:
    ADMIN_COOKIE_SECURE = PUBLIC_APP_URL.lower().startswith("https://")

ADMIN_SESSION_TTL_SECONDS = 12 * 3600  # 12-hour signed HttpOnly session cookie
ADMIN_OTP_TTL_SECONDS = 600  # 10-minute single-use email verification window

SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.gmail.com").strip()
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587").strip() or "587")
SMTP_USER = os.environ.get("SMTP_USER", "").strip()
SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "").strip()
SMTP_FROM = os.environ.get("SMTP_FROM", "").strip() or SMTP_USER
RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "").strip()
RESEND_FROM = os.environ.get("RESEND_FROM", "MakeIt Studio <onboarding@resend.dev>").strip()

ALLOWED_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.environ.get(
        "ALLOWED_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173"
    ).split(",")
    if origin.strip()
]
if PUBLIC_APP_URL and PUBLIC_APP_URL not in ALLOWED_ORIGINS:
    ALLOWED_ORIGINS.append(PUBLIC_APP_URL)

DIST_DIR = PROJECT_ROOT / "dist"
_storage_dir_env = os.environ.get("STORAGE_DIR", "").strip()
STORAGE_DIR = Path(_storage_dir_env).resolve() if _storage_dir_env else (BACKEND_DIR / "storage")
STARTER_PACK_DIR = BACKEND_DIR / "starter_pack"
DESIGNS_DIR = STORAGE_DIR / "designs"
CATALOG_DIR = STORAGE_DIR / "catalog"
PREMADE_DIR = STORAGE_DIR / "premade"
MODELS_DIR = STORAGE_DIR / "rembg_models"
DEV_OUTBOX_DIR = STORAGE_DIR / "dev_outbox"
DB_PATH = STORAGE_DIR / "makeit.db"

DESIGNS_DIR.mkdir(parents=True, exist_ok=True)
CATALOG_DIR.mkdir(parents=True, exist_ok=True)
PREMADE_DIR.mkdir(parents=True, exist_ok=True)
MODELS_DIR.mkdir(parents=True, exist_ok=True)
DEV_OUTBOX_DIR.mkdir(parents=True, exist_ok=True)

# Keep rembg ONNX weights inside private backend storage (portable & sandbox-safe)
os.environ.setdefault("REMBG_HOME", str(MODELS_DIR))

LILO_ENGINE_DIR = PROJECT_ROOT / "tools" / "lilo" / "engine"
LILO_BRIDGE_SCRIPT = BACKEND_DIR / "workers" / "lilo_bridge.mjs"

_inkstitch_env = os.environ.get(
    "INKSTITCH_BIN", "tools/inkstitch/inkstitch/bin/inkstitch.exe"
)
INKSTITCH_BIN = (
    Path(_inkstitch_env)
    if Path(_inkstitch_env).is_absolute()
    else PROJECT_ROOT / _inkstitch_env
)

REMBG_MODEL = os.environ.get("REMBG_MODEL", "silueta").strip() or "silueta"

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_IMAGE_PIXELS = 25_000_000        # Decompression-bomb guard (~5000x5000)
MAX_REMBG_EDGE = int(os.environ.get("MAX_REMBG_EDGE", "1024").strip() or "1024")  # Low-RAM cap before ONNX inference
MIN_STITCH_COUNT = 50
MAX_STITCH_COUNT = 150_000
MAX_LONG_STITCH_MM = 12.0

# Realistic physical embroidery hoop limits per garment placement (mm)
PLACEMENT_HOOPS = {
    "left-chest": {
        "name": "Left chest (100 x 100 mm)",
        "max_width_mm": 100.0,
        "max_height_mm": 100.0,
        "default_width_mm": 85.0,
        "min_width_mm": 25.0,
    },
    "center-chest": {
        "name": "Center chest (220 x 220 mm)",
        "max_width_mm": 220.0,
        "max_height_mm": 220.0,
        "default_width_mm": 150.0,
        "min_width_mm": 40.0,
    },
    "back-print": {
        "name": "Back print (280 x 280 mm)",
        "max_width_mm": 280.0,
        "max_height_mm": 280.0,
        "default_width_mm": 210.0,
        "min_width_mm": 60.0,
    },
}

DEFAULT_PRICING_RULES = {
    "tshirt_base_price": 1499.0,
    "hoodie_base_price": 2899.0,
    "jersey_base_price": 2199.0,
    "per_1000_stitches_rate": 55.0,
    "per_thread_color_fee": 60.0,
    "setup_customization_fee": 150.0,
    "size_tier_small_max_mm": 100.0,
    "size_tier_small_fee": 0.0,
    "size_tier_medium_max_mm": 180.0,
    "size_tier_medium_fee": 150.0,
    "size_tier_large_fee": 350.0,
    "delivery_fee": 150.0,
    "free_delivery_threshold": 2500.0,
}

SUPPORTED_EXPORT_FORMATS = ("pes", "dst", "jef", "exp")
ORDER_STATUSES = ("pending", "processing", "completed", "delivered")
