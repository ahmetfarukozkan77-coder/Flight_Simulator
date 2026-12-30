# Three Rivers Flight Sim

Tarayıcıda çalışan uçuş simülatörü: Cessna 172P, Cessna 182S, Boeing 737-800 ve F-16C. Gerçek uçuş fiziği, canlı hava durumu, Xbox kolu desteği.

*A flight simulator that runs in your browser. English summary is at the bottom.*

## Oynamak için

**https://ahmetfarukozkan77-coder.github.io/Flight_Simulator/** adresini aç. Bir şey kurmak gerekmez. Bilgisayarda Chrome veya Edge önerilir.

İlk açılış oyunu indirdiği için biraz sürebilir.

### Telefonda

1. iPhone'da linki **Safari** ile aç. **Paylaş** düğmesine, sonra **Ana Ekrana Ekle**'ye bas. (Paylaş görünmüyorsa önce adres çubuğunun yanındaki üç noktaya dokun.) Android'de Chrome menüsünden **Ana ekrana ekle**'yi seç.
2. Ana ekrandaki **Flight Sim** simgesinden aç ve telefonu yan çevir.
3. Hareket sensörü izni sorulursa **İzin Ver** de.

Telefonu eğerek uçarsın. Solda gaz kolu, park freni ve fren, altta dümen, sağda kamera, flap ve trim var. Boeing ve F-16'da iniş takımı ve hız freni de çıkar. **Center** düğmesi, telefonu o an tuttuğun açıyı düz uçuş kabul eder. İstersen **Settings > Steering > Touch stick** ile ekrandaki kolu kullan.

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
- İnternetten yalnızca harita, yükseklik, kıyı, yol ve hava durumu verisi alır (Google/Cesium, USGS, AWS, EOX, OpenFreeMap, NOAA/NWS).
- Ayarlar tarayıcında, indirilen yedek harita parçaları `onbellek` klasöründe durur. İkisi de silinebilir.

Gerçek uçuş eğitiminin yerine geçmez.

## Klasörler

- `oyun`: çalışan sürüm
- `kaynak`: kodun tamamı, uçuş modelleri ve model dönüştürme betikleri. Derlemek için: `cd kaynak && npm ci && npx vite build`

## Lisans

GPL 2.0 veya sonrası, bkz. [LICENSE](LICENSE). Başkalarının modelleri, sesleri ve kütüphaneleri: [THIRD_PARTY.md](THIRD_PARTY.md)

---

## English

**Play in your browser:** https://ahmetfarukozkan77-coder.github.io/Flight_Simulator/ (nothing to install; on a phone, add it to your Home Screen and fly by tilting)

To run it locally instead:

1. Install Node.js (LTS) from https://nodejs.org.
2. **Code > Download ZIP**, then extract the ZIP.
3. Double-click **Start Flight Sim** (Mac or Linux: run `node server.mjs`). The game opens in your browser.

It works without any key. For Google 3D cities, create your own free token at https://ion.cesium.com and paste it in **Settings > Map**. The token stays in your browser. Never post it here, this repository is public.

No accounts, ads or tracking. The local server only listens on `127.0.0.1`.
