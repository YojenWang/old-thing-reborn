"""为论坛制作高清操作 GIF 和可停留阅读的结果页。"""
import json
import sys
from functools import lru_cache
from pathlib import Path
from tempfile import gettempdir

from PIL import Image, ImageDraw, ImageFont, ImageOps

ASSETS = Path(__file__).resolve().parent / "assets"
SOURCE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(gettempdir()) / "jiuwu-forum-frames"
CAPTURES = json.loads((SOURCE / "timeline.json").read_text(encoding="utf-8"))["clips"]
CLIPS = {
    "material": ("01-材料操作.gif", "01  识别材料", (78, 74, 944, 874)),
    "ideas": ("02-用途操作.gif", "02  选用途", (94, 105, 1266, 860)),
    "design": ("03-设计操作.gif", "03  改结构", (306, 4, 1345, 826)),
    "make": ("04-制作操作.gif", "04  看制作单", (83, 208, 1278, 807)),
}
WIDTH, VIEW_WIDTH, MARGIN, TOP = 1280, 1220, 30, 106
PAPER = "#f5f0e6"
WHITE = "#fffdf8"
INK = "#1d3a2e"
GREEN = "#295c46"
MUTED = "#526458"
RULE = "#d8d2c3"
ACCENT = "#bc5128"
FONT = "C:/Windows/Fonts/msyh.ttc"


@lru_cache
def font(size, bold=False):
    return ImageFont.truetype(FONT, size, index=int(bold))


def write(draw, point, label, size, color=INK, bold=False, anchor="lt"):
    draw.text(point, label, fill=color, font=font(size, bold), anchor=anchor)


def shot(clip, index, crop):
    path = SOURCE / CAPTURES[clip][index]["name"]
    with Image.open(path) as page:
        return page.crop(crop).convert("RGB")


def canvas(chapter, caption, height):
    frame = Image.new("RGB", (WIDTH, height), PAPER)
    d = ImageDraw.Draw(frame)
    d.rectangle((0, 0, WIDTH, 8), fill=GREEN)
    write(d, (MARGIN, 56), chapter, 34, GREEN, True, "lm")
    d.line((272, 31, 272, 81), fill=RULE, width=2)
    write(d, (307, 56), caption, 43, INK, True, "lm")
    return frame, d


def operation(item, chapter, crop, height):
    left, top, right, bottom = crop
    scale = VIEW_WIDTH / (right - left)
    view_h = height - TOP - MARGIN
    with Image.open(SOURCE / item["name"]) as original:
        view = original.crop(crop).convert("RGB").resize((VIEW_WIDTH, view_h), Image.Resampling.LANCZOS)
    frame, d = canvas(chapter, item["caption"], height)
    frame.paste(view, (MARGIN, TOP))
    d.rectangle((MARGIN, TOP, MARGIN + VIEW_WIDTH - 1, TOP + view_h - 1), outline=RULE)
    if not (left <= item["x"] < right and top <= item["y"] < bottom):
        return frame

    x = MARGIN + round((item["x"] - left) * scale)
    y = TOP + round((item["y"] - top) * scale)
    if item["ring"]:
        radius = (15, 25, 35)[item["ring"] - 1]
        d.ellipse((x-radius, y-radius, x+radius, y+radius), outline=ACCENT, width=4)

    points = [(0, 0), (1, 40), (10, 30), (19, 48), (28, 44), (20, 28), (33, 28)]
    pointer = [(x + dx, y + dy) for dx, dy in points]
    d.polygon(pointer, fill=ACCENT if item["pressed"] else WHITE)
    d.line(pointer + [pointer[0]], width=4, fill=INK, joint="curve")
    return frame


def card(d, box, tint=WHITE):
    d.rounded_rectangle(box, radius=18, fill=tint, outline=RULE, width=2)


def picture(frame, d, image, box):
    x, y, w, h = box
    fit = ImageOps.fit(image, (w, h), Image.Resampling.LANCZOS)
    frame.paste(fit, (x, y))
    d.rectangle((x, y, x + w - 1, y + h - 1), outline=RULE, width=2)


def material_result(chapter, height):
    frame, d = canvas(chapter, "识别结果｜瓶身与尺寸", height)
    y = (TOP + height - MARGIN - 572) // 2
    for x, title in ((42, "原始照片"), (420, "近似 3D")):
        card(d, (x, y, x + 346, y + 572))
        write(d, (x + 20, y + 25), title, 37, GREEN, True)
    picture(frame, d, shot("material", 36, (108, 93, 404, 423)), (62, y + 90, 306, 391))
    picture(frame, d, shot("material", 36, (532, 194, 809, 486)), (440, y + 90, 306, 391))
    write(d, (62, y + 502), "本次示例", 32, MUTED)
    write(d, (440, y + 502), "由材料信息绘制", 32, MUTED)
    card(d, (798, y, 1238, y + 572), "#e6eee4")
    write(d, (829, y + 36), "识别为", 34, MUTED)
    write(d, (829, y + 93), "饮料瓶", 61, INK, True)
    d.line((829, y + 186, 1207, y + 186), fill=RULE, width=2)
    write(d, (829, y + 224), "估算尺寸", 34, MUTED)
    write(d, (829, y + 282), "68 × 68 × 233", 48, GREEN, True)
    write(d, (830, y + 356), "单位 mm", 35, MUTED)
    write(d, (829, y + 473), "核对后再生成用途", 36, GREEN, True)
    return frame


