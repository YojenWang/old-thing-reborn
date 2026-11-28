import re, zlib, base64
data=open(r"D:\MicrosoftEdge下载\别急着扔_详细设计方案_V1.0-1.pdf","rb").read()
m=re.search(rb"/Filter\s*\[\s*/ASCII85Decode\s*/FlateDecode\s*\]\s*/Length\s+\d+\s*>>\s*stream\r?\n", data)
print("match", bool(m))
if m:
    start=m.end(); end=data.find(b"endstream", start)
    raw=data[start:end].strip()
    print(repr(raw[:30]), repr(raw[-10:]))
    body=raw[:-2] if raw.endswith(b"~>") else raw
    try:
        a=base64.a85decode(re.sub(rb"\s",b"",body))
        print("a85 len",len(a), a[:10])
        d=zlib.decompress(a)
        print("flate len",len(d))
        print(d[:300])
    except Exception as e:
        print("ERR",repr(e))
