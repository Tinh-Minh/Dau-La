# Clean Chroma-Key Extractor & Quality Verifier for 36 Environment Art Pass PNGs
# Uses Pillow + NumPy with exact chroma separation, lattice hole removal, despill, tight trim & contact-sheet verification.

import os
from collections import deque
import numpy as np
from PIL import Image, ImageDraw

ROOT = r"G:\Dau_LA\dau-tu-dai-luc-full\dau-tu-dai-luc"
UPLOAD_DIR = r"C:\Users\minh1\.gemini\antigravity\brain\18dda03e-459c-42aa-b0ee-e8b8df230a43\.user_uploaded"
OUT_BASE = os.path.join(ROOT, "assets", "sprites", "environment")

SHEETS = [
    {
        "file": "media_1798472944212_66301fef.jpg",
        "cols": 2, "rows": 2, "bg": "magenta",
        "items": [
            ("foliage", "env_tree_ancient_pine", 384),
            ("foliage", "env_tree_weeping_willow", 384),
            ("foliage", "env_tree_bamboo_grove", 360),
            ("foliage", "env_tree_spirit_luminous", 384),
        ],
        "watermark_cell": 3,
    },
    {
        "file": "media_1798472986720_79c9a2b0.jpg",
        "cols": 2, "rows": 2, "bg": "green",
        "items": [
            ("foliage", "env_tree_peach_blossom", 384),
            ("foliage", "env_tree_ginkgo_gold", 384),
            ("foliage", "env_tree_maple_crimson", 384),
            ("foliage", "env_wisteria_trellis", 360),
        ],
    },
    {
        "file": "media_1798472991361_1f2f9241.jpg",
        "cols": 3, "rows": 2, "bg": "magenta",
        "items": [
            ("foliage", "env_bush_ferns", 220),
            ("foliage", "env_reeds_tall", 220),
            ("foliage", "env_lotus_cluster", 220),
            ("foliage", "env_wildflower_patch", 200),
            ("foliage", "env_petal_carpet_pink", 200),
            ("foliage", "env_moss_mushrooms", 200),
        ],
    },
    {
        "file": "media_1798472995894_6d136526.jpg",
        "cols": 3, "rows": 2, "bg": "magenta",
        "items": [
            ("terrain_water", "env_rock_taihu_moss", 260),
            ("terrain_water", "env_rock_coastal_coral", 260),
            ("terrain_water", "env_sea_islet_rock", 300),
            ("terrain_water", "env_meditation_flat_stone", 240),
            ("terrain_water", "env_bridge_stone_arch", 320),
            ("terrain_water", "env_waterfall_mist_rock", 320),
        ],
    },
    {
        "file": "media_1798473000129_2783bad3.jpg",
        "cols": 3, "rows": 2, "bg": "green",
        "items": [
            ("architecture", "env_octagonal_pavilion", 384),
            ("architecture", "env_silk_market_canopy", 340),
            ("props", "env_bronze_incense_burner", 240),
            ("props", "env_stone_lantern_warm", 240),
            ("props", "env_tea_table_stone", 240),
            ("architecture", "env_wooden_pier_boat", 360),
        ],
    },
    {
        "file": "media_1798473004110_28b735e0.jpg",
        "cols": 3, "rows": 2, "bg": "green",
        "items": [
            ("props", "env_ancient_sword_stone", 240),
            ("props", "env_guardian_lion_statue", 256),
            ("props", "env_prayer_banners", 256),
            ("props", "env_dungeon_ruin_pillar", 260),
            ("props", "env_spirit_crystal_glow", 240),
            ("props", "env_coastal_shells_fire", 240),
        ],
    },
    {
        "file": "media_1798473007630_b0d151cf.jpg",
        "cols": 2, "rows": 2, "bg": "ground",
        "items": [
            ("ground", "env_ground_meadow_rich", 256),
            ("ground", "env_ground_city_flagstone", 256),
            ("ground", "env_ground_beach_sand", 256),
            ("ground", "env_ground_dungeon_rune", 256),
        ],
        "watermark_cell": 3,
    },
]


