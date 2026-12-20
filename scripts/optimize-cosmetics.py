import os
import shutil
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_COSMETICS = ROOT / "client" / "public" / "cosmetics"
RAW_COSMETICS = ROOT / "assets-raw" / "cosmetics"
OG_OUT = ROOT / "client" / "public" / "og-cover.png"

POSTER_FULL = (720, 1080, 82)
POSTER_THUMB = (240, 360, 80)
BOARD_FULL = (1600, 900, 82)
BOARD_THUMB = (560, 315, 78)


def load_font(candidates, size):
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def generate_og_cover(board_src: Path):
    if not board_src.exists():
        return
    with Image.open(board_src) as im:
        base = ImageOps.fit(im.convert("RGBA"), (1200, 630), method=Image.Resampling.LANCZOS)

    overlay = Image.new("RGBA", (1200, 630), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # Dark blueprint tactical scrim
    draw.rectangle([0, 0, 1200, 630], fill=(15, 23, 42, 198))
    # Outer orange chamfer-like frame + inner hairline
    draw.rounded_rectangle([40, 40, 1160, 590], radius=18, outline=(255, 90, 31, 185), width=3)
    draw.rounded_rectangle([58, 58, 1142, 572], radius=12, outline=(244, 243, 238, 70), width=1)

    en_bold = [
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]
    zh_bold = [
        r"C:\Windows\Fonts\msyhbd.ttc",
        r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\simhei.ttf",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    ]

    f_kicker = load_font(en_bold, 22)
    f_title = load_font(en_bold, 92)
    f_sub = load_font(zh_bold, 36)
    f_desc = load_font(zh_bold, 24)
    f_btn = load_font(zh_bold, 24)

    draw.text((92, 108), "TACTICAL AUTO-BATTLER  //  TANKWAR.BOND", font=f_kicker, fill=(255, 112, 56, 255))
    draw.text((90, 152), "TANK WAR", font=f_title, fill=(244, 243, 238, 255))
    draw.text((92, 286), "10 维构筑 × 30 枚质变徽章 × 2D 跳弹迷宫自走棋", font=f_sub, fill=(241, 245, 249, 255))
    draw.text((92, 354), "网页即开即玩 · 2~8 人混战 / 组队 · 5 维坦克大脑实时演算", font=f_desc, fill=(203, 213, 225, 255))

    draw.rounded_rectangle([92, 434, 372, 496], radius=8, fill=(217, 68, 13, 255))
    draw.text((146, 450), "立即在线开战", font=f_btn, fill=(255, 255, 255, 255))

    # Composite favicon badge on right if available
    fav_path = ROOT / "client" / "public" / "favicon.png"
    if fav_path.exists():
        with Image.open(fav_path) as fav:
            fav_resized = fav.convert("RGBA").resize((190, 190), Image.Resampling.LANCZOS)
            overlay.alpha_composite(fav_resized, (915, 108))

    out = Image.alpha_composite(base, overlay).convert("RGB")
    out.save(OG_OUT, format="PNG", optimize=True)
    print(f"og-cover.png generated: {OG_OUT.stat().st_size / 1024:.1f} KB")


def main():
    RAW_COSMETICS.mkdir(parents=True, exist_ok=True)
    PUBLIC_COSMETICS.mkdir(parents=True, exist_ok=True)

    # Archive original JPEGs/PNGs from client/public/cosmetics -> assets-raw/cosmetics
    for p in sorted(PUBLIC_COSMETICS.iterdir()):
        if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg", ".png"):
            dst = RAW_COSMETICS / p.name
            if not dst.exists():
                shutil.copy2(p, dst)
            p.unlink()

    raw_files = sorted(
        p for p in RAW_COSMETICS.iterdir() if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg", ".png")
    )
    if not raw_files:
        raise SystemExit("No raw images found in assets-raw/cosmetics")

    total_raw = 0
    total_out = 0

    for src in raw_files:
        raw_size = src.stat().st_size
        total_raw += raw_size
        stem = src.stem
        is_board = stem.startswith("board_")
        fw, fh, fq = BOARD_FULL if is_board else POSTER_FULL
        tw, th, tq = BOARD_THUMB if is_board else POSTER_THUMB

        full_out = PUBLIC_COSMETICS / f"{stem}.webp"
        thumb_out = PUBLIC_COSMETICS / f"{stem}_thumb.webp"

        with Image.open(src) as im:
            rgb = ImageOps.exif_transpose(im).convert("RGB")
            full_im = ImageOps.fit(rgb, (fw, fh), method=Image.Resampling.LANCZOS)
            full_im.save(full_out, format="WEBP", quality=fq, method=6)

            thumb_im = ImageOps.fit(rgb, (tw, th), method=Image.Resampling.LANCZOS)
            thumb_im.save(thumb_out, format="WEBP", quality=tq, method=6)

        fs = full_out.stat().st_size
        ts = thumb_out.stat().st_size
        total_out += fs + ts
        print(
            f"{stem:<28} {raw_size / 1024:6.0f} KB -> full {fs / 1024:5.1f} KB + thumb {ts / 1024:4.1f} KB"
        )

    generate_og_cover(RAW_COSMETICS / "board_classic_blueprint.jpeg")

    saved_pct = 100.0 - (total_out / total_raw) * 100.0
    print(
        f"\nTotal cosmetics: {total_raw / 1024 / 1024:.2f} MB -> {total_out / 1024 / 1024:.2f} MB ({saved_pct:.1f}% saved)"
    )


if __name__ == "__main__":
    main()
