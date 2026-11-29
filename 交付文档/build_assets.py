"""用同一轮实录的照片、识别结果和方案工作台画面制作论坛封面。"""
import json
import sys
from pathlib import Path
from tempfile import gettempdir

from PIL import Image, ImageDraw, ImageFont, ImageOps

OUT = Path(__file__).resolve().parent / "assets"
SOURCE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(gettempdir()) / "jiuwu-forum-frames"
CLIPS = json.loads((SOURCE / "timeline.json").read_text(encoding="utf-8"))["clips"]
MATERIAL = next(item for item in CLIPS["material"] if item["duration"] == 1000)
DESIGN = next(item for item in CLIPS["design"] if item["duration"] == 650)

PAPER = "#f5f0e6"
INK = "#1d3a2e"
GREEN = "#295c46"
MUTED = "#5b675d"
RULE = "#d8d2c3"
RUST = "#ad592b"
W, H = 1280, 760
canvas = Image.new("RGB", (W, H), PAPER)
draw = ImageDraw.Draw(canvas)


def font(size, bold=False, serif=False):
    if serif:
        return ImageFont.truetype("C:/Windows/Fonts/STSONG.TTF", size)
    return ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", size, index=int(bold))


def label(x, y, value, size=23, color=INK, bold=False, serif=False, anchor="lt"):
    draw.text((x, y), value, font=font(size, bold, serif), fill=color, anchor=anchor)


def framed_crop(item, crop, box):
    source = Image.open(SOURCE / item["name"]).convert("RGB").crop(crop)
    x, y, w, h = box
    picture = ImageOps.fit(source, (w, h), Image.Resampling.LANCZOS)
    canvas.paste(picture, (x, y))
    draw.rectangle((x, y, x + w - 1, y + h - 1), outline=RULE, width=2)


draw.rectangle((0, 0, W, 12), fill=GREEN)
label(58, 44, "旧物重塑", 27, GREEN, True)
label(1222, 50, "函数未定义 · HACK4GOOD", 19, MUTED, anchor="rt")
draw.line((58, 89, 1222, 89), fill=RULE, width=2)
label(54, 119, "一只旧瓶的新用法", 72, INK, serif=True)
label(58, 212, "从一张照片，到可调整尺寸的 3D 改造方案", 29, MUTED)

top, height = 278, 346
framed_crop(MATERIAL, (108, 93, 404, 423), (58, top, 328, height))
framed_crop(MATERIAL, (532, 194, 809, 486), (410, top, 328, height))
framed_crop(DESIGN, (366, 203, 916, 617), (762, top, 460, height))

for x, n, title in ((58, "01", "原始照片"), (410, "02", "近似瓶身"), (762, "03", "瓶口控量撒粉罐")):
    label(x, 644, n, 21, RUST, True)
    label(x + 37, 640, title, 28, INK, True)
draw.line((58, 691, 1222, 691), fill=RULE, width=2)
label(58, 711, "同一只饮料瓶 · 同一次项目演示", 21, MUTED)
label(1222, 711, "AI 生成的概念结构", 21, MUTED, anchor="rt")

OUT.mkdir(exist_ok=True)
canvas.save(OUT / "00-一只旧瓶的新用法.jpg", quality=94, subsampling=0, optimize=True)
