#!/usr/bin/env python3
"""
Process Lot 1B (Thảo Nguyên — 5 Macro Dioramas) & Lot 2A (Gia Viên — 1 Ground 2200×1600 + 63 Chunks + 3 Props).
- Uses ONLY the 9 exact user-uploaded source images.
- Clean chroma-key (#FF00FF or #00FF00) + edge despill + strips bottom-right Gemini sparkle cleanly.
- On green-screen foliage (Ảnh 2 Peach Flower Hill & Ảnh 9 Wisteria Arbor): flood-fills from 4 borders AND catches
  pure #00FF00 interior lattice gaps while preserving every natural sage/olive/leaf-green pixel!
"""
import os
import math
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

ROOT = r"G:\Dau_LA\dau-tu-dai-luc-full\dau-tu-dai-luc"
TN_DIR = os.path.join(ROOT, "assets", "sprites", "ecosystems", "thao_nguyen")
GV_DIR = os.path.join(ROOT, "assets", "sprites", "ecosystems", "gia_vien")
GV_CHUNKS = os.path.join(GV_DIR, "chunks")
os.makedirs(TN_DIR, exist_ok=True)
os.makedirs(GV_CHUNKS, exist_ok=True)

SOURCES = {
    "terrace_village": r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475822462_99a995c9.jpg",
    "flower_hill":     r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475827610_d36ee5b7.jpg",
    "bangioc":         r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475832819_f9e332d9.jpg",
    "dark_forest":     r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475838012_49f70e6c.jpg",
    "fishing_cove":    r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475843574_2818e99a.jpg",
    "gv_ground":       r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475854232_62d25c13.jpg",
    "gv_fence":        r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475859054_bf457e1d.jpg",
    "gv_rockery":      r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475864784_6a1bb92f.jpg",
    "gv_arbor":        r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475869874_6f5916f7.jpg",
}


def process_homestead_ground():
    im = Image.open(SOURCES["gv_ground"]).convert("RGB")
    im = im.resize((2200, 1600), Image.Resampling.LANCZOS)
    arr = np.array(im, dtype=np.float32)

    # Heal the subtle 4-point Gemini sparkle watermark at bottom-right grass next to pond (~x:1925..2050, y:1320..1445)
    # Copy clean sunlit grass from directly above the pond's east grass bank (~x:1925..2050, y:760..885) and match local color!
    wy0, wy1 = 1320, 1445
    wx0, wx1 = 1925, 2050
    src_patch = arr[760:885, 1925:2050].copy()
    dst_patch = arr[wy0:wy1, wx0:wx1]
    hh, ww = wy1 - wy0, wx1 - wx0
    yy, xx = np.mgrid[0:hh, 0:ww]
    cy, cx = hh * 0.5, ww * 0.5
    dist = np.sqrt(((yy - cy) / (hh * 0.44)) ** 2 + ((xx - cx) / (ww * 0.44)) ** 2)
    mask = np.clip(1.0 - np.clip((dist - 0.52) / 0.48, 0.0, 1.0), 0.0, 1.0)[:, :, None]
    border = (dist > 0.72) & (dist < 0.98)
    for ch in range(3):
        delta = np.mean(dst_patch[:, :, ch][border]) - np.mean(src_patch[:, :, ch][border])
        src_patch[:, :, ch] = np.clip(src_patch[:, :, ch] + delta, 0, 255)
    arr[wy0:wy1, wx0:wx1] = dst_patch * (1.0 - mask) + src_patch * mask

    out_im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    full_path = os.path.join(GV_DIR, "map_homestead_ground_2200x1600.png")
    out_im.save(full_path, optimize=True)

    cols = math.ceil(2200 / 256)  # 9
    rows = math.ceil(1600 / 256)  # 7
    cnt = 0
    for cy_i in range(rows):
        for cx_i in range(cols):
            x0, y0 = cx_i * 256, cy_i * 256
            x1, y1 = min(2200, x0 + 256), min(1600, y0 + 256)
            tile = out_im.crop((x0, y0, x1, y1))
            tile.save(os.path.join(GV_CHUNKS, f"chunk_{cx_i}_{cy_i}.png"), optimize=True)
            cnt += 1
    print(f"OK gv_ground: {full_path} (2200x1600) + {cnt} chunks ({cols}x{rows})")


