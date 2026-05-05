"""
generate_icons.py — PDF Page Selector
Generates 4 extension icons using only Python's built-in libraries.
Run: python generate_icons.py

No pip packages required — uses struct + zlib to write valid PNG files directly.
"""

import struct
import zlib
import os

SIZES = [16, 32, 48, 128]
OUT_DIR = os.path.join(os.path.dirname(__file__), "icons")
os.makedirs(OUT_DIR, exist_ok=True)

# ── Colour palette ───────────────────────────────────────────
PRIMARY   = (74, 144, 226)   # #4a90e2
WHITE     = (255, 255, 255)
SUCCESS   = (40, 167, 69)    # #28a745
DARK_BLUE = (30, 80, 140)

def rgba(r, g, b, a=255):
    return (r, g, b, a)

def blend(fg, bg, alpha_frac):
    """Alpha-composite fg over bg."""
    a = alpha_frac
    return tuple(int(fg[i] * a + bg[i] * (1 - a)) for i in range(3)) + (255,)

# ── PNG writer (pure Python, no PIL) ────────────────────────
def png_chunk(tag, data):
    c = zlib.crc32(tag + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", c)

def write_png(path, pixels, size):
    """pixels: list of (r,g,b,a) tuples, row-major."""
    raw = b""
    for y in range(size):
        raw += b"\x00"  # filter type None
        for x in range(size):
            r, g, b, a = pixels[y * size + x]
            raw += bytes([r, g, b, a])
    compressed = zlib.compress(raw, 9)

    sig    = b"\x89PNG\r\n\x1a\n"
    ihdr   = png_chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    idat   = png_chunk(b"IDAT", compressed)
    iend   = png_chunk(b"IEND", b"")

    with open(path, "wb") as f:
        f.write(sig + ihdr + idat + iend)

# ── Drawing helpers ──────────────────────────────────────────
def in_rounded_rect(x, y, rx, ry, rw, rh, radius):
    """Returns True if (x,y) is inside the rounded rect."""
    if rw <= 0 or rh <= 0: return False
    # Clamp corner radius
    r = min(radius, rw / 2, rh / 2)
    # Check bounding box first
    if x < rx or x >= rx + rw or y < ry or y >= ry + rh:
        return False
    # Check corners
    corners = [
        (rx + r,      ry + r),
        (rx + rw - r, ry + r),
        (rx + r,      ry + rh - r),
        (rx + rw - r, ry + rh - r),
    ]
    for (cx, cy) in corners:
        if x < cx - r or x > cx + r: continue
        if y < cy - r or y > cy + r: continue
        # Within the corner bounding box — check circle
        if (x - cx) ** 2 + (y - cy) ** 2 > r ** 2:
            return False
    return True

def in_circle(x, y, cx, cy, r):
    return (x - cx) ** 2 + (y - cy) ** 2 <= r ** 2

def in_rect(x, y, rx, ry, rw, rh):
    return rx <= x < rx + rw and ry <= y < ry + rh

# ── Icon renderer ────────────────────────────────────────────
def render_icon(size):
    pixels = [rgba(0, 0, 0, 0)] * (size * size)  # transparent background

    bg_r = max(1, size * 0.12)

    page_w  = size * 0.50
    page_h  = size * 0.62
    page_x  = (size - page_w) / 2
    page_y  = (size - page_h) / 2 - size * 0.04
    page_r  = max(1, size * 0.05)

    line_count = 4 if size >= 48 else (3 if size >= 32 else 0)
    line_x  = page_x + page_w * 0.18
    line_w  = page_w * 0.60
    line_h  = max(1, size * 0.045)
    line_gap = page_h * 0.175
    line_y0 = page_y + page_h * 0.24

    # Arrow badge (48+)
    badge_cx = page_x + page_w * 0.76
    badge_cy = page_y + page_h * 0.75
    badge_r  = size * 0.14

    for py in range(size):
        for px in range(size):
            # 1. Rounded background square
            if in_rounded_rect(px, py, 0, 0, size, size, bg_r):
                r, g, b = PRIMARY
                pixels[py * size + px] = rgba(r, g, b)

            # 2. White page body
            if in_rounded_rect(px, py, page_x, page_y, page_w, page_h, page_r):
                pixels[py * size + px] = rgba(*WHITE)

            # 3. Blue lines on page
            for i in range(line_count):
                lw = line_w * (0.65 if i == line_count - 1 else 1.0)
                ly = line_y0 + i * line_gap
                if in_rect(px, py, line_x, ly, lw, line_h):
                    pixels[py * size + px] = rgba(*PRIMARY)

            # 4. Green download badge (size >= 48)
            if size >= 48:
                if in_circle(px, py, badge_cx, badge_cy, badge_r):
                    pixels[py * size + px] = rgba(*SUCCESS)
                # Arrow shaft
                shaft_w = badge_r * 0.30
                shaft_h = badge_r * 0.55
                sx = badge_cx - shaft_w / 2
                sy = badge_cy - badge_r * 0.35
                if in_rect(px, py, sx, sy, shaft_w, shaft_h):
                    pixels[py * size + px] = rgba(*WHITE)
                # Arrow head (triangle)
                head_base = badge_r * 0.68
                head_h    = badge_r * 0.52
                head_top  = badge_cy - badge_r * 0.35 + shaft_h
                head_bot  = head_top + head_h
                if head_top <= py <= head_bot:
                    t = (py - head_top) / head_h
                    hw = head_base * t / 2
                    if badge_cx - hw <= px <= badge_cx + hw:
                        pixels[py * size + px] = rgba(*WHITE)

    return pixels

# ── Generate all sizes ───────────────────────────────────────
for size in SIZES:
    pixels = render_icon(size)
    out    = os.path.join(OUT_DIR, f"icon{size}.png")
    write_png(out, pixels, size)
    print(f"✓  icons/icon{size}.png")

print("\nAll icons generated.")
