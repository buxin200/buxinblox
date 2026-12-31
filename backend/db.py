import os
import sqlite3
from pathlib import Path

HERE = Path(__file__).resolve().parent


def database_url():
    return (os.environ.get("DATABASE_URL") or "").strip()


class Db:
    def __init__(self):
        self.url = database_url()
        self.pg = bool(self.url)
        if self.pg:
            import psycopg
            from psycopg.rows import dict_row
            self.conn = psycopg.connect(self.url, row_factory=dict_row)
            self.conn.autocommit = True
        else:
            path = Path(os.environ.get("BUXIN_SQLITE") or (HERE / "data.sqlite"))
            self.conn = sqlite3.connect(path, check_same_thread=False)
            self.conn.row_factory = sqlite3.Row
            self.conn.execute("PRAGMA foreign_keys = ON")

    def q(self, sql, args=()):
        sql = sql.replace("%s", "?") if not self.pg else sql
        cur = self.conn.execute(sql, args)
        if not self.pg:
            self.conn.commit()
        return cur

    def one(self, sql, args=()):
        row = self.q(sql, args).fetchone()
        return dict(row) if row else None

    def all(self, sql, args=()):
        return [dict(r) for r in self.q(sql, args).fetchall()]

    def migrate(self):
        sql = (HERE / "migrations" / "001_init.sql").read_text(encoding="utf-8")
        if self.pg:
            self.conn.execute(sql)
        else:
            adapted = sql.replace("TIMESTAMPTZ", "TEXT").replace("BOOLEAN", "INTEGER").replace("NOW()", "CURRENT_TIMESTAMP").replace("FALSE", "0").replace("TRUE", "1")
            self.conn.executescript(adapted)
        self.q("INSERT INTO schema_migrations (id) VALUES (%s) ON CONFLICT (id) DO NOTHING" if self.pg
               else "INSERT OR IGNORE INTO schema_migrations (id) VALUES (%s)", ("001_init",))
        extra = (HERE / "migrations" / "005_payment_mode.sql").read_text(encoding="utf-8")
        if self.pg:
            self.conn.execute(extra)
        else:
            adapted = extra.replace("TIMESTAMPTZ", "TEXT").replace("BOOLEAN", "INTEGER").replace("NOW()", "CURRENT_TIMESTAMP").replace("FALSE", "0").replace("TRUE", "1")
            adapted = adapted.replace("ADD COLUMN IF NOT EXISTS", "ADD COLUMN")
            for statement in adapted.split(";"):
                statement = statement.strip()
                if not statement or statement.startswith("REVOKE"):
                    continue
                try:
                    self.conn.execute(statement)
                except sqlite3.OperationalError:
                    pass
            self.conn.commit()


db = None


def get_db():
    global db
    if db is None:
        db = Db()
        db.migrate()
    return db
