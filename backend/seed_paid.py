"""Copy paid project files into Neon. Uses DATABASE_URL. Never put that URL in the website."""
import os
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parent / "content"


def main():
    url = (os.environ.get("DATABASE_URL") or "").strip()
    if not url:
        raise SystemExit("Set DATABASE_URL in this terminal only. Do not add it to the website.")
    files = [p for p in ROOT.rglob("*") if p.suffix in {".js", ".css"}]
    with psycopg.connect(url) as conn:
        with conn.cursor() as cur:
            for path in files:
                rel = path.relative_to(ROOT).as_posix()
                cur.execute(
                    """INSERT INTO paid_files (path, source, updated_at) VALUES (%s, %s, NOW())
                       ON CONFLICT (path) DO UPDATE SET source = EXCLUDED.source, updated_at = NOW()""",
                    (rel, path.read_text(encoding="utf-8")),
                )
        conn.commit()
    print("stored", len(files), "paid files")


if __name__ == "__main__":
    main()
