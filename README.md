# UMAY TV — Laptop için Canlı TV

Türkiye'deki **300+ canlı TV kanalını** tek pencerede izlemek için yazılmış, masaüstü (Windows) odaklı, açık kaynak bir TV programı. UMAY Multi TV mobil uygulamasının kanal listesini kullanır; üzerine belgesel, çocuk, müzik, spor ve sinema kanalları eklenmiştir.

## Özellikler

- 300+ kanal, 17 kategori (Genel, Haber, Spor, Belgesel, Bilim, Çocuk, Müzik, Dini, Sinema, Dizi, …)
- Anında arama (`/`), kategori filtresi, numaralı kanal listesi
- **Favoriler** ve **son izlenenler** (kalıcı)
- **Çoklu ekran**: 4 pencereye ayrı kanal, her pencerenin sesi bağımsız
- Tam ekran (`F`), duraklat (`Boşluk`), kanal değiştirme (`←` / `→`), ses (`M`), PiP
- Resmî web yayınlarını otomatik çözen dahili sunucu (örn. **DMAX** resmî canlı yayını) — token'lı adresler her açılışta tazelenir
- Koyu tema, reklamsız, tamamen yerel

## Kurulum

Gereken: **Python 3** ve **Chrome** (yoksa Edge).

```bash
git clone https://github.com/gecekargosu/umay-tv-desktop.git
cd umay-tv-desktop
npm install          # sadece hls.js için (opsiyonel)
```

Sonra `UMAY-TV.vbs` dosyasına çift tıkla. Program:

1. `server.py`'yi arka planda gizli başlatır (statik dosyalar + `/api/resolve`, `/proxy`)
2. Chrome'u **uygulama modunda** ayrı bir pencerede açar (adres çubuğu yok)

Kısayol oluşturmak için: `UMAY-TV.vbs` → sağ tık → *Kısayol oluştur* → kısayolu masaüstüne taşı.

### Nasıl çalışıyor?

| Dosya | Görev |
|---|---|
| `server.py` | Yerel HTTP sunucusu. `/api/resolve?u=<sayfa>` resmî yayın sayfasından taze `.m3u8` çıkarır, `/proxy?u=<adres>` akışı CORS'a takılmadan aktarır ve m3u8 içindeki adresleri yeniden yazar. |
| `renderer/index.html` | Arayüz iskeleti |
| `renderer/app.js` | Liste, arama, favoriler, oynatıcı, çoklu ekran (`hls.js`) |
| `renderer/channels.js` | Kanal listesi (UMAY Multi TV + iptv-org Türkiye + resmî web yayınları) |
| `UMAY-TV.vbs` | Sessiz başlatıcı |
| `main.js`, `preload.js` | Alternatif Electron sürümü (Electron kuruluysa `npx electron .`) |

## Kanal kaynakları

- UMAY Multi TV mobil uygulamasının `channels.m3u` listesi (120 kanal)
- [iptv-org](https://github.com/iptv-org/iptv) Türkiye listesi (açık kaynak topluluk indeksi)
- Resmî ücretsiz web yayınları (şu an DMAX) — sayfa üzerinden canlı adres çözülür

> Ücretli platform kanalları (Discovery, TLC, ID, Digiturk/D-Smart kanalları, sinema paketleri) **dahil değildir** ve bu projede bilinçli olarak yayınlanmaz; bunların ücretsiz dağıtımı yasal değildir. Yasal ücretsiz alternatifler: TRT İzle, tabii (ücretsiz katman), puhutv, kanal web siteleri.

## Uyarı

Yayın adresleri üçüncü taraflara aittir ve zamanla değişebilir. Proje kâr amacı gütmez; kanalların hakları yayıncı kuruluşlara aittir.

## Lisans

MIT
