"""生成 iOS 风格应用图标：超椭圆底 + 蓝色渐变 + 白色对勾。"""
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src-tauri" / "icons"
PUBLIC = ROOT / "public"
OUT.mkdir(parents=True, exist_ok=True)
PUBLIC.mkdir(exist_ok=True)

SIZE = 1024
PAD = 26          # 图标四周留一点空隙，任务栏里更好看
SQUIRCLE_N = 5.0  # iOS 图标的超椭圆指数
STROKE = 96


def squircle(size: int, pad: int, n: float) -> list[tuple[float, float]]:
    a = (size - 2 * pad) / 2
    center = size / 2
    points: list[tuple[float, float]] = []
    steps = 1440
    for i in range(steps):
        t = 2 * math.pi * i / steps
        cos_t, sin_t = math.cos(t), math.sin(t)
        x = center + a * math.copysign(abs(cos_t) ** (2 / n), cos_t)
        y = center + a * math.copysign(abs(sin_t) ** (2 / n), sin_t)
        points.append((x, y))
    return points


def vertical_gradient(size: int, top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    img = Image.new("RGB", (size, size))
    draw = ImageDraw.Draw(img)
    for y in range(size):
        ratio = y / (size - 1)
        color = tuple(round(top[i] + (bottom[i] - top[i]) * ratio) for i in range(3))
        draw.line([(0, y), (size - 1, y)], fill=color)
    return img


def build() -> Image.Image:
    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).polygon(squircle(SIZE, PAD, SQUIRCLE_N), fill=255)

    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    canvas.paste(vertical_gradient(SIZE, (77, 166, 255), (0, 90, 235)), (0, 0), mask)

    # 顶部柔光
    highlight = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    hd = ImageDraw.Draw(highlight)
    for y in range(int(SIZE * 0.6)):
        alpha = round(44 * (1 - y / (SIZE * 0.6)) ** 2)
        hd.line([(0, y), (SIZE - 1, y)], fill=(255, 255, 255, alpha))
    highlight_masked = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    highlight_masked.paste(highlight, (0, 0), mask)
    canvas = Image.alpha_composite(canvas, highlight_masked)

    # 对勾：先画投影再画白线
    p1, p2, p3 = (292, 545), (438, 692), (742, 338)
    offset = (0, 16)

    shadow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    shifted = [(x + offset[0], y + offset[1]) for x, y in (p1, p2, p3)]
    sd.line(shifted, fill=(0, 42, 120, 110), width=STROKE, joint="curve")
    for x, y in (shifted[0], shifted[2]):
        sd.ellipse(
            [x - STROKE / 2, y - STROKE / 2, x + STROKE / 2, y + STROKE / 2],
            fill=(0, 42, 120, 110),
        )
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    canvas = Image.alpha_composite(canvas, shadow)

    check = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    cd = ImageDraw.Draw(check)
    cd.line([p1, p2, p3], fill=(255, 255, 255, 255), width=STROKE, joint="curve")
    for x, y in (p1, p3):
        cd.ellipse(
            [x - STROKE / 2, y - STROKE / 2, x + STROKE / 2, y + STROKE / 2],
            fill=(255, 255, 255, 255),
        )
    canvas = Image.alpha_composite(canvas, check)

    # 内侧一圈极淡的高光边，模拟 iOS 图标的玻璃感
    edge = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    ed = ImageDraw.Draw(edge)
    ed.line(
        squircle(SIZE, PAD, SQUIRCLE_N) + [squircle(SIZE, PAD, SQUIRCLE_N)[0]],
        fill=(255, 255, 255, 40),
        width=6,
        joint="curve",
    )
    canvas = Image.alpha_composite(canvas, edge)

    return canvas


base = build()

for name, px in [
    ("32x32.png", 32),
    ("128x128.png", 128),
    ("128x128@2x.png", 256),
    ("icon.png", 512),
]:
    base.resize((px, px), Image.LANCZOS).save(OUT / name)

base.resize((256, 256), Image.LANCZOS).save(
    OUT / "icon.ico",
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)

# 侧栏品牌图标
base.resize((128, 128), Image.LANCZOS).save(PUBLIC / "icon.png")

print("icons written to", OUT, "and", PUBLIC / "icon.png")
