import re, zlib

data = open(r"D:\MicrosoftEdge下载\别急着扔_详细设计方案_V1.0-1.pdf","rb").read()
streams=[]
for m in re.finditer(rb"stream\r?\n", data):
    start=m.end(); end=data.find(b"endstream", start)
    if end==-1: continue
    raw=data[start:end]
    try:
        streams.append(zlib.decompress(raw))
    except Exception:
        streams.append(raw)
print("streams", len(streams), flush=True)

def unhex(h):
    h=re.sub(rb"\s",b"",h)
    if len(h)%2: h+=b"0"
    try: return bytes.fromhex(h.decode()).decode("utf-16-be","ignore")
    except Exception: return ""

def lit(body):
    try:
        t=body.decode("latin-1")
    except Exception:
        return ""
    t=t.replace("\\\\","\\")
    t=re.sub(r"\([0-7]{1,3})", lambda m: chr(int(m.group(1),8)), t)
    t=t.replace("\(","(").replace("\)",")")
    return t

def extract(content):
    res=[]
    # tokenize text-show operators in order
    for m in re.finditer(rb"<([0-9A-Fa-f\s]+)>\s*Tj|\((?:[^()\]|\.)*\)\s*Tj|\[(?:[^\[\]]|\.)*\]\s*TJ|(T\*|Td|TD|ET)", content):
        s=m.group(0)
        if s.startswith(b"<"):
            res.append(unhex(m.group(1)))
        elif s.startswith(b"("):
            res.append(lit(s[1:s.rindex(b")")]))
        elif s.startswith(b"["):
            parts=[]
            for im in re.finditer(rb"<([0-9A-Fa-f\s]+)>|\((?:[^()\]|\.)*\)", s):
                tok=im.group(0)
                if tok.startswith(b"<"):
                    parts.append(unhex(tok[1:-1]))
                else:
                    parts.append(lit(tok[1:-1]))
            res.append("".join(parts))
        else:
            res.append("\n")
    return "".join(res)

out=[]
for i,s in enumerate(streams):
    if b"Tj" in s or b"TJ" in s:
        t=extract(s)
        if t.strip():
            out.append(f"\n===== stream {i} =====\n"+t)
txt="".join(out)
open("design_spec.txt","w",encoding="utf-8").write(txt)
print("chars", len(txt))
