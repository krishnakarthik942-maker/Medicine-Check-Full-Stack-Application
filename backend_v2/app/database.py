"""SQLite database initialization and connection helpers for backend_v2."""

import os
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple, Union

from app.config import (
    MIGRATIONS_DIR,
    get_db_path,
    get_libsql_auth_token,
    get_libsql_url,
    is_turso_configured,
)

_COUNT_CACHE_LOCK = threading.Lock()
_COUNT_CACHE: Dict[str, Tuple[float, int]] = {}
# Health checks and read paths share this cache; avoid repeatedly counting 252k+ rows in remote Turso.
_COUNT_TTL_SECONDS = 300.0


def invalidate_medicine_count_cache(db_path: Optional[Path] = None) -> None:
    key = str(Path(db_path) if db_path else get_db_path())
    with _COUNT_CACHE_LOCK:
        _COUNT_CACHE.pop(key, None)


def get_cached_medicine_count(db_path: Optional[Path] = None) -> int:
    path = Path(db_path) if db_path else get_db_path()
    key = str(path)
    now = time.monotonic()
    with _COUNT_CACHE_LOCK:
        cached = _COUNT_CACHE.get(key)
        if cached and (now - cached[0]) < _COUNT_TTL_SECONDS:
            return cached[1]
    with get_connection(path) as conn:
        cnt = int(conn.execute("SELECT COUNT(*) FROM medicines").fetchone()[0])
    with _COUNT_CACHE_LOCK:
        _COUNT_CACHE[key] = (now, cnt)
    return cnt


class LibsqlRow:
    """sqlite3.Row-compatible row wrapper for libsql result tuples."""

    def __init__(self, columns: Sequence[str], values: Sequence[Any]) -> None:
        self._columns = tuple(columns)
        self._values = tuple(values)
        self._index = {col: idx for idx, col in enumerate(self._columns)}

    def __getitem__(self, key: Union[str, int, slice]) -> Any:
        if isinstance(key, str):
            return self._values[self._index[key]]
        return self._values[key]

    def keys(self) -> List[str]:
        return list(self._columns)

    def __iter__(self):
        return iter(self._values)

    def __len__(self) -> int:
        return len(self._values)


class LibsqlCursor:
    """Cursor wrapper returning LibsqlRow instances."""

    def __init__(self, inner: Any) -> None:
        self._inner = inner

    @property
    def description(self) -> Any:
        return self._inner.description

    @property
    def lastrowid(self) -> Any:
        return self._inner.lastrowid

    @property
    def rowcount(self) -> int:
        return self._inner.rowcount

    def _columns(self) -> List[str]:
        desc = self._inner.description
        if not desc:
            return []
        return [col[0] for col in desc]

    def fetchone(self) -> Optional[LibsqlRow]:
        row = self._inner.fetchone()
        if row is None:
            return None
        return LibsqlRow(self._columns(), row)

    def fetchall(self) -> List[LibsqlRow]:
        rows = self._inner.fetchall()
        cols = self._columns()
        return [LibsqlRow(cols, r) for r in rows]

    def fetchmany(self, size: int = 1) -> List[LibsqlRow]:
        rows = self._inner.fetchmany(size)
        cols = self._columns()
        return [LibsqlRow(cols, r) for r in rows]

    def __iter__(self):
        cols = self._columns()
        for row in self._inner:
            yield LibsqlRow(cols, row)

    def close(self) -> None:
        self._inner.close()


class LibsqlConnection:
    """sqlite3.Connection-compatible wrapper for Turso/libsql."""

    def __init__(self, inner: Any) -> None:
        self._inner = inner

    def cursor(self) -> LibsqlCursor:
        return LibsqlCursor(self._inner.cursor())

    def execute(self, sql: str, params: Sequence[Any] = ()) -> LibsqlCursor:
        upper = sql.strip().upper()
        if upper.startswith(
            (
                "PRAGMA SYNCHRONOUS",
                "PRAGMA JOURNAL_MODE",
                "PRAGMA CACHE_SIZE",
                "PRAGMA TEMP_STORE",
                "PRAGMA MMAP_SIZE",
                "ANALYZE",
            )
        ):
            return LibsqlCursor(self._inner.execute("SELECT 1 WHERE 0"))
        return LibsqlCursor(self._inner.execute(sql, tuple(params)))

    def executemany(self, sql: str, seq_of_params: Iterable[Sequence[Any]]) -> LibsqlCursor:
        return LibsqlCursor(self._inner.executemany(sql, [tuple(p) for p in seq_of_params]))

    def executescript(self, sql: str) -> Any:
        return self._inner.executescript(sql)

    def commit(self) -> None:
        self._inner.commit()

    def rollback(self) -> None:
        self._inner.rollback()

    def close(self) -> None:
        self._inner.close()

    def __enter__(self) -> "LibsqlConnection":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        if exc_type is None:
            self._inner.commit()
        else:
            self._inner.rollback()


