import re, zlib, base64

data = open(r"D:\MicrosoftEdge下载\别急着扔_详细设计方案_V1.0-1.pdf", "rb").read()


def a85d(b):
    b = re.sub(rb"\s", b"", b.strip())
    if b.endswith(b"~>"):
        b = b[:-2]
    return base64.a85decode(b)


def unescape_literal(body: bytes) -> bytes:
    out = bytearray()
    i = 0
    while i < len(body):
        c = body[i]
        if c == 0x5C and i + 1 < len(body):
            n = body[i + 1]
            if 0x30 <= n <= 0x37:
                j = i + 1
                digits = b""
                while j < len(body) and len(digits) < 3 and 0x30 <= body[j] <= 0x37:
                    digits += bytes([body[j]])
                    j += 1
                out.append(int(digits, 8) & 0xFF)
                i = j
                continue
            mapping = {ord("n"): 10, ord("r"): 13, ord("t"): 9, ord("b"): 8,
                       ord("f"): 12, ord("("): 40, ord(")"): 41, 92: 92}
            out.append(mapping.get(n, n))
            i += 2
            continue
        out.append(c)
        i += 1
    return bytes(out)


def decode_pdf_string(b: bytes, cjk: bool = False) -> str:
    if b.startswith(b"\xfe\xff"):
        return b[2:].decode("utf-16-be", "ignore")
    if cjk and len(b) % 2 == 0:
        return b.decode("utf-16-be", "ignore")
    if b and b[0] == 0 and len(b) >= 2 and len(b) % 2 == 0:
        return b.decode("utf-16-be", "ignore")
    try:
        return b.decode("utf-8")
    except Exception:
        return b.decode("latin-1", "ignore")


def hexstr(h: bytes, cjk: bool = False) -> str:
    h = re.sub(rb"\s", b"", h)
    if len(h) % 2:
        h += b"0"
    return decode_pdf_string(bytes.fromhex(h.decode()), cjk)


token_re = re.compile(
    rb"<(?P<hex>[0-9A-Fa-f\s]*)>\s*Tj"
    rb"|\((?P<lit>(?:[^()\\]|\\.)*)\)\s*Tj"
    rb"|\[(?P<arr>(?:[^\[\]\\]|\\.)*)\]\s*TJ"
    rb"|(?P<tm>(?:[-0-9.]+\s+){6}Tm)"
    rb"|(?P<td>(?:[-0-9.]+\s+){2}Td)"
    rb"|(?P<tf>/(?P<font>[A-Za-z0-9]+)\s+[-0-9.]+\s+Tf)"
    rb"|(?P<op>T\*|BT|ET)"
)
num_re = re.compile(rb"[-0-9.]+")
str_re = re.compile(rb"<([0-9A-Fa-f\s]*)>|\(((?:[^()\\]|\\.)*)\)")

items = []
page = 0
for m in re.finditer(rb"/Filter\s*\[\s*/ASCII85Decode\s*/FlateDecode\s*\]\s*/Length\s+\d+\s*>>\s*stream\r?\n", data):
    start = m.end()
    end = data.find(b"endstream", start)
    try:
        content = zlib.decompress(a85d(data[start:end]))
    except Exception as e:
        print("decompress error", e)
        continue
    page += 1
    x = y = 0.0
    cjk = False
    for tm in token_re.finditer(content):
        g = tm.lastgroup
        if tm.group("font") is not None:
            cjk = tm.group("font") != b"F1"
        elif g == "tm":
            nums = [float(v) for v in num_re.findall(tm.group("tm"))]
            x, y = nums[4], nums[5]
        elif g == "td":
            nums = [float(v) for v in num_re.findall(tm.group("td"))]
            x += nums[0]
            y += nums[1]
        elif g == "op":
            pass
        else:
            if g == "hex":
                text = hexstr(tm.group("hex"), cjk)
            elif g == "lit":
                text = decode_pdf_string(unescape_literal(tm.group("lit")), cjk)
            else:
                parts = []
                for sm in str_re.finditer(tm.group("arr")):
                    if sm.group(1) is not None:
                        parts.append(hexstr(sm.group(1), cjk))
                    else:
                        parts.append(decode_pdf_string(unescape_literal(sm.group(2)), cjk))
                text = "".join(parts)
            if text:
                items.append((page, round(y, 1), x, text))

lines = []
cur = None
for page, y, x, text in items:
    key = (page, y)
    if cur is None or cur[0] != key:
        if cur:
            lines.append(cur)
        cur = [key, [(x, text)], page]
    else:
        cur[1].append((x, text))
if cur:
    lines.append(cur)

out = []
last_page = 0
for (p, y), cells, pg in lines:
    if p != last_page:
        out.append(f"\n\n========== PAGE {p} ==========")
        last_page = p
    cells.sort(key=lambda c: c[0])
    out.append("  ".join(c[1] for c in cells if c[1].strip()))

txt = "\n".join(out)
open("design_spec.txt", "w", encoding="utf-8").write(txt)
print("pages:", page, "lines:", len(lines), "chars:", len(txt))