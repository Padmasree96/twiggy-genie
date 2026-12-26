import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, event, inspect
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env", override=False)

DB_PATH = BASE_DIR / "twiggy_genie.db"


def normalize_database_url(raw_url: str) -> str:
    """Normalize PostgreSQL URLs (including Neon formats) to SQLAlchemy psycopg v3 dialect.

    Preserves SQLite URLs and query parameters (such as sslmode=require) unchanged.
    """
    url = (raw_url or "").strip()
    if not url:
        return f"sqlite:///{DB_PATH}"
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


DATABASE_URL = normalize_database_url(os.getenv("DATABASE_URL", ""))
IS_SQLITE = DATABASE_URL.startswith("sqlite")
IS_POSTGRES = DATABASE_URL.startswith("postgresql")

engine_kwargs: dict = {"future": True}
if IS_SQLITE:
    engine_kwargs["connect_args"] = {"check_same_thread": False}
elif IS_POSTGRES:
    # Neon serverless PostgreSQL benefits from pre-ping after idle scale-to-zero.
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_recycle"] = 300

engine = create_engine(DATABASE_URL, **engine_kwargs)


@event.listens_for(Engine, "connect")
def enable_sqlite_foreign_keys(dbapi_connection, _connection_record):
    # Only run SQLite PRAGMA on SQLite connections — never on PostgreSQL.
    if dbapi_connection.__class__.__module__.startswith("sqlite3"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def _ensure_column(table_name: str, column_name: str, ddl_type: str) -> None:
    """Safely add a missing column to an existing table without dropping/losing data.

    Works on both SQLite and PostgreSQL using SQLAlchemy's dialect-agnostic inspector.
    """
    with engine.begin() as conn:
        existing_columns = {col["name"] for col in inspect(conn).get_columns(table_name)}
        if column_name not in existing_columns:
            conn.exec_driver_sql(
                f"ALTER TABLE {table_name} ADD COLUMN {column_name} {ddl_type}"
            )


def init_db() -> None:
    """Create missing tables and apply safe additive columns without deleting data."""
    from backend import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    bool_default = "0" if engine.dialect.name == "sqlite" else "FALSE"
    _ensure_column("users", "delivery_address", "TEXT")
    _ensure_column(
        "order_confirmations",
        "requires_high_value_confirmation",
        f"BOOLEAN NOT NULL DEFAULT {bool_default}",
    )
    _ensure_column("order_confirmations", "high_value_confirmation_hash", "VARCHAR(64)")


def get_db():
    """FastAPI dependency that yields a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
