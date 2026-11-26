"""UMAY TV - yerel uygulama sunucusu.

Gorevleri:
  1) Program arayuzunu (renderer/) sunmak
  2) /api/resolve?u=<sayfa>  -> resmi canli yayin sayfasindan taze m3u8 adresi cikarmak
     (ornek: dmax.com.tr/canli-izle). Boylece yayin linkleri bayatlamaz.

Kullanim:  python server.py [port]
"""
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"
)

_cache = {}  # url -> (zaman, m3u8)
CACHE_SECONDS = 240
M3U8_RE = re.compile(r"https?://[^\"'\\\s]+\.m3u8[^\"'\\\s]*")


def fetch_text(url, referer=None):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "*/*",
        "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.8",
        **({"Referer": referer} if referer else {}),
    })
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read()
        charset = resp.headers.get_content_charset() or "utf-8"
        return raw.decode(charset, "replace")


def proxy(url):
    """Yayin akisini CORS engeline takilmadan uygulamaya aktarir.

    m3u8 icerik geldiginde icindeki adresler de /proxy uzerinden yeniden yazilir.
    """
    parts = urllib.parse.urlsplit(url)
    origin = "%s://%s/" % (parts.scheme, parts.netloc)
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": origin, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        ctype = resp.headers.get("Content-Type", "")
        body = resp.read()
    if "mpegurl" in ctype.lower() or body[:7] == b"#EXTM3U":
        text = body.decode("utf-8", "replace")
        out = []
        for line in text.splitlines():
            s = line.strip()
            if not s or s.startswith("#"):
                out.append(line)
                continue
            absolute = urllib.parse.urljoin(url, s)
            out.append("/proxy?u=" + urllib.parse.quote(absolute, safe=""))
        return "application/vnd.apple.mpegurl", "\n".join(out).encode("utf-8")
    return ctype or "application/octet-stream", body


def resolve(page_url):
    hit = _cache.get(page_url)
    if hit and time.time() - hit[0] < CACHE_SECONDS:
        return hit[1]
    html = fetch_text(page_url)
    matches = M3U8_RE.findall(html)
    if not matches:
        # bazi siteler adresi kacisli (\/) yazar
        matches = [m.replace("\\/", "/") for m in re.findall(r"https?:[^\"'\s]+?\.m3u8[^\"'\s]*", html)]
    if not matches:
        raise RuntimeError("Bu sayfada canli yayin (m3u8) adresi bulunamadi.")
    url = matches[0].replace("&amp;", "&").replace("\\/", "/")
    _cache[page_url] = (time.time(), url)
    return url


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass

    def do_GET(self):
        if self.path.startswith("/api/resolve"):
            return self._resolve()
        if self.path.startswith("/proxy"):
            return self._proxy()
        return super().do_GET()

    def _proxy(self):
        query = urllib.parse.urlparse(self.path).query
        target = urllib.parse.parse_qs(query).get("u", [""])[0]
        if not target.startswith("http"):
            return self._json(400, {"error": "gecersiz adres"})
        try:
            ctype, body = proxy(target)
        except Exception as exc:  # noqa: BLE001
            return self._json(502, {"error": str(exc)})
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _resolve(self):
        query = urllib.parse.urlparse(self.path).query
        target = urllib.parse.parse_qs(query).get("u", [""])[0]
        if not target.startswith("http"):
            return self._json(400, {"error": "gecersiz adres"})
        try:
            url = resolve(target)
            return self._json(200, {
                "url": url,
                "play": "/proxy?u=" + urllib.parse.quote(url, safe=""),
            })
        except Exception as exc:  # noqa: BLE001 - kullaniciya sade mesaj
            return self._json(502, {"error": str(exc)})

    def _json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8797
    ThreadingHTTPServer.allow_reuse_address = True
    print("UMAY TV sunucusu: http://127.0.0.1:%d" % port, flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