def _should_use_turso(db_path: Optional[Path] = None) -> bool:
    if not is_turso_configured():
        return False
    if os.getenv("MEDICINES_V2_DB_PATH") or os.getenv("MEDICINES_DB_PATH"):
        return False
    return db_path is None or Path(db_path) == get_db_path()


def get_connection(db_path: Optional[Path] = None) -> Union[sqlite3.Connection, LibsqlConnection]:
    if _should_use_turso(db_path):
        import libsql

        raw_conn = libsql.connect(get_libsql_url(), auth_token=get_libsql_auth_token())
        conn = LibsqlConnection(raw_conn)
        conn.execute("PRAGMA foreign_keys = ON")
        return conn
    path = Path(db_path) if db_path else get_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA synchronous = NORMAL")
    conn.execute("PRAGMA cache_size = -65536")
    conn.execute("PRAGMA temp_store = MEMORY")
    conn.execute("PRAGMA mmap_size = 268435456")
    return conn


def _ensure_column(conn: sqlite3.Connection, table: str, column: str, col_def: str) -> None:
    cols = {r[1] for r in conn.execute(f"PRAGMA table_info([{table}])").fetchall()}
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_def}")


def ensure_fts_index(conn: sqlite3.Connection) -> None:
    """Create and maintain external-content FTS5 index for sub-10ms medicine search."""
    exists = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='medicines_fts'"
    ).fetchone()
    if not exists:
        conn.execute(
            """
            CREATE VIRTUAL TABLE medicines_fts USING fts5(
                brand_name,
                normalized_brand,
                generic_name,
                active_ingredients,
                manufacturer_name,
                content='medicines',
                content_rowid='id',
                tokenize='unicode61'
            )
            """
        )
        conn.execute("INSERT INTO medicines_fts(medicines_fts) VALUES('rebuild')")
        conn.execute("ANALYZE")
    conn.executescript(
        """
        CREATE TRIGGER IF NOT EXISTS trg_medicines_ai AFTER INSERT ON medicines BEGIN
            INSERT INTO medicines_fts(rowid, brand_name, normalized_brand, generic_name, active_ingredients, manufacturer_name)
            VALUES (new.id, new.brand_name, new.normalized_brand, new.generic_name, new.active_ingredients, new.manufacturer_name);
        END;
        CREATE TRIGGER IF NOT EXISTS trg_medicines_ad AFTER DELETE ON medicines BEGIN
            INSERT INTO medicines_fts(medicines_fts, rowid, brand_name, normalized_brand, generic_name, active_ingredients, manufacturer_name)
            VALUES ('delete', old.id, old.brand_name, old.normalized_brand, old.generic_name, old.active_ingredients, old.manufacturer_name);
        END;
        CREATE TRIGGER IF NOT EXISTS trg_medicines_au AFTER UPDATE ON medicines BEGIN
            INSERT INTO medicines_fts(medicines_fts, rowid, brand_name, normalized_brand, generic_name, active_ingredients, manufacturer_name)
            VALUES ('delete', old.id, old.brand_name, old.normalized_brand, old.generic_name, old.active_ingredients, old.manufacturer_name);
            INSERT INTO medicines_fts(rowid, brand_name, normalized_brand, generic_name, active_ingredients, manufacturer_name)
            VALUES (new.id, new.brand_name, new.normalized_brand, new.generic_name, new.active_ingredients, new.manufacturer_name);
        END;
        """
    )


def init_database(db_path: Optional[Path] = None) -> Path:
    path = Path(db_path) if db_path else get_db_path()
    use_turso = _should_use_turso(db_path)
    now = datetime.now(timezone.utc).isoformat()
    with get_connection(path) as conn:
        if use_turso:
            has_medicines = conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='medicines'"
            ).fetchone()
            if has_medicines:
                return path
        for sql_file in sorted(MIGRATIONS_DIR.glob("*.sql")):
            conn.executescript(sql_file.read_text(encoding="utf-8"))
        _ensure_column(conn, "package_screenings", "user_id", "INTEGER REFERENCES users(id) ON DELETE SET NULL")
        _ensure_column(conn, "prescription_verifications", "user_id", "INTEGER REFERENCES users(id) ON DELETE SET NULL")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_screenings_user ON package_screenings(user_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_rx_user ON prescription_verifications(user_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_medicines_verified_id ON medicines(verified DESC, id ASC)")
        if not use_turso:
            conn.execute("PRAGMA journal_mode = WAL")
        ensure_fts_index(conn)
        defaults = {
            "require_exact_ingredient_match": "true",
            "log_all_admin_edits": "true",
            "max_upload_mb": "10",
            "default_retention_days": "90",
        }
        for k, v in defaults.items():
            conn.execute(
                "INSERT OR IGNORE INTO admin_settings (key, value, updated_by, updated_at) VALUES (?, ?, 'system', ?)",
                (k, v, now),
            )
        conn.commit()
    return path
