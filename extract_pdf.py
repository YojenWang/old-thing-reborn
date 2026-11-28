import re, zlib, sys

data = open(r"D:\MicrosoftEdge下载\别急着扔_详细设计方案_V1.0-1.pdf","rb").read()
print("size", len(data))
# find stream objects
streams = []
for m in re.finditer(rb"stream\r?\n", data):
    start = m.end()
    end = data.find(b"endstream", start)
    if end == -1: continue
    raw = data[start:end]
    try:
        dec = zlib.decompress(raw)
        streams.append(dec)
    except Exception:
        pass
print("decoded streams", len(streams))

def decode_text(content):
    out = []
    # parse strings in Tj/TJ
    for m in re.finditer(rb"\((?:[^()\]|\.)*\)\s*Tj|\[(?:[^\[\]]|\.)*\]\s*TJ|<([0-9A-Fa-f\s]+)>\s*Tj", content):
        s = m.group(0)
        if s.startswith(b"<"):
            hexs = re.sub(rb"\s", b"", s[1:s.index(b">")])
            try:
                b = bytes.fromhex(hexs.decode())
                out.append(b.decode("utf-16-be", "ignore"))
            except Exception:
                pass
        elif s.startswith(b"("):
            # literal string, maybe utf16be after BOM or octal
            body = s[1:s.rindex(b")")]
            try:
                txt = body.decode("latin-1")
                # unescape
                txt = re.sub(r"\([0-7]{3})", lambda mm: chr(int(mm.group(1),8)), txt)
                txt = txt.replace("\(","(").replace("\)",")").replace("\\\\","\\")
                out.append(txt)
            except Exception:
                pass
        else:
            # TJ array: collect strings
            arr = s[:s.rindex(b"]")]
            items = re.findall(rb"\((?:[^()\]|\.)*\)|<([0-9A-Fa-f\s]+)>", arr)
            for im in re.finditer(rb"\((?:[^()\]|\.)*\)|<([0-9A-Fa-f\s]+)>", arr):
                tok = im.group(0)
                if tok.startswith(b"<"):
                    hexs = re.sub(rb"\s", b"", tok[1:-1])
                    try:
                        out.append(bytes.fromhex(hexs.decode()).decode("utf-16-be","ignore"))
                    except: pass
    return "".join(out)

texts = []
for i, s in enumerate(streams):
    if b"BT" in s or b"Tj" in s or b"TJ" in s:
        t = decode_text(s)
        if t.strip():
            texts.append((i, t))

for i,t in texts:
    print(f"=== stream {i} ===")
    print(t[:5000])