def keep_main_components(alpha, keep_small_butterflies=False):
    h, w = alpha.shape
    mask = alpha > 24
    visited = np.zeros((h, w), dtype=np.bool_)
    comps = []
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not visited[y, x]:
                q = deque([(y, x)])
                visited[y, x] = True
                pts = []
                while q:
                    cy, cx = q.popleft()
                    pts.append((cy, cx))
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not visited[ny, nx]:
                            visited[ny, nx] = True
                            q.append((ny, nx))
                comps.append(pts)
    if not comps:
        return alpha
    largest = max(len(c) for c in comps)
    keep = np.zeros((h, w), dtype=np.bool_)
    for c in comps:
        ys = [p[0] for p in c]
        xs = [p[1] for p in c]
        in_br_corner = (min(xs) > w * 0.78 and min(ys) > h * 0.78 and len(c) < largest * 0.08)
        if in_br_corner:
            continue
        min_sz = 28 if keep_small_butterflies else max(50, int(largest * 0.008))
        if len(c) >= min_sz:
            for py, px in c:
                keep[py, px] = True
    keep_im = Image.fromarray((keep.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(5))
    return np.where(np.array(keep_im) > 0, alpha, 0)


def remove_chroma_magenta(im_rgb):
    arr = np.array(im_rgb, dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    mg_excess = np.minimum(r, b) - g
    is_bg = (mg_excess > 52.0) & (r > 115.0) & (b > 115.0) & (g < 165.0)
    soft_bg = (mg_excess > 24.0) & (r > 88.0) & (b > 88.0) & (g < 175.0)

    # Dilate is_bg by 3px so soft_bg catches tight slits (bamboo poles, fishing nets, foliage tips)
    bg_dil = np.array(Image.fromarray((is_bg.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(7))) > 0

    alpha = np.full((h, w), 255.0, dtype=np.float32)
    alpha[is_bg] = 0.0
    fade = np.clip((52.0 - mg_excess) / 28.0, 0.0, 1.0)
    alpha = np.where((~is_bg) & soft_bg & bg_dil, fade * 255.0, alpha)

    # Global magenta despill (none of our magenta-bg nature/wood/stone assets have neon magenta hues!)
    out_r, out_g, out_b = r.copy(), g.copy(), b.copy()
    fringe = (mg_excess > 6.0)
    spill = np.maximum(0.0, np.minimum(out_r, out_b) - out_g)
    out_r[fringe] = np.clip(out_r[fringe] - spill[fringe] * 0.94, 0, 255)
    out_b[fringe] = np.clip(out_b[fringe] - spill[fringe] * 0.98, 0, 255)

    alpha_u8 = keep_main_components(np.clip(alpha, 0, 255).astype(np.uint8))
    return Image.fromarray(np.stack([
        np.clip(out_r, 0, 255).astype(np.uint8),
        np.clip(out_g, 0, 255).astype(np.uint8),
        np.clip(out_b, 0, 255).astype(np.uint8),
        alpha_u8,
    ], axis=-1), mode="RGBA")


def remove_chroma_green(im_rgb, keep_butterflies=False):
    """Remove pure #00FF00 chroma green via 4-border flood-fill + pure-green interior hole punch, preserving natural foliage!"""
    arr = np.array(im_rgb, dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    rb_max = np.maximum(r, b)
    gr_excess = g - rb_max

    # Pure neon chroma green (#00FF00): G >= 195, R < 95, B < 95 (gr_excess >= 105).
    # Natural painted grass/leaves have muted olive/sage tones (R ~ 90..180, G ~ 115..200, gr_excess <= 60).
    is_neon_green = (gr_excess > 92.0) & (g > 175.0) & (r < 115.0) & (b < 115.0)

    # 1) Border flood-fill catches all exterior green cleanly
    ext_seed = (gr_excess > 72.0) & (g > 155.0) & (r < 130.0) & (b < 130.0)
    visited = np.zeros((h, w), dtype=np.bool_)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if ext_seed[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if ext_seed[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and ext_seed[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    # 2) Combine exterior flood-fill with neon-green interior lattice gaps (e.g. wisteria pergola trellis holes)
    is_bg = visited | is_neon_green
    bg_dil = np.array(Image.fromarray((is_bg.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(7))) > 0

    soft_bg = bg_dil & (gr_excess > 40.0) & (g > 130.0) & (r < 155.0) & (b < 155.0)
    alpha = np.full((h, w), 255.0, dtype=np.float32)
    alpha[is_bg] = 0.0
    fade = np.clip((88.0 - gr_excess) / 48.0, 0.0, 1.0)
    alpha = np.where((~is_bg) & soft_bg, fade * 255.0, alpha)

    # Gentle despill strictly on 2-3px chroma boundary so leaves/grass stay vibrant natural green!
    out_r, out_g, out_b = r.copy(), g.copy(), b.copy()
    fringe = bg_dil & (gr_excess > 24.0) & (alpha < 250.0)
    out_g[fringe] = np.clip(rb_max[fringe] + gr_excess[fringe] * 0.25, 0, 255)

    alpha_u8 = keep_main_components(np.clip(alpha, 0, 255).astype(np.uint8), keep_small_butterflies=keep_butterflies)
    return Image.fromarray(np.stack([
        np.clip(out_r, 0, 255).astype(np.uint8),
        np.clip(out_g, 0, 255).astype(np.uint8),
        np.clip(out_b, 0, 255).astype(np.uint8),
        alpha_u8,
    ], axis=-1), mode="RGBA")


def trim_and_fit(rgba_im, target_w, target_h, pad=6):
    bbox = rgba_im.getbbox()
    if not bbox:
        raise ValueError("Empty alpha after chroma removal!")
    cropped = rgba_im.crop(bbox)
    cw, ch = cropped.size
    scale = min((target_w - pad * 2) / cw, (target_h - pad * 2) / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    canvas.paste(resized, ((target_w - nw) // 2, target_h - nh - pad), resized)
    corners = [
        canvas.getpixel((0, 0))[3],
        canvas.getpixel((target_w - 1, 0))[3],
        canvas.getpixel((0, target_h - 1))[3],
        canvas.getpixel((target_w - 1, target_h - 1))[3],
    ]
    assert all(a == 0 for a in corners), f"Corner alpha not 0: {corners}"
    return canvas


def main():
    process_homestead_ground()

    jobs = [
        ("terrace_village", os.path.join(TN_DIR, "macro_r0_terrace_village.png"), 1024, 768, "magenta", False),
        ("flower_hill",     os.path.join(TN_DIR, "macro_r0_flower_meadow_hill.png"), 768, 512, "green", True),
        ("bangioc",         os.path.join(TN_DIR, "macro_r0_bangioc_waterfall.png"), 1024, 768, "magenta", False),
        ("dark_forest",     os.path.join(TN_DIR, "macro_r0_dark_forest_grove.png"), 768, 768, "magenta", False),
        ("fishing_cove",    os.path.join(TN_DIR, "macro_r0_fishing_cove.png"), 768, 512, "magenta", False),
        ("gv_fence",        os.path.join(GV_DIR, "hs_bamboo_courtyard_fence.png"), 512, 256, "magenta", False),
        ("gv_rockery",      os.path.join(GV_DIR, "hs_koi_pond_rockery.png"), 512, 320, "magenta", False),
        ("gv_arbor",        os.path.join(GV_DIR, "hs_tea_wisteria_arbor.png"), 384, 384, "green", False),
    ]

    for key, out_path, tw, th, chroma, butterflies in jobs:
        im = Image.open(SOURCES[key]).convert("RGB")
        rgba = remove_chroma_magenta(im) if chroma == "magenta" else remove_chroma_green(im, keep_butterflies=butterflies)
        fitted = trim_and_fit(rgba, tw, th, pad=6)
        fitted.save(out_path, optimize=True)
        print(f"OK {os.path.basename(out_path)}: {fitted.size} RGBA 4/4 corners=0")


if __name__ == "__main__":
    main()
