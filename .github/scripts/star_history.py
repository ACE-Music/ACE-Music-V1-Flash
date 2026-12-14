"""Draw the README's star-history chart from the GitHub stargazers API.

The hosted chart (api.star-history.com) is cached for a day by that service and
for another day by GitHub's image proxy, so the README showed a count up to two
days old. This script draws the same chart from the repository's own data; the
star-history workflow runs it and pushes the SVGs to the `star-history` branch,
which the README loads straight from github.com, without the proxy.

Usage: python star_history.py OWNER/REPO OUT_DIR   (reads GITHUB_TOKEN if set)
Writes OUT_DIR/star-history-light.svg and OUT_DIR/star-history-dark.svg.
Standard library only.
"""

from __future__ import annotations

import json
import math
import os
import sys
import urllib.request
from datetime import datetime, timedelta, timezone

FONT = "-apple-system, 'Segoe UI', 'PingFang SC', Helvetica, Arial, sans-serif"
THEMES = {
    "light": dict(bg="#ffffff", ink="#1f2328", dim="#59636e", grid="#d1d9e0",
                  stroke="#2950ff", fill="#2950ff"),
    "dark": dict(bg="#0d1117", ink="#f0f6fc", dim="#9198a1", grid="#3d444d",
                 stroke="#94a8ff", fill="#94a8ff"),
}
W, H = 800, 420
L, R, T, B = 64, 28, 52, 48  # plot margins


def fetch_star_times(repo: str) -> list[datetime]:
    """Every star's time, oldest first. The API lists at most 40,000 stars."""
    token = os.environ.get("GITHUB_TOKEN")
    times: list[datetime] = []
    page = 1
    while page <= 400:
        req = urllib.request.Request(
            f"https://api.github.com/repos/{repo}/stargazers?per_page=100&page={page}",
            headers={"Accept": "application/vnd.github.star+json",
                     "User-Agent": "star-history-chart",
                     **({"Authorization": f"Bearer {token}"} if token else {})},
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            batch = json.load(resp)
        if not batch:
            break
        times += [datetime.fromisoformat(s["starred_at"].replace("Z", "+00:00")) for s in batch]
        if len(batch) < 100:
            break
        page += 1
    return sorted(times)


def nice_step(span: float, ticks: int) -> float:
    raw = span / max(ticks, 1)
    mag = 10 ** math.floor(math.log10(raw)) if raw > 0 else 1
    for m in (1, 2, 2.5, 5, 10):
        if raw <= m * mag:
            return m * mag
    return 10 * mag


def fmt_count(n: float) -> str:
    if n >= 1000:
        s = f"{n / 1000:.1f}".rstrip("0").rstrip(".")
        return f"{s}k"
    return f"{int(n)}"


def time_ticks(t0: datetime, t1: datetime) -> list[tuple[datetime, str]]:
    span = (t1 - t0).total_seconds()
    day = 86400
    if span <= 4 * day:
        step, fmt = timedelta(hours=12), "%b %d %H:%M"
        start = t0.replace(minute=0, second=0, microsecond=0, hour=0 if t0.hour < 12 else 12)
    elif span <= 60 * day:
        n = max(1, round(span / day / 7))
        step, fmt = timedelta(days=n), "%b %d"
        start = t0.replace(hour=0, minute=0, second=0, microsecond=0)
    else:
        out, y, m = [], t0.year, t0.month
        months = max(1, round(span / day / 30 / 6))
        while True:
            d = datetime(y, m, 1, tzinfo=timezone.utc)
            if d > t1:
                return out
            if d >= t0:
                out.append((d, d.strftime("%b %Y")))
            m += months
            y, m = y + (m - 1) // 12, (m - 1) % 12 + 1
    out, d = [], start
    while d <= t1:
        if d >= t0:
            out.append((d, d.strftime(fmt)))
        d += step
    return out


def draw(repo: str, times: list[datetime], now: datetime, theme: str) -> str:
    c = THEMES[theme]
    t0, t1 = times[0], now
    total = len(times)
    span = max((t1 - t0).total_seconds(), 1)
    ystep = nice_step(total, 5)
    ymax = ystep * math.ceil(total / ystep) if total else 1
    pw, ph = W - L - R, H - T - B

    def px(t: datetime) -> float:
        return L + (t - t0).total_seconds() / span * pw

    def py(n: float) -> float:
        return T + ph - n / ymax * ph

    # One point per star is fine up to the API's 40,000 cap.
    pts = [(px(t0), py(0))] + [(px(t), py(i + 1)) for i, t in enumerate(times)] + [(px(t1), py(total))]
    path = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
    area = f"{L:.1f},{py(0):.1f} {path} {px(t1):.1f},{py(0):.1f}"

    out = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
        f'role="img" aria-label="GitHub stars of {repo} over time: {total}" font-family="{FONT}">',
        f'<rect width="{W}" height="{H}" rx="6" fill="{c["bg"]}"/>',
        f'<text x="{L}" y="30" font-size="16" font-weight="600" fill="{c["ink"]}">{repo}</text>',
        f'<text x="{W - R}" y="30" font-size="14" fill="{c["dim"]}" text-anchor="end">'
        f'{total:,} stars · {now:%Y-%m-%d %H:%M} UTC</text>',
    ]
    n = 0.0
    while n <= ymax + 1e-9:
        y = py(n)
        out.append(f'<line x1="{L}" x2="{W - R}" y1="{y:.1f}" y2="{y:.1f}" stroke="{c["grid"]}" stroke-width="1"/>')
        out.append(f'<text x="{L - 8}" y="{y + 4:.1f}" font-size="12" fill="{c["dim"]}" text-anchor="end">{fmt_count(n)}</text>')
        n += ystep
    ticks = time_ticks(t0, t1)
    for t, label in ticks[:: max(1, math.ceil(len(ticks) / 7))]:
        x = px(t)
        out.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="{T + ph}" y2="{T + ph + 5}" stroke="{c["grid"]}"/>')
        out.append(f'<text x="{x:.1f}" y="{T + ph + 20}" font-size="12" fill="{c["dim"]}" text-anchor="middle">{label}</text>')
    out += [
        f'<polygon points="{area}" fill="{c["fill"]}" fill-opacity="0.12"/>',
        f'<polyline points="{path}" fill="none" stroke="{c["stroke"]}" stroke-width="2.5" stroke-linejoin="round"/>',
        f'<circle cx="{px(t1):.1f}" cy="{py(total):.1f}" r="4" fill="{c["stroke"]}"/>',
        "</svg>",
    ]
    return "\n".join(out) + "\n"


def main() -> None:
    repo, out_dir = sys.argv[1], sys.argv[2]
    times = fetch_star_times(repo)
    if not times:
        sys.exit("no stars returned; keeping the old chart")
    now = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    os.makedirs(out_dir, exist_ok=True)
    for theme in THEMES:
        with open(os.path.join(out_dir, f"star-history-{theme}.svg"), "w", encoding="utf-8") as f:
            f.write(draw(repo, times, now, theme))
    print(f"{repo}: {len(times)} stars")


if __name__ == "__main__":
    main()
