from collections.abc import Iterator
from contextlib import contextmanager, suppress

import psycopg
from psycopg.rows import dict_row

from app.config import settings


@contextmanager
def get_db_conn() -> Iterator[psycopg.Connection]:
    kwargs: dict = {"row_factory": dict_row, "prepare_threshold": None, "connect_timeout": 3}
    if "sslmode=" not in settings.DATABASE_URL and (
        "localhost" in settings.DATABASE_URL or "127.0.0.1" in settings.DATABASE_URL
    ):
        kwargs["sslmode"] = "disable"
    conn = psycopg.connect(settings.DATABASE_URL, **kwargs)
    try:
        yield conn
    except Exception:
        with suppress(Exception):
            conn.rollback()
        raise
    finally:
        conn.close()
