import os


def env(name, default=""):
    return (os.environ.get(name) or default).strip()


def flag(name):
    return env(name).lower() in ("1", "true", "yes")


LIVE = flag("ENABLE_LIVE_PAYMENTS")
TOKEN_SECRET = env("TOKEN_SECRET")
NEON_AUTH_URL = env("NEON_AUTH_URL")
FRONTEND_URL = env("FRONTEND_URL", "http://127.0.0.1:8000").rstrip("/")
SITE_ORIGINS = [
    "https://buxin200.github.io",
    "http://localhost:8016",
    "http://127.0.0.1:8016",
]
ORIGINS = list(dict.fromkeys(
    SITE_ORIGINS + [o.strip().rstrip("/") for o in env("FRONTEND_ORIGINS", "").split(",") if o.strip()]
))

PLANS = {
    "individual": {"usd": "5.00", "seats": 1, "label": "Individual"},
    "school20": {"usd": "100.00", "seats": int(env("SCHOOL_SEATS_20", "20") or 20), "label": "School 20"},
    "school100": {"usd": "250.00", "seats": int(env("SCHOOL_SEATS_100", "100") or 100), "label": "School 100"},
    "school_ultimate": {"usd": "500.00", "seats": None, "label": "School Ultimate"},
}
GMD = {
    "individual": env("GMD_INDIVIDUAL"),
    "school20": env("GMD_SCHOOL_20"),
    "school100": env("GMD_SCHOOL_100"),
    "school_ultimate": env("GMD_SCHOOL_ULTIMATE"),
}

FREE_PROJECTS = {"traffic-light", "blinking-led", "night-light"}
PAID_PREFIXES = (
    "projects/lessons/",
    "projects/line-follower/",
    "projects/robot-arm/",
    "js/drone/",
    "worlds/drone/",
    "parts/drone/",
)
FREE_LESSON_FILES = {
    "projects/lessons/blinking-led.js",
    "projects/lessons/night-light.js",
    "projects/lessons/scenes/blinking-led.js",
    "projects/lessons/scenes/night-light.js",
}


def paid_path(path):
    path = path.replace("\\", "/").lstrip("/")
    if ".." in path or path.startswith("/") or path in FREE_LESSON_FILES:
        return False
    return path.startswith(PAID_PREFIXES) and path.endswith((".js", ".css"))
