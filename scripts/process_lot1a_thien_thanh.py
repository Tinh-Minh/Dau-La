#!/usr/bin/env python3
"""
Process Lot 1A — Thiên Thành (6 Artist Assets) into clean RGBA PNGs + 256x256 chunks.
- Strictly uses the 6 exact user-uploaded source images.
- Removes Gemini bottom-right 4-point sparkle watermark cleanly:
  * On Ảnh 1 (full-bleed stone plaza): seamlessly patches the watermark patch using matching neighbor stone tile.
  * On Ảnh 2..6 (chroma-key props): strips isolated watermark island + tight chroma-key + despill.
  * On Ảnh 2 (city gate): also heals the tiny edge sparkle touching the far right stone base.
  * On Ảnh 6 (spirit vein fountain): preserves delicate translucent cyan mist via soft magenta-distance alpha + despill!
"""
import os
import math
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

OUT_DIR = r"G:\Dau_LA\dau-tu-dai-luc-full\dau-tu-dai-luc\assets\sprites\ecosystems\thien_thanh"
CHUNK_DIR = os.path.join(OUT_DIR, "chunks")
os.makedirs(CHUNK_DIR, exist_ok=True)

SOURCES = {
    "ground": r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475599830_9d4f8cac.jpg",
    "gate": r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475605421_99c240ec.jpg",
    "arena": r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475631124_158956d3.jpg",
    "market": r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475635623_c92fe87d.jpg",
    "blacksmith": r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475640824_57888996.jpg",
    "fountain": r"C:/Users/minh1/.gemini/antigravity/brain/18dda03e-459c-42aa-b0ee-e8b8df230a43/.user_uploaded/media_1798475646117_21367bba.jpg",
}


def process_ground_and_chunks():
    im = Image.open(SOURCES["ground"]).convert("RGB")
    im = im.resize((1600, 1600), Image.Resampling.LANCZOS)
    arr = np.array(im, dtype=np.float32)

    # Heal the subtle 4-point diamond sparkle watermark at bottom-right (~x:1355..1475, y:1355..1475)
    # Using the horizontally mirrored symmetric bottom-left terrace stone pavers (identical flat paving, zero stairs!)
    wy0, wy1 = 1355, 1485
    wx0, wx1 = 1355, 1485
    src_patch = arr[wy0:wy1, (1600 - wx1):(1600 - wx0)][:, ::-1].copy()
    # Match local luminance/color warmth gently
    ring_dst = arr[wy0:wy1, wx0:wx1]
    hh, ww = wy1 - wy0, wx1 - wx0
    yy, xx = np.mgrid[0:hh, 0:ww]
    cy, cx = hh * 0.5, ww * 0.5
    dist = np.sqrt(((yy - cy) / (hh * 0.44)) ** 2 + ((xx - cx) / (ww * 0.44)) ** 2)
    mask = np.clip(1.0 - np.clip((dist - 0.55) / 0.45, 0.0, 1.0), 0.0, 1.0)[:, :, None]
    border = (dist > 0.72) & (dist < 0.98)
    for ch in range(3):
        delta = np.mean(ring_dst[:, :, ch][border]) - np.mean(src_patch[:, :, ch][border])
        src_patch[:, :, ch] = np.clip(src_patch[:, :, ch] + delta, 0, 255)
    arr[wy0:wy1, wx0:wx1] = arr[wy0:wy1, wx0:wx1] * (1.0 - mask) + src_patch * mask

    out_im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    full_path = os.path.join(OUT_DIR, "map_thien_thanh_ground_1600.png")
    out_im.save(full_path, optimize=True)

    # Slice into 256x256 chunks (7x7 grid covering 0..1600, edge chunks 64px or padded 256px cleanly)
    # To keep drawing super clean & uniform: each chunk is exact tile size (256x256, edge tiles 64x256 / 256x64 / 64x64)
    cols = math.ceil(1600 / 256)  # 7
    rows = math.ceil(1600 / 256)  # 7
    chunk_count = 0
    for cy_i in range(rows):
        for cx_i in range(cols):
            x0 = cx_i * 256
            y0 = cy_i * 256
            x1 = min(1600, x0 + 256)
            y1 = min(1600, y0 + 256)
            tile = out_im.crop((x0, y0, x1, y1))
            # Save as WebP (high quality 90, tiny size for mobile) AND PNG fallback? Wait: WebP is supported 100% by Chrome/Edge/Android WebView/Electron!
            # Let's save PNG so every test/browser/tool reads it universally without any MIME surprises, and optimize!
            c_path = os.path.join(CHUNK_DIR, f"chunk_{cx_i}_{cy_i}.png")
            tile.save(c_path, optimize=True)
            chunk_count += 1
    print(f"OK ground: {full_path} (1600x1600) + {chunk_count} chunks ({cols}x{rows})")


