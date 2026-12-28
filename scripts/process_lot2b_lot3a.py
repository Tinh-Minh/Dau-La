#!/usr/bin/env python3
"""
Process Lot 2B (Sơn Môn Bản Môn) & Lot 3A (Bí Cảnh Băng Cung + Hỏa Quật).
- Strictly uses ONLY the 10 user-uploaded source images.
- Slices Sơn Môn 2800x2000 into 88 (11x8) clean 256x256 PNG chunks.
- Heals bottom-right Gemini sparkle watermarks seamlessly on full-bleed ground & seamless floor tiles.
- Uses soft translucent white-cloud alpha feathering + magenta despill for `sect_cloud_cliff_rim.png`.
- Splits both 2x2 dungeon prop sheets into 4 individual clean RGBA PNGs (`prop_pillar`, `prop_archway`, `prop_trap`, `prop_rubble_altar`).
"""
import os
import math
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

ROOT = r"G:\Dau_LA\dau-tu-dai-luc-full\dau-tu-dai-luc"
SM_DIR = os.path.join(ROOT, "assets", "sprites", "ecosystems", "son_mon")
SM_CHUNKS = os.path.join(SM_DIR, "chunks")
ICE_DIR = os.path.join(ROOT, "assets", "sprites", "ecosystems", "bi_canh", "ice_palace")
FIRE_DIR = os.path.join(ROOT, "assets", "sprites", "ecosystems", "bi_canh", "fire_cavern")
for d in (SM_CHUNKS, ICE_DIR, FIRE_DIR):
    os.makedirs(d, exist_ok=True)

SOURCES = {
    "sm_ground":   r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798478672511_dedc402b.jpg",
    "sm_cliff":    r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798478678543_9d64c0f8.jpg",
    "sm_rack":     r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798478683505_bacc9c26.jpg",
    "sm_bridge":   r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798478689243_f8637050.jpg",
    "ice_floor":   r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798478695260_33019ed5.jpg",
    "ice_arena":   r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798478702281_96eaa4cb.jpg",
    "ice_sheet":   r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798478709460_a6abaeb0.jpg",
    "fire_floor":  r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798478716580_fad99dcb.jpg",
    "fire_arena":  r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798478722507_f7a48097.jpg",
    "fire_sheet":  r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798478731266_295d6552.jpg",
}


def heal_patch(arr, wy0, wy1, wx0, wx1, sy0, sx0):
    hh, ww = wy1 - wy0, wx1 - wx0
    src = arr[sy0:sy0 + hh, sx0:sx0 + ww].copy()
    dst = arr[wy0:wy1, wx0:wx1]
    yy, xx = np.mgrid[0:hh, 0:ww]
    dist = np.sqrt(((yy - hh * 0.5) / (hh * 0.44)) ** 2 + ((xx - ww * 0.5) / (ww * 0.44)) ** 2)
    mask = np.clip(1.0 - np.clip((dist - 0.52) / 0.48, 0.0, 1.0), 0.0, 1.0)[:, :, None]
    border = (dist > 0.72) & (dist < 0.98)
    for ch in range(3):
        delta = np.mean(dst[:, :, ch][border]) - np.mean(src[:, :, ch][border])
        src[:, :, ch] = np.clip(src[:, :, ch] + delta, 0, 255)
    arr[wy0:wy1, wx0:wx1] = dst * (1.0 - mask) + src * mask


def process_sect_ground():
    im = Image.open(SOURCES["sm_ground"]).convert("RGB")
    im = im.resize((2800, 2000), Image.Resampling.LANCZOS)
    arr = np.array(im, dtype=np.float32)
    # Subtle Gemini sparkle near bottom-right grass next to teleport circle (~x:2465..2585, y:1675..1795)
    heal_patch(arr, 1675, 1795, 2465, 2585, 1180, 2465)
    out_im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    full_path = os.path.join(SM_DIR, "map_sect_ground_2800x2000.png")
    out_im.save(full_path, optimize=True)

    cols = math.ceil(2800 / 256)  # 11
    rows = math.ceil(2000 / 256)  # 8
    cnt = 0
    for cy_i in range(rows):
        for cx_i in range(cols):
            x0, y0 = cx_i * 256, cy_i * 256
            x1, y1 = min(2800, x0 + 256), min(2000, y0 + 256)
            out_im.crop((x0, y0, x1, y1)).save(os.path.join(SM_CHUNKS, f"chunk_{cx_i}_{cy_i}.png"), optimize=True)
            cnt += 1
    print(f"OK sm_ground: {full_path} (2800x2000) + {cnt} chunks ({cols}x{rows})")