def ideas_result(chapter, height):
    frame, d = canvas(chapter, "一只饮料瓶，四种用途", height)
    top = (TOP + height - MARGIN - 475) // 2
    choices = (
        ("瓶口控量撒粉罐", True),
        ("倒插自吸水小菜园", False),
        ("瓶盖旋钮式种子分装筒", False),
        ("瓶身风铃与桌面小水车", False),
    )
    for i, (title, active) in enumerate(choices):
        y = top + i * 124
        card(d, (38, y, 711, y + 103), "#e6eee4" if active else WHITE)
        write(d, (60, y + 31), f"{i+1:02}", 32, GREEN, True)
        write(d, (124, y + 30), title, 38, INK, active)
        if active:
            write(d, (680, y + 41), "已选", 30, GREEN, True, "rt")
    card(d, (737, top, 1242, top + 475))
    write(d, (769, top + 31), "选中后生成 3D", 39, GREEN, True)
    picture(frame, d, shot("ideas", 0, (123, 207, 653, 494)), (764, top + 101, 450, 248))
    write(d, (769, top + 384), "先核对瓶口直径", 39, INK, True)
    write(d, (769, top + 443), "卡片还列出待准备的材料", 27, MUTED)
    return frame


def design_result(chapter, height):
    frame, d = canvas(chapter, "同一结构，修改前后对比", height)
    top = (TOP + height - MARGIN - 720) // 2
    for x, index, name, size, crop in (
        (40, 35, "调整前", "106 mm", (415, 227, 862, 622)),
        (660, 48, "调整后", "116.1 mm", (410, 289, 857, 684)),
    ):
        card(d, (x, top, x + 580, top + 607))
        write(d, (x + 27, top + 29), name, 40, GREEN, True)
        write(d, (x + 549, top + 30), size, 52, INK, True, "rt")
        picture(frame, d, shot("design", index, crop), (x + 27, top + 108, 526, 460))
    write(d, (55, top + 664), "点击撤销，尺寸恢复为 106 mm", 43, GREEN, True)
    return frame


def make_result(chapter, height):
    frame, d = canvas(chapter, "同一方案生成的制作单", height)
    for x, label, value in ((38, "需准备", "5 项"), (451, "结构", "11 个部件"), (864, "页面进度", "2 / 7 步")):
        card(d, (x, 131, x + 378, 267), "#e6eee4")
        write(d, (x + 20, 152), label, 32, MUTED)
        write(d, (x + 20, 199), value, 47, GREEN, True)
    picture(frame, d, shot("make", 26, (98, 300, 610, 601)), (38, 303, 563, 330))
    picture(frame, d, shot("make", 26, (654, 304, 1260, 645)), (632, 303, 610, 330))
    write(d, (38, 682), "材料与尺寸", 37, GREEN, True)
    write(d, (632, 682), "勾选两步后的进度", 37, GREEN, True)
    return frame


RESULTS = {
    "material": (material_result, 4200),
    "ideas": (ideas_result, 4800),
    "design": (design_result, 4600),
    "make": (make_result, 4400),
}
HOLDS = {
    "material": {0: 1450, 13: 850, 26: 1250, 36: 2600, 54: 850},
    "ideas": {0: 2000, 10: 1850, 28: 850, 32: 950},
    "design": {9: 1300, 35: 1300, 44: 650, 48: 2200, 61: 1600},
    "make": {0: 1800, 9: 650, 13: 1500, 26: 1800},
}


def playback(key):
    for i, item in enumerate(CAPTURES[key]):
        if key == "material":
            if i >= 57 or (27 <= i <= 35 or 37 <= i <= 45) and i % 3 != 0:
                continue
        if key == "ideas":
            if i >= 33 or (1 <= i <= 9 or 11 <= i <= 19) and i % 3 != 0:
                continue
        if key == "design" and i < 9:
            continue
        duration = HOLDS[key].get(i, round(item["duration"] * 1.4 / 10) * 10)
        yield {**item, "duration": duration}


requested = set(sys.argv[2:])
for key, (filename, chapter, crop) in CLIPS.items():
    if requested and key not in requested:
        continue
    play = list(playback(key))
    height = TOP + round((crop[3] - crop[1]) * VIEW_WIDTH / (crop[2] - crop[0])) + MARGIN
    result, pause = RESULTS[key]
    end = result(chapter, height)
    indexes = range(0, len(play), max(1, len(play) // 10))
    samples = Image.new("RGB", (360, (len(indexes)+1) * 250 + 20), PAPER)
    for row, index in enumerate(indexes):
        thumb = operation(play[index], chapter, crop, height)
        thumb.thumbnail((360, 250), Image.Resampling.LANCZOS)
        samples.paste(thumb, (0, row * 250))
    thumb = ImageOps.contain(end, (360, 250), Image.Resampling.LANCZOS)
    samples.paste(thumb, (0, len(indexes) * 250))
    palette = samples.quantize(colors=164, method=Image.Quantize.MEDIANCUT)
    frames = [
        operation(item, chapter, crop, height).quantize(palette=palette, dither=Image.Dither.NONE)
        for item in play
    ]
    frames.append(end.quantize(palette=palette, dither=Image.Dither.NONE))
    durations = [item["duration"] for item in play] + [pause]
    path = ASSETS / filename
    frames[0].save(
        path, save_all=True, append_images=frames[1:], duration=durations,
        loop=0, optimize=True, disposal=1,
    )
    print(f"{key}: {WIDTH}x{height}, {sum(durations)/1000:.1f}s, {path.stat().st_size/1024:.0f} KiB")