def keep_main_connected_components(alpha, min_ratio=0.015):
    """Remove small floating islands (like bottom-right Gemini sparkle watermark)."""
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
        # Always drop tiny corner sparkle in bottom-right 20% x 20%
        ys = [p[0] for p in c]
        xs = [p[1] for p in c]
        in_br_corner = (min(xs) > w * 0.78 and min(ys) > h * 0.78 and len(c) < largest * 0.08)
        if not in_br_corner and len(c) >= max(40, int(largest * min_ratio)):
            for py, px in c:
                keep[py, px] = True
    # Dilate keep by 2px so soft anti-aliased fringes around kept components stay intact
    keep_im = Image.fromarray((keep.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(5))
    keep_dil = np.array(keep_im) > 0
    out = np.where(keep_dil, alpha, 0)
    return out


def remove_chroma_magenta(im_rgb, preserve_soft_mist=False, heal_br_gate_sparkle=False):
    arr = np.array(im_rgb, dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Optionally suppress bottom-right sparkle touching wall edge on Ảnh 2 (gate)
    if heal_br_gate_sparkle:
        # In Ảnh 2 (1376x768 or similar), sparkle sits near bottom-right corner (~x:88..94%, y:81..90%)
        sy0, sy1 = int(h * 0.80), int(h * 0.92)
        sx0, sx1 = int(w * 0.87), int(w * 0.96)
        sub_r, sub_g, sub_b = r[sy0:sy1, sx0:sx1], g[sy0:sy1, sx0:sx1], b[sy0:sy1, sx0:sx1]
        # The sparkle is light pink/white (high R, high B, higher G than pure magenta) on magenta bg
        is_sparkle = (sub_r > 180) & (sub_b > 175) & ((sub_r - sub_g) > 18) & ((sub_b - sub_g) > 15)
        # Replace sparkle pixels with pure magenta so flood-fill wipes them cleanly
        arr[sy0:sy1, sx0:sx1][is_sparkle] = [255.0, 0.0, 255.0]
        r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Magenta dominance metric: how close pixel is to pure magenta (255, 0, 255)
    # True magenta has high R, high B, low G
    mg_excess = np.minimum(r, b) - g  # ~255 for pure magenta, <=0 for grays/greens/golds/cyans
    dist_mg = np.sqrt((255.0 - r) ** 2 + (g ** 2) * 1.45 + (255.0 - b) ** 2)

    if preserve_soft_mist:
        # Ảnh 6 (Spirit Vein Fountain): keep delicate cyan glow/mist above lotus!
        # Pure magenta background: r~255, g~0, b~255. Cyan mist blended with magenta becomes light lavender-cyan (high B, high G, moderate R).
        # Flood-fill solid exterior magenta first, then compute smooth alpha in soft mist halo.
        bg_seed = (dist_mg < 95.0) & (mg_excess > 110.0)
        visited = np.zeros((h, w), dtype=np.bool_)
        q = deque()
        for x in range(w):
            for y in (0, h - 1):
                if bg_seed[y, x] and not visited[y, x]:
                    visited[y, x] = True
                    q.append((y, x))
        for y in range(h):
            for x in (0, w - 1):
                if bg_seed[y, x] and not visited[y, x]:
                    visited[y, x] = True
                    q.append((y, x))
        # Expand through exterior magenta + very faint lavender edge
        ext_allowed = (mg_excess > 55.0) & (r > 150.0) & (b > 155.0)
        while q:
            cy, cx = q.popleft()
            for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                ny, nx = cy + dy, cx + dx
                if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and ext_allowed[ny, nx]:
                    visited[ny, nx] = True
                    q.append((ny, nx))

        # Compute soft alpha for mist zone (top center above lotus) vs crisp alpha elsewhere
        alpha = np.full((h, w), 255.0, dtype=np.float32)
        alpha[visited] = 0.0

        # Restore soft translucent mist in the upper region above lotus (y < 0.36*h, x in 0.30..0.70*w)
        # where cyan mist blends into magenta: g > 20 and b > 205
        yy, xx = np.mgrid[0:h, 0:w]
        in_mist_zone = (yy < h * 0.38) & (xx > w * 0.30) & (xx < w * 0.70)
        mist_strength = np.clip((g - 14.0) / 155.0, 0.0, 1.0)
        # Where pixel was marked background by magenta floodfill, if it has noticeable green/cyan channel in mist zone, keep partial alpha!
        soft_mist_alpha = np.where(in_mist_zone & visited & (g > 18.0), mist_strength * 235.0, 0.0)
        alpha = np.maximum(alpha, soft_mist_alpha)

        # Also feather 1-2px outer rim of opaque stone
        edge_mg = (~visited) & (mg_excess > 18.0) & (r > 130.0) & (b > 130.0)
        fade = np.clip((75.0 - mg_excess) / 57.0, 0.0, 1.0)
        alpha = np.where(edge_mg, np.minimum(alpha, fade * 255.0), alpha)

        # Despill: pull excess magenta (R and B above G) back toward neutral/cyan cleanly
        # Especially in mist zone, shift color toward pure luminous cyan (#8CF0FF)
        out_r = r.copy()
        out_g = g.copy()
        out_b = b.copy()
        # In mist zone (including any lavender/violet pixels near top of lotus), recover pure luminous cyan-white!
        mist_px = in_mist_zone & (alpha > 4.0) & ((alpha < 252.0) | ((out_r > out_g + 6.0) & (out_b > out_g + 20.0)))
        out_r[mist_px] = np.clip(out_g[mist_px] * 0.72 + 52.0, 0, 235)
        out_g[mist_px] = np.clip(np.maximum(out_g[mist_px], out_b[mist_px] * 0.86) + 28.0, 0, 255)
        out_b[mist_px] = np.clip(np.maximum(out_b[mist_px], 235.0), 0, 255)

        # General magenta fringe despill on stone edges
        fringe = (mg_excess > 8.0) & (~mist_px)
        spill = np.maximum(0.0, np.minimum(out_r, out_b) - out_g)
        out_r[fringe] = np.clip(out_r[fringe] - spill[fringe] * 0.92, 0, 255)
        out_b[fringe] = np.clip(out_b[fringe] - spill[fringe] * 0.92, 0, 255)
    else:
        # Crisp exterior + interior hole floodfill for architectural/prop sprites (Gate, Arena, Blacksmith)
        # Because Gate has an open archway & Arena has railing gaps, magenta inside holes MUST also become transparent!
        is_bg = (mg_excess > 72.0) & (r > 130.0) & (b > 130.0) & (g < 150.0)
        # Also catch darker anti-aliased magenta pixels right next to pure magenta
        soft_bg = (mg_excess > 34.0) & (r > 95.0) & (b > 95.0) & (g < 165.0)

        alpha = np.full((h, w), 255.0, dtype=np.float32)
        alpha[is_bg] = 0.0
        fade = np.clip((72.0 - mg_excess) / 38.0, 0.0, 1.0)
        alpha = np.where((~is_bg) & soft_bg, fade * 255.0, alpha)

        # Despill any remaining pinkish/magenta rim
        out_r, out_g, out_b = r.copy(), g.copy(), b.copy()
        fringe = (mg_excess > 10.0)
        # Clamp excess R and B down toward max(G, other) to eliminate pink halos without hurting warm wood/gold/fire!
        # Warm fire/wood has R >> B, whereas magenta spill has BOTH R > G and B > G!
        spill = np.maximum(0.0, np.minimum(out_r, out_b) - out_g)
        out_r[fringe] = np.clip(out_r[fringe] - spill[fringe] * 0.88, 0, 255)
        out_b[fringe] = np.clip(out_b[fringe] - spill[fringe] * 0.96, 0, 255)

    alpha_u8 = np.clip(alpha, 0, 255).astype(np.uint8)
    alpha_u8 = keep_main_connected_components(alpha_u8, min_ratio=0.008)

    rgba = np.stack([
        np.clip(out_r, 0, 255).astype(np.uint8),
        np.clip(out_g, 0, 255).astype(np.uint8),
        np.clip(out_b, 0, 255).astype(np.uint8),
        alpha_u8,
    ], axis=-1)
    return Image.fromarray(rgba, mode="RGBA")


def remove_chroma_green(im_rgb):
    """Remove pure #00FF00 green background cleanly for Ảnh 4 (Market Street Cluster)."""
    arr = np.array(im_rgb, dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Green dominance metric: g - max(r, b)
    rb_max = np.maximum(r, b)
    gr_excess = g - rb_max

    # Flood-fill from outer border so green ceramics / hanging herbs INSIDE the stall stay 100% opaque!
    # Wait: are there small enclosed gaps between wooden posts/beams showing #00FF00? YES!
    # Pure chroma green has g > 205, r < 95, b < 95 (gr_excess > 110), whereas hanging herbs/jade jars are muted olive/sage (gr_excess < 55)!
    is_pure_bg = (gr_excess > 82.0) & (g > 155.0) & (r < 125.0) & (b < 125.0)
    soft_bg = (gr_excess > 36.0) & (g > 120.0) & (r < 155.0) & (b < 155.0)

    # Dilate pure_bg by 3px so soft_bg ONLY triggers adjacent to real chroma background (protects interior sage herbs!)
    pure_im = Image.fromarray((is_pure_bg.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(7))
    near_bg = np.array(pure_im) > 0

    alpha = np.full((h, w), 255.0, dtype=np.float32)
    alpha[is_pure_bg] = 0.0
    fade = np.clip((82.0 - gr_excess) / 46.0, 0.0, 1.0)
    alpha = np.where((~is_pure_bg) & soft_bg & near_bg, fade * 255.0, alpha)

    # Despill green fringe ONLY near background boundary
    out_r, out_g, out_b = r.copy(), g.copy(), b.copy()
    fringe = near_bg & (gr_excess > 8.0)
    out_g[fringe] = np.clip(rb_max[fringe] + (gr_excess[fringe] * 0.15), 0, 255)

    alpha_u8 = np.clip(alpha, 0, 255).astype(np.uint8)
    alpha_u8 = keep_main_connected_components(alpha_u8, min_ratio=0.01)

    rgba = np.stack([
        np.clip(out_r, 0, 255).astype(np.uint8),
        np.clip(out_g, 0, 255).astype(np.uint8),
        np.clip(out_b, 0, 255).astype(np.uint8),
        alpha_u8,
    ], axis=-1)
    return Image.fromarray(rgba, mode="RGBA")


def trim_and_fit(rgba_im, target_w, target_h, pad=6):
    """Trim transparent margin tightly and fit cleanly into target_w x target_h (anchored near bottom-center)."""
    bbox = rgba_im.getbbox()
    if not bbox:
        raise ValueError("Empty alpha after chroma removal!")
    cropped = rgba_im.crop(bbox)
    cw, ch = cropped.size
    avail_w = target_w - pad * 2
    avail_h = target_h - pad * 2
    scale = min(avail_w / cw, avail_h / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    px = (target_w - nw) // 2
    py = target_h - nh - pad  # Bottom-anchored for accurate Y-Sort feet placement!
    canvas.paste(resized, (px, py), resized)

    # Verify 4 corners alpha === 0
    corners = [
        canvas.getpixel((0, 0))[3],
        canvas.getpixel((target_w - 1, 0))[3],
        canvas.getpixel((0, target_h - 1))[3],
        canvas.getpixel((target_w - 1, target_h - 1))[3],
    ]
    assert all(a == 0 for a in corners), f"Corner alpha not 0: {corners}"
    return canvas


def main():
    process_ground_and_chunks()

    jobs = [
        ("gate", "tt_city_wall_gate_ew.png", 512, 320, "magenta", False, True),
        ("arena", "tt_arena_stage_grand.png", 384, 384, "magenta", False, False),
        ("market", "tt_market_street_cluster.png", 512, 384, "green", False, False),
        ("blacksmith", "tt_blacksmith_yard_cluster.png", 384, 320, "magenta", False, False),
        ("fountain", "tt_spirit_vein_fountain.png", 256, 256, "magenta", True, False),
    ]

    for key, fname, tw, th, chroma, mist, heal_gate in jobs:
        im = Image.open(SOURCES[key]).convert("RGB")
        if chroma == "magenta":
            rgba = remove_chroma_magenta(im, preserve_soft_mist=mist, heal_br_gate_sparkle=heal_gate)
        else:
            rgba = remove_chroma_green(im)
        fitted = trim_and_fit(rgba, tw, th, pad=6)
        out_path = os.path.join(OUT_DIR, fname)
        fitted.save(out_path, optimize=True)
        print(f"OK {fname}: {fitted.size} RGBA 4/4 corners=0")


if __name__ == "__main__":
    main()