def remove_chroma_clean(pil_img, bg_mode, strip_watermark=False):
    arr = np.array(pil_img.convert("RGBA"), dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Erase tiny Gemini diamond watermark in bottom-right corner if present
    if strip_watermark:
        wm_y = int(h * 0.84)
        wm_x = int(w * 0.84)
        if bg_mode == "magenta":
            # Keep actual tree roots/grass while removing bright pale-pink star on pure magenta
            sub_r, sub_g, sub_b = r[wm_y:, wm_x:], g[wm_y:, wm_x:], b[wm_y:, wm_x:]
            wm_mask = (sub_r > 180) & (sub_b > 170) & (sub_g < 190) & ((sub_r - sub_g) > 25)
            arr[wm_y:, wm_x:, 0][wm_mask] = 255
            arr[wm_y:, wm_x:, 1][wm_mask] = 0
            arr[wm_y:, wm_x:, 2][wm_mask] = 255

    # Compute exact chroma score (high = pure chroma background)
    if bg_mode == "magenta":
        # Pure magenta #FF00FF: high R, high B, low G, R~=B.
        # Pastel peach/lotus petals have high G (>135) and R > B + 20 -> protected!
        chroma = np.minimum(r, b) - g
        is_strong_bg = (chroma > 68) & (g < 145) & (np.abs(r - b) < 88)
        is_soft_bg = (chroma > 28) & (g < 165) & (np.abs(r - b) < 95)
    else:
        # Pure green #00FF00: very high G, low R & B, G >> max(R,B).
        # Natural muted olive/sage foliage has R > 85 or G - max(R,B) < 42 -> protected!
        chroma = g - np.maximum(r, b)
        is_strong_bg = (chroma > 52) & (g > 135)
        is_soft_bg = (chroma > 22) & (g > 110)

    # 1. Remove ALL strong chroma pixels globally (handles interior lattice holes, Taihu stone holes, pavilion openings!)
    alpha = np.full((h, w), 255.0, dtype=np.float32)
    alpha[is_strong_bg] = 0.0

    # 2. Flood-fill from borders through soft chroma fringes
    visited = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if is_strong_bg[y, x] or is_soft_bg[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if not visited[y, x] and (is_strong_bg[y, x] or is_soft_bg[y, x]):
                visited[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        alpha[cy, cx] = 0.0
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx]:
                if is_strong_bg[ny, nx] or is_soft_bg[ny, nx]:
                    visited[ny, nx] = True
                    q.append((ny, nx))

    # 3. Feather & Despill 2px edge band adjacent to transparent pixels
    zero_mask = alpha == 0
    padded = np.pad(zero_mask, 1, mode="constant", constant_values=True)
    near_zero = (
        padded[:-2, 1:-1] | padded[2:, 1:-1] | padded[1:-1, :-2] | padded[1:-1, 2:] |
        padded[:-2, :-2] | padded[:-2, 2:] | padded[2:, :-2] | padded[2:, 2:]
    )
    edge = near_zero & (~zero_mask)

    if bg_mode == "magenta":
        # Remove magenta tint from edge pixels + soften high-chroma fringe
        edge_chroma = np.clip(chroma, 0, 255)
        fringe = edge & (edge_chroma > 14)
        alpha[fringe] = np.clip(255.0 - edge_chroma[fringe] * 3.1, 0, 255)
        # Despill: clamp R and B down toward G on magenta-contaminated edge pixels
        spill = edge & (r > g + 12) & (b > g + 12)
        avg_rb = (r[spill] + b[spill]) * 0.5
        excess = np.maximum(0.0, avg_rb - g[spill])
        arr[spill, 0] = np.clip(r[spill] - excess * 0.65, 0, 255)
        arr[spill, 2] = np.clip(b[spill] - excess * 0.65, 0, 255)
    else:
        edge_chroma = np.clip(chroma, 0, 255)
        fringe = edge & (edge_chroma > 12)
        alpha[fringe] = np.clip(255.0 - edge_chroma[fringe] * 3.6, 0, 255)
        # Despill: clamp green down toward max(R, B) on neon-green edge pixels
        spill = edge & (g > np.maximum(r, b) + 10)
        limit_g = np.maximum(r[spill], b[spill])
        arr[spill, 1] = np.clip(limit_g + (g[spill] - limit_g) * 0.25, 0, 255)

    # Also catch stray isolated 1-2px bright chroma specks on interior edges
    alpha[alpha < 24] = 0
    arr[:, :, 3] = alpha

    out = Image.fromarray(arr.astype(np.uint8), "RGBA")
    bbox = out.getbbox()
    if bbox:
        out = out.crop(bbox)
    # Add 4px clean transparent padding so 4 corners are ALWAYS alpha === 0
    pad_img = Image.new("RGBA", (out.width + 8, out.height + 8), (0, 0, 0, 0))
    pad_img.paste(out, (4, 4))
    return pad_img


def extract_ground_tile(pil_img, strip_watermark=False, target=256):
    w, h = pil_img.size
    # Inset slightly to avoid any seam between quadrants; extra inset bottom-right if watermark present
    x0, y0 = 10, 10
    x1 = w - (48 if strip_watermark else 10)
    y1 = h - (48 if strip_watermark else 10)
    crop = pil_img.crop((x0, y0, x1, y1)).convert("RGBA")
    # Keep square aspect
    side = min(crop.width, crop.height)
    crop = crop.crop((0, 0, side, side)).resize((target, target), Image.Resampling.LANCZOS)
    return crop


def main():
    extracted = []
    for sh in SHEETS:
        src_path = os.path.join(UPLOAD_DIR, sh["file"])
        im = Image.open(src_path).convert("RGBA")
        sw, sh_h = im.size
        cw = sw / sh["cols"]
        ch = sh_h / sh["rows"]
        for idx, (cat, name, max_dim) in enumerate(sh["items"]):
            col = idx % sh["cols"]
            row = idx // sh["cols"]
            x0 = int(round(col * cw))
            y0 = int(round(row * ch))
            x1 = int(round((col + 1) * cw))
            y1 = int(round((row + 1) * ch))
            cell = im.crop((x0, y0, x1, y1))
            is_wm = sh.get("watermark_cell") == idx

            if sh["bg"] == "ground":
                res = extract_ground_tile(cell, strip_watermark=is_wm, target=max_dim)
            else:
                res = remove_chroma_clean(cell, sh["bg"], strip_watermark=is_wm)
                if max(res.width, res.height) > max_dim:
                    scale = max_dim / max(res.width, res.height)
                    res = res.resize((max(1, int(round(res.width * scale))), max(1, int(round(res.height * scale)))), Image.Resampling.LANCZOS)

            out_dir = os.path.join(OUT_BASE, cat)
            os.makedirs(out_dir, exist_ok=True)
            out_path = os.path.join(out_dir, f"{name}.png")
            res.save(out_path, optimize=True)

            # Verify 4 corners alpha === 0 for non-ground props
            px = res.load()
            corners = [px[0, 0][3], px[res.width - 1, 0][3], px[0, res.height - 1][3], px[res.width - 1, res.height - 1][3]]
            extracted.append((cat, name, res.width, res.height, corners, out_path))

    # Build a visual verification contact sheet on meadow-green & dark-stone alternating tiles
    cols = 6
    rows = (len(extracted) + cols - 1) // cols
    cell_sz = 180
    sheet = Image.new("RGBA", (cols * cell_sz, rows * cell_sz), (42, 60, 44, 255))
    draw = ImageDraw.Draw(sheet)
    for i, (cat, name, rw, rh, corners, op) in enumerate(extracted):
        c = i % cols
        r = i // cols
        bx, by = c * cell_sz, r * cell_sz
        bg_col = (66, 94, 58, 255) if (c + r) % 2 == 0 else (38, 44, 58, 255)
        draw.rectangle([bx, by, bx + cell_sz - 1, by + cell_sz - 1], fill=bg_col, outline=(20, 24, 28, 255))
        sp = Image.open(op).convert("RGBA")
        sc = min((cell_sz - 24) / sp.width, (cell_sz - 34) / sp.height, 1.0)
        sp_r = sp.resize((max(1, int(sp.width * sc)), max(1, int(sp.height * sc))), Image.Resampling.LANCZOS)
        sheet.alpha_composite(sp_r, (bx + (cell_sz - sp_r.width) // 2, by + (cell_sz - 22 - sp_r.height) // 2))
        draw.text((bx + 6, by + cell_sz - 18), name.replace("env_", "")[:24], fill=(245, 240, 220, 255))

    preview_dir = os.path.join(ROOT, "tmp_art_after")
    os.makedirs(preview_dir, exist_ok=True)
    preview_path = os.path.join(preview_dir, "extracted_36_contact_sheet.png")
    sheet.save(preview_path)

    bad_corners = [e for e in extracted if e[0] != "ground" and any(a != 0 for a in e[4])]
    print(f"EXTRACTED={len(extracted)} BAD_CORNERS={len(bad_corners)} PREVIEW={preview_path}")
    for e in extracted:
        print(f"  {e[0]}/{e[1]}.png -> {e[2]}x{e[3]} corners={e[4]}")


if __name__ == "__main__":
    main()