def process_seamless_floor(src_key, out_path):
    im = Image.open(SOURCES[src_key]).convert("RGB")
    w, h = im.size
    arr = np.array(im, dtype=np.float32)
    # Bottom-right sparkle sits around (0.85..0.94 w, 0.84..0.94 h) -> patch seamlessly from interior dark stone stone-face
    wy0, wy1 = int(h * 0.835), int(h * 0.945)
    wx0, wx1 = int(w * 0.835), int(w * 0.945)
    heal_patch(arr, wy0, wy1, wx0, wx1, int(h * 0.44), int(w * 0.44))
    healed = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    tile256 = healed.resize((256, 256), Image.Resampling.LANCZOS)
    tile256.save(out_path, optimize=True)
    print(f"OK floor tile: {os.path.basename(out_path)} {tile256.size}")


def keep_main_components(alpha, min_ratio=0.006, drop_br_sparkle=True):
    h, w = alpha.shape
    mask = alpha > 22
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
        in_br = drop_br_sparkle and (min(xs) > w * 0.78 and min(ys) > h * 0.78 and len(c) < largest * 0.08)
        if not in_br and len(c) >= max(36, int(largest * min_ratio)):
            for py, px in c:
                keep[py, px] = True
    keep_im = Image.fromarray((keep.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(5))
    return np.where(np.array(keep_im) > 0, alpha, 0)


def remove_chroma_magenta(im_rgb, soft_clouds=False, soft_cyan_glow=False):
    arr = np.array(im_rgb, dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    mg_excess = np.minimum(r, b) - g

    if soft_clouds:
        # Ảnh 2 (sect_cloud_cliff_rim): White fluffy clouds fade into #FF00FF magenta!
        # White + magenta mixture has R~255, B~255, and G proportional to cloud opacity (G=0 -> pure magenta, G=255 -> solid white cloud)!
        is_pure_mg = (mg_excess > 215.0) & (g < 22.0)
        # Exterior floodfill of pure magenta + soft cloud halo
        visited = np.zeros((h, w), dtype=np.bool_)
        q = deque()
        for x in range(w):
            for y in (0, h - 1):
                if is_pure_mg[y, x] and not visited[y, x]:
                    visited[y, x] = True; q.append((y, x))
        for y in range(h):
            for x in (0, w - 1):
                if is_pure_mg[y, x] and not visited[y, x]:
                    visited[y, x] = True; q.append((y, x))
        # Soft pink cloud fringe: R>185, B>185, G < 225, mg_excess > 18
        ext_soft = (mg_excess > 16.0) & (r > 155.0) & (b > 155.0)
        while q:
            cy, cx = q.popleft()
            for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                ny, nx = cy + dy, cx + dx
                if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and ext_soft[ny, nx]:
                    visited[ny, nx] = True; q.append((ny, nx))

        # Inside visited soft-pink cloud rim: smooth cloud alpha = clamp((g - 14) / 215, 0, 1)
        alpha = np.full((h, w), 255.0, dtype=np.float32)
        cloud_alpha = np.clip((g - 14.0) / 205.0, 0.0, 1.0) * 255.0
        # Crisp rock/pine edges keep tight cutoff; airy white clouds (high R,B,G) feather smoothly!
        is_airy_cloud = visited & (r > 210.0) & (b > 210.0) & (g > 20.0)
        alpha[visited] = 0.0
        alpha[is_airy_cloud] = cloud_alpha[is_airy_cloud]

        # Recover pure cloud-white color (strip all magenta tint!) on feathered cloud rim + global magenta despill on rock/pine
        out_r, out_g, out_b = r.copy(), g.copy(), b.copy()
        out_r[is_airy_cloud] = np.clip(236.0 + (g[is_airy_cloud] / 255.0) * 19.0, 0, 255)
        out_g[is_airy_cloud] = np.clip(240.0 + (g[is_airy_cloud] / 255.0) * 15.0, 0, 255)
        out_b[is_airy_cloud] = np.clip(246.0 + (g[is_airy_cloud] / 255.0) * 9.0, 0, 255)
        # Also remove subtle magenta reflection inside dense white clouds bordering the exterior
        cloud_inner_pink = (~visited) & (r > 205.0) & (b > 205.0) & (g > 155.0) & (mg_excess > 8.0)
        out_r[cloud_inner_pink] = np.minimum(out_r[cloud_inner_pink], out_g[cloud_inner_pink] + 1.0)
        out_b[cloud_inner_pink] = np.minimum(out_b[cloud_inner_pink], out_g[cloud_inner_pink] + 4.0)
        non_cloud = (~is_airy_cloud) & (~cloud_inner_pink) & (mg_excess > 6.0)
        spill = np.maximum(0.0, np.minimum(out_r, out_b) - out_g)
        out_r[non_cloud] = np.clip(out_r[non_cloud] - spill[non_cloud] * 0.94, 0, 255)
        out_b[non_cloud] = np.clip(out_b[non_cloud] - spill[non_cloud] * 0.98, 0, 255)
        alpha_u8 = keep_main_components(np.clip(alpha, 0, 255).astype(np.uint8))
    elif soft_cyan_glow:
        # Ice Palace Crystal Pillar: keep soft translucent cyan glow around top crystal while stripping magenta!
        is_pure_mg = (mg_excess > 165.0) & (g < 45.0)
        is_bg = (mg_excess > 52.0) & (r > 115.0) & (b > 115.0) & (g < 165.0)
        bg_dil = np.array(Image.fromarray((is_bg.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(7))) > 0
        alpha = np.full((h, w), 255.0, dtype=np.float32)
        alpha[is_bg] = 0.0
        soft_bg = bg_dil & (mg_excess > 24.0) & (r > 88.0) & (b > 88.0) & (g < 175.0)
        alpha = np.where((~is_bg) & soft_bg, np.clip((52.0 - mg_excess) / 28.0, 0.0, 1.0) * 255.0, alpha)
        # Preserve faint cyan aura around upper crystal (y < 0.34*h)
        yy, _ = np.mgrid[0:h, 0:w]
        in_glow = (yy < h * 0.34) & is_bg & (~is_pure_mg) & (g > 28.0) & (b > 200.0)
        glow_a = np.clip((g - 24.0) / 145.0, 0.0, 1.0) * 190.0
        alpha[in_glow] = glow_a[in_glow]
        out_r, out_g, out_b = r.copy(), g.copy(), b.copy()
        out_r[in_glow] = np.clip(g[in_glow] * 0.55 + 75.0, 0, 230)
        out_g[in_glow] = np.clip(g[in_glow] * 0.50 + 180.0, 0, 255)
        out_b[in_glow] = 255.0
        fringe = (~in_glow) & (mg_excess > 6.0)
        spill = np.maximum(0.0, np.minimum(out_r, out_b) - out_g)
        out_r[fringe] = np.clip(out_r[fringe] - spill[fringe] * 0.94, 0, 255)
        out_b[fringe] = np.clip(out_b[fringe] - spill[fringe] * 0.98, 0, 255)
        alpha_u8 = keep_main_components(np.clip(alpha, 0, 255).astype(np.uint8))
    else:
        is_bg = (mg_excess > 52.0) & (r > 115.0) & (b > 115.0) & (g < 165.0)
        bg_dil = np.array(Image.fromarray((is_bg.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(7))) > 0
        soft_bg = bg_dil & (mg_excess > 24.0) & (r > 88.0) & (b > 88.0) & (g < 175.0)
        alpha = np.full((h, w), 255.0, dtype=np.float32)
        alpha[is_bg] = 0.0
        alpha = np.where((~is_bg) & soft_bg, np.clip((52.0 - mg_excess) / 28.0, 0.0, 1.0) * 255.0, alpha)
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


def remove_chroma_green(im_rgb, soft_fire_glow=False, clean_br_rubble_sparkle=False):
    arr = np.array(im_rgb, dtype=np.float32)
    h, w, _ = arr.shape
    if clean_br_rubble_sparkle:
        # Remove subtle bottom-right light-green sparkle touching the right stone rubble on Fire Cavern rubble quadrant
        sy0, sy1 = int(h * 0.80), int(h * 0.95)
        sx0, sx1 = int(w * 0.78), int(w * 0.95)
        sr, sg, sb = arr[sy0:sy1, sx0:sx1, 0], arr[sy0:sy1, sx0:sx1, 1], arr[sy0:sy1, sx0:sx1, 2]
        is_sp = (sg > 165.0) & (sg > sr + 28.0) & (sg > sb + 28.0)
        arr[sy0:sy1, sx0:sx1][is_sp] = [0.0, 255.0, 0.0]

    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    rb_max = np.maximum(r, b)
    gr_excess = g - rb_max

    is_bg = (gr_excess > 62.0) & (g > 135.0) & (r < 145.0) & (b < 145.0)
    bg_dil = np.array(Image.fromarray((is_bg.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(7))) > 0
    soft_bg = bg_dil & (gr_excess > 24.0) & (g > 105.0) & (r < 170.0) & (b < 165.0)

    alpha = np.full((h, w), 255.0, dtype=np.float32)
    alpha[is_bg] = 0.0
    alpha = np.where((~is_bg) & soft_bg, np.clip((62.0 - gr_excess) / 38.0, 0.0, 1.0) * 255.0, alpha)

    out_r, out_g, out_b = r.copy(), g.copy(), b.copy()
    if soft_fire_glow:
        # Around burning orange flames (upper 38% of brazier pillar), eliminate any lime/green halo on fire tips!
        yy, _ = np.mgrid[0:h, 0:w]
        in_fire_zone = (yy < h * 0.42) & (g > r * 0.72) & (b < 110.0) & (g > 110.0)
        out_r[in_fire_zone] = np.clip(np.maximum(out_r[in_fire_zone], g[in_fire_zone] * 0.96), 0, 255)
        out_g[in_fire_zone] = np.clip(out_r[in_fire_zone] * 0.50, 0, 200)
        out_b[in_fire_zone] = np.clip(out_b[in_fire_zone] * 0.45, 0, 60)
        flame_fringe = bg_dil & (gr_excess > 8.0) & (r > 95.0)
        out_g[flame_fringe] = np.clip(out_r[flame_fringe] * 0.48, 0, 210)
        out_b[flame_fringe] = np.clip(out_b[flame_fringe] * 0.55, 0, 80)
    # Neutralize dark-olive green-bounce shadow at bottom of rubble stones
    if clean_br_rubble_sparkle:
        olive_shadow = (g > r + 4.0) & (g > b + 8.0) & (g < 155.0)
        out_g[olive_shadow] = np.clip(rb_max[olive_shadow] - 1.0, 0, 255)
    # Global green despill on non-foliage stone/metal/wood/fire dungeon & martial rack assets
    fringe = (gr_excess > 6.0)
    out_g[fringe] = np.clip(rb_max[fringe] + gr_excess[fringe] * 0.05, 0, 255)

    alpha_u8 = keep_main_components(np.clip(alpha, 0, 255).astype(np.uint8))
    return Image.fromarray(np.stack([
        np.clip(out_r, 0, 255).astype(np.uint8),
        np.clip(out_g, 0, 255).astype(np.uint8),
        np.clip(out_b, 0, 255).astype(np.uint8),
        alpha_u8,
    ], axis=-1), mode="RGBA")


def trim_and_fit(rgba_im, target_w, target_h, pad=6, center_v=False):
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
    px = (target_w - nw) // 2
    py = (target_h - nh) // 2 if center_v else (target_h - nh - pad)
    canvas.paste(resized, (px, py), resized)
    corners = [
        canvas.getpixel((0, 0))[3],
        canvas.getpixel((target_w - 1, 0))[3],
        canvas.getpixel((0, target_h - 1))[3],
        canvas.getpixel((target_w - 1, target_h - 1))[3],
    ]
    assert all(a == 0 for a in corners), f"Corner alpha not 0: {corners}"
    return canvas


def _find_gap_center(counts, lo, hi):
    """Find the midpoint of the longest contiguous zero/near-zero run in [lo, hi)."""
    best_len = -1
    best_mid = (lo + hi) // 2
    cur_start = None
    for i in range(lo, hi):
        if counts[i] <= 2:
            if cur_start is None:
                cur_start = i
        else:
            if cur_start is not None:
                run_len = i - cur_start
                if run_len > best_len:
                    best_len = run_len
                    best_mid = (cur_start + i - 1) // 2
                cur_start = None
    if cur_start is not None:
        run_len = hi - cur_start
        if run_len > best_len:
            best_len = run_len
            best_mid = (cur_start + hi - 1) // 2
    if best_len <= 0:
        # Fallback to exact row/col of minimum foreground density
        sub = counts[lo:hi]
        best_mid = lo + int(np.argmin(sub))
    return best_mid


def split_2x2_props_sheet(src_key, out_dir, sheet_fname, chroma):
    im = Image.open(SOURCES[src_key]).convert("RGB")
    # Save original reference sheet cleanly as PNG in target dir as requested
    im.save(os.path.join(out_dir, sheet_fname), optimize=True)
    w, h = im.size
    arr = np.array(im, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    if chroma == "magenta":
        is_bg = ((np.minimum(r, b) - g) > 52.0) & (r > 115.0) & (b > 115.0) & (g < 165.0)
    else:
        is_bg = ((g - np.maximum(r, b)) > 62.0) & (g > 135.0) & (r < 145.0) & (b < 145.0)
    fg = ~is_bg

    # Auto-detect exact clean vertical & per-column horizontal empty gaps (prevents pedestal clipping!)
    col_counts = fg.sum(axis=0)
    mx = _find_gap_center(col_counts, int(w * 0.40), int(w * 0.60))
    left_row_counts = fg[:, :mx].sum(axis=1)
    right_row_counts = fg[:, mx:].sum(axis=1)
    my_left = _find_gap_center(left_row_counts, int(h * 0.44), int(h * 0.72))
    my_right = _find_gap_center(right_row_counts, int(h * 0.44), int(h * 0.72))
    print(f"Split {os.path.basename(out_dir)}: size={w}x{h} -> mx={mx}, my_left={my_left}, my_right={my_right}")

    quads = [
        ("prop_pillar.png",       (0,  0,        mx, my_left),  192, 288, False, True,  False),
        ("prop_archway.png",      (mx, 0,        w,  my_right), 320, 288, False, False, False),
        ("prop_trap.png",         (0,  my_left,  mx, h),        256, 192, True,  False, False),
        ("prop_rubble_altar.png", (mx, my_right, w,  h),        288, 224, False, False, True),
    ]
    for fname, box, tw, th, center_v, is_pillar, is_rubble in quads:
        crop = im.crop(box)
        if chroma == "magenta":
            rgba = remove_chroma_magenta(crop, soft_cyan_glow=is_pillar)
        else:
            rgba = remove_chroma_green(crop, soft_fire_glow=is_pillar, clean_br_rubble_sparkle=is_rubble)
        fitted = trim_and_fit(rgba, tw, th, pad=6, center_v=center_v)
        fitted.save(os.path.join(out_dir, fname), optimize=True)
        print(f"OK {os.path.basename(out_dir)}/{fname}: {fitted.size} RGBA 4/4 corners=0")


def main():
    # Lot 2B — Sơn Môn
    process_sect_ground()
    cliff_rgba = remove_chroma_magenta(Image.open(SOURCES["sm_cliff"]).convert("RGB"), soft_clouds=True)
    trim_and_fit(cliff_rgba, 512, 256, pad=6).save(os.path.join(SM_DIR, "sect_cloud_cliff_rim.png"), optimize=True)
    print("OK sect_cloud_cliff_rim.png: (512, 256) RGBA 4/4 corners=0")

    rack_rgba = remove_chroma_green(Image.open(SOURCES["sm_rack"]).convert("RGB"))
    trim_and_fit(rack_rgba, 384, 256, pad=6).save(os.path.join(SM_DIR, "sect_martial_weapon_rack_banner.png"), optimize=True)
    print("OK sect_martial_weapon_rack_banner.png: (384, 256) RGBA 4/4 corners=0")

    bridge_rgba = remove_chroma_magenta(Image.open(SOURCES["sm_bridge"]).convert("RGB"))
    trim_and_fit(bridge_rgba, 256, 192, pad=4, center_v=True).save(os.path.join(SM_DIR, "sect_jade_arch_bridge_grand.png"), optimize=True)
    print("OK sect_jade_arch_bridge_grand.png: (256, 192) RGBA 4/4 corners=0")

    # Lot 3A — Bí Cảnh Băng Cung (`ice_palace`)
    process_seamless_floor("ice_floor", os.path.join(ICE_DIR, "dg_ice_palace_floor_tile_256.png"))
    ice_arena_rgba = remove_chroma_magenta(Image.open(SOURCES["ice_arena"]).convert("RGB"))
    trim_and_fit(ice_arena_rgba, 1024, 1024, pad=8, center_v=True).save(os.path.join(ICE_DIR, "dg_ice_palace_boss_arena_1024.png"), optimize=True)
    print("OK dg_ice_palace_boss_arena_1024.png: (1024, 1024) RGBA 4/4 corners=0")
    split_2x2_props_sheet("ice_sheet", ICE_DIR, "dg_ice_palace_props_sheet.png", "magenta")

    # Lot 3A — Bí Cảnh Hỏa Quật (`fire_cavern`)
    process_seamless_floor("fire_floor", os.path.join(FIRE_DIR, "dg_fire_cavern_floor_tile_256.png"))
    fire_arena_rgba = remove_chroma_green(Image.open(SOURCES["fire_arena"]).convert("RGB"))
    trim_and_fit(fire_arena_rgba, 1024, 1024, pad=8, center_v=True).save(os.path.join(FIRE_DIR, "dg_fire_cavern_boss_arena_1024.png"), optimize=True)
    print("OK dg_fire_cavern_boss_arena_1024.png: (1024, 1024) RGBA 4/4 corners=0")
    split_2x2_props_sheet("fire_sheet", FIRE_DIR, "dg_fire_cavern_props_sheet.png", "green")


if __name__ == "__main__":
    main()
