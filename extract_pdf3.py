import re, zlib, base64

data = open(r"D:\MicrosoftEdge下载\别急着扔_详细设计方案_V1.0-1.pdf","rb").read()

def a85d(b):
    b = b.strip()
    if b.startswith(b"<~"): b = b[2:]
    if b.endswith(b"~>"): b = b[:-2]
    return base64.a85decode(re.sub(rb"\s", b"", b))

def unhex(h):
    h = re.sub(rb"\s", b"", h)
    if len(h) % 2: h += b"0"
    try: return bytes.fromhex(h.decode()).decode("utf-16-be", "ignore")
    except Exception: return ""

def lit(body):
    try: t = body.decode("latin-1")
    except Exception: return ""
    t = t.replace("\\\\", "\\")
    t = re.sub(r"\([0-7]{1,3})", lambda m: chr(int(m.group(1), 8)), t)
    return t.replace("\(", "(").replace("\)", ")")

def extract(content):
    res = []
    pat = re.compile(rb"<([0-9A-Fa-f\s]+)>\s*Tj|\((?:[^()\]|\.)*\)\s*Tj|\[(?:[^\[\]]|\.)*\]\s*TJ|(T\*|Td|TD|ET)")
    for m in pat.finditer(content):
        s = m.group(0)
        if s.startswith(b"<"):
            res.append(unhex(m.group(1)))
        elif s.startswith(b"("):
            res.append(lit(s[1:s.rindex(b")")]))
        elif s.startswith(b"["):
            parts = []
            for im in re.finditer(rb"<([0-9A-Fa-f\s]+)>|\((?:[^()\]|\.)*\)", s):
                tok = im.group(0)
                parts.append(unhex(tok[1:-1]) if tok.startswith(b"<") else lit(tok[1:-1]))
            res.append("".join(parts))
        else:
            res.append("\n" if m.group(1) in (b"T*", b"ET") else "")
    return "".join(res)

texts = []
for m in re.finditer(rb"/Filter\s*\[\s*/ASCII85Decode\s*/FlateDecode\s*\]\s*/Length\s+\d+\s*>>\s*stream\r?\n", data):
    start = m.end()
    end = data.find(b"endstream", start)
    raw = data[start:end]
    try:
        dec = zlib.decompress(a85d(raw))
    except Exception as e:
        print("ERR", e, flush=True); continue
    t = extract(dec)
    if t.strip():
        texts.append(t)

txt = "\n\n───── page break ─────\n\n".join(texts)
open("design_spec.txt", "w", encoding="utf-8").write(txt)
print("pages:", len(texts), "chars:", len(txt))
