# Three Rivers Flight Sim

Tarayıcıda çalışan uçuş simülatörü: Cessna 172P, Cessna 182S ve Boeing 737-800. Gerçek uçuş fiziği, canlı hava durumu, Xbox kolu desteği.

*A flight simulator that runs in your browser. English summary is at the bottom.*

## Oynamak için

**https://ahmetfarukozkan77-coder.github.io/Flight_Simulator/** adresini bilgisayarda Chrome veya Edge ile aç. Bir şey kurmak gerekmez. Telefonda oynanmaz.

İlk açılış oyunu indirdiği için biraz sürebilir.

### Kendi bilgisayarından çalıştırmak (isteğe bağlı)

1. https://nodejs.org adresinden Node.js'i (LTS) indir ve kur. Bir kez yapılır.
2. Bu sayfada yeşil **Code** düğmesine, sonra **Download ZIP**'e bas.
3. İnen ZIP'e sağ tıkla, **Tümünü ayıkla** de. ZIP'in içinden çalıştırma.
4. Klasörde **Start Flight Sim** dosyasına çift tıkla. Oyun tarayıcıda açılır.

Windows "bilgisayarınızı korudu" derse bu, dosya internetten indiği içindir. **Ek bilgi > Yine de çalıştır** ile açılır.

Mac'te: Terminal'de bu klasöre gel, `node server.mjs` yaz.

Oyunu kapatmak için siyah pencereyi kapat.

## Google 3B şehirler (isteğe bağlı)

Oyun anahtar olmadan da çalışır, ama binalar düz görünür. 3B şehirler için herkes **kendi** ücretsiz anahtarını alır. Adım adım anlatım: **[3B harita anahtarı nasıl alınır](https://ahmetfarukozkan77-coder.github.io/Flight_Simulator/oyun/anahtar.html)**

Kısaca:

1. https://ion.cesium.com adresinde ücretsiz hesap aç.
2. **Access Tokens** sayfasındaki anahtarı kopyala.
3. Oyunda **Settings > Map > Google 3D (Cesium ion)** kutusuna yapıştır.

Anahtar yalnızca kendi tarayıcında saklanır. Bu sayfaya, bir Issue'ya ya da bir dosyaya yazma: bu depo herkese açık.

## İlk uçuş

**Start flying** ile bir havaalanı seç. **P** park frenini bırakır, **Shift** gazı açar, 55 kt'ta **S** ile burnu kaldır. Bütün tuşlar ve Xbox kolu: [KILAVUZ.md](KILAVUZ.md)

Yavaş çalışırsa laptopu prize tak ve **Settings > Graphics quality > Low** seç.

## Güvenlik ve gizlilik

- Hesap, şifre ya da ödeme istemez. Reklam ve takip kodu yoktur.
- Kendi bilgisayarından çalıştırırsan, `server.mjs` yalnızca senin bilgisayarından erişilebilen küçük bir sunucudur (`127.0.0.1`). Dışarıdan bağlanılamaz.
- İnternetten yalnızca harita, yükseklik, kıyı ve hava durumu verisi alır (Google/Cesium, USGS, AWS, EOX, NOAA/NWS).
- Ayarlar tarayıcında, indirilen yedek harita parçaları `onbellek` klasöründe durur. İkisi de silinebilir.

Gerçek uçuş eğitiminin yerine geçmez.

## Klasörler

- `oyun`: çalışan sürüm
- `kaynak`: kodun tamamı, uçuş modelleri ve model dönüştürme betikleri. Derlemek için: `cd kaynak && npm ci && npx vite build`

## Lisans

GPL 2.0 veya sonrası, bkz. [LICENSE](LICENSE). Başkalarının modelleri, sesleri ve kütüphaneleri: [THIRD_PARTY.md](THIRD_PARTY.md)

---

## English

**Play in your browser:** https://ahmetfarukozkan77-coder.github.io/Flight_Simulator/ (computer only, Chrome or Edge, nothing to install)

To run it locally instead:

1. Install Node.js (LTS) from https://nodejs.org.
2. **Code > Download ZIP**, then extract the ZIP.
3. Double-click **Start Flight Sim** (Mac or Linux: run `node server.mjs`). The game opens in your browser.

It works without any key. For Google 3D cities, create your own free token at https://ion.cesium.com and paste it in **Settings > Map**. The token stays in your browser. Never post it here, this repository is public.

No accounts, ads or tracking. The local server only listens on `127.0.0.1`.
