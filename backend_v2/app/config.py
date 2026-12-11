"""Configuration management for Medicine-Check backend_v2."""

import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

BACKEND_V2_ROOT = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_V2_ROOT.parent

# Load backend_v2/.env first, falling back to backend/.env for shared local dev keys (without duplicating secrets)
load_dotenv(BACKEND_V2_ROOT / ".env")
load_dotenv(PROJECT_ROOT / "backend" / ".env")

DEFAULT_DB_PATH = BACKEND_V2_ROOT / "data" / "medicine_check_v2.db"
MIGRATIONS_DIR = BACKEND_V2_ROOT / "migrations"
BACKUPS_DIR = BACKEND_V2_ROOT / "data" / "backups"

JWT_SECRET = os.getenv("JWT_SECRET") or os.getenv("V2_JWT_SECRET") or secrets.token_urlsafe(32)
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "60"))
USER_JWT_EXPIRE_MINUTES = int(os.getenv("USER_JWT_EXPIRE_MINUTES", "1440"))

APP_ENV = (os.getenv("APP_ENV") or "development").strip().lower()
OTP_DEV_MODE = (os.getenv("OTP_DEV_MODE") or "true").strip().lower() == "true" and APP_ENV != "production"
SMS_PROVIDER = (os.getenv("SMS_PROVIDER") or "dev_console").strip().lower()
SMS_WEBHOOK_URL = (os.getenv("SMS_WEBHOOK_URL") or "").strip()
SMS_WEBHOOK_TOKEN = (os.getenv("SMS_WEBHOOK_TOKEN") or "").strip()
OTP_TTL_SECONDS = int(os.getenv("OTP_TTL_SECONDS", "300"))
OTP_RESEND_COOLDOWN_SECONDS = int(os.getenv("OTP_RESEND_COOLDOWN_SECONDS", "30"))
OTP_MAX_ATTEMPTS = int(os.getenv("OTP_MAX_ATTEMPTS", "5"))

TESSERACT_CMD = os.getenv("TESSERACT_CMD", r"C:\Program Files\Tesseract-OCR\tesseract.exe")

# External original data sources (read-only)
SOURCE_KRISHNA_CSV = Path(r"E:\Krishna\indian_medicine_data.csv")
SOURCE_KRISHNA_SEED_JSON = Path(r"E:\Krishna\backend\app\knowledge_base\sources\indian_medicines_seed.json")
SOURCE_KRISHNA_DB = Path(r"E:\Krishna\backend\medicine_check.db")
SOURCE_RAGHU_DB = Path(r"E:\Raghu\medverify-ai\database\medicines.db")
SOURCE_CURRENT_DB = PROJECT_ROOT / "backend" / "database" / "medicines.db"


def get_db_path() -> Path:
    override = os.getenv("MEDICINES_V2_DB_PATH") or os.getenv("MEDICINES_DB_PATH")
    if override:
        return Path(override)
    return DEFAULT_DB_PATH


def get_libsql_url() -> str:
    return (os.getenv("LIBSQL_URL") or "").strip()


def get_libsql_auth_token() -> str:
    return (os.getenv("LIBSQL_AUTH_TOKEN") or "").strip()


def is_turso_configured() -> bool:
    return bool(get_libsql_url())


def get_admin_access_key() -> str:
    return (os.getenv("ADMIN_ACCESS_KEY") or "").strip()


def get_cors_origins() -> list[str]:
    defaults = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ]
    raw = os.getenv("CORS_ORIGINS", "")
    extra = [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]
    seen = set(defaults)
    origins = list(defaults)
    for origin in extra:
        if origin not in seen:
            seen.add(origin)
            origins.append(origin)
    return origins
