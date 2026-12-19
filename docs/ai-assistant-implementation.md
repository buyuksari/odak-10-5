# F3.02 — Odak Asistanı yerel uygulaması

**Dal** `codex/faz-3` · **Başlangıç** `v2.0.0-local` · **Tarih** 11 Aralık 2026

## Nasıl çalışıyor?

1. Ziyaretçi sohbet yöntemini seçer. Yerel test penceresi taklit sağlayıcıyı açıkça adlandırır. Klasik form bağımsız çalışır.
2. Sunucu aynı kökeni, kısa mesajı, tanınan taslak alanlarını ve dağıtık kotayı kontrol eder. Yerel filtre Türkçe mesajı sınırlı rezervasyon sözlüğüyle süzer ve yalnız bu çıktıyı sağlayıcı arayüzüne verir.
3. Sağlayıcı niyeti ve değişen alanları döndürür. Şema dışında değerler reddedilir. Geçerli taslağın önceki alanları korunur. Son açıklama konusu `pending` olarak taşınır. Sunucu başlangıç ile süreyi İstanbul saatinde doğrular, bitişi hesaplar ve son değişiklikleri işaretler.
4. Sunucu yalnız mevcut `GET /api/areas` ve `POST /api/availability` işlemleriyle güncel envanter ve zamanı kontrol eder. En fazla üç alternatif, ayrı ayrı doğrulanır. Yanıt kontrol anını gösterir. PostgreSQL’de rezervasyon kaydı ancak klasik formun mevcut akışı işletildiğinde oluşabilir.
5. **Klasik forma aktar** seçildiğinde kullanıcı önce planını görür. Katılımcı ve iletişim alanları, yer tutma ve son onay mevcut akıştadır. İsimsiz sohbet motoru bu adımlara erişmez.

Dağıtık sayaç PostgreSQL’de bir transaction içinde IP, sohbet ve proje kapsamlarında istek ve token bütçesini ayırır. Gerçek adaptör 8 saniyelik zaman aşımı, katı JSON şeması ve 300 çıktı tokeni üst sınırı kullanır. Tahmini giriş ve çıktı bütçesi çağrı öncesi ihtiyatlı ayrılır. Başarısız çağrılar ayrılan kotayı geri kazanmaz. Sağlayıcı 429 döndürürse o süreçte 30 saniyelik bekleme uygulanır, proje kotası bütün süreçlerde ortak kalır. Yerel taklit sağlayıcı Netlify bağdaştırıcısı üzerinden açılmaz. Gerçek Groq anahtarı veya pilot onayı yokken bağlantı kapalıdır. [Groq yapılandırılmış çıktı](https://console.groq.com/docs/structured-outputs)

## Değişen dosyalar

| Dosya | Görevi |
| --- | --- |
| `backend/assistant.mjs` | Aynı kökenli durum ve sohbet uç noktaları, dağıtık kota, salt okunur rezervasyon API geçidi |
| `backend/assistant-plan.mjs` | Şema, taslak değişiklikleri, İstanbul saati, kat ve süre kuralları, yanıt ve alternatifler |
| `backend/assistant-provider.mjs` | Mesaj filtresi, taklit sağlayıcı ve Groq HTTPS bağdaştırıcısı |
| `database/migrations/010_assistant_quota.sql` | Asistan için atomik kota ve sınırlı DB rolü |
| `backend/local.mjs`, `backend/preview.mjs`, `backend/demo.mjs` | Yerel sunucu ve demo girişleri |
| `netlify/functions/assistant.mjs` | Varsayılanı kapalı olan Netlify Functions bağdaştırıcısı |
| `rezervasyon.html`, `css/rezervasyon.css`, `js/reservation-chat.js`, `js/reservation-live.js` | Sohbet, güncel taslak ve klasik forma aktarım |
| `.env.example`, `package.json`, `database/tests/assistant.test.mjs` | Gizli değer içermeyen ayarlar ve yeniden çalıştırılabilir testler |

## Gizlilik ve güvenlik

- Ad, soyad, telefon ve e-posta klasik formda toplanır. Sohbet alanı bunları istemez. E-posta, telefon ve kişisel veri sinyalleri sağlayıcı çağrısından önce engellenir. Ham mesaj veya önceki ham turlar sağlayıcıya aktarılmaz. Yerel sözlük, yazım çeşitliliğinin bir bölümünü kesebilir ve **kesin anonimlik garantisi sağlamaz**. Pilot yalnız sentetik içerikle yapılır.
- Sohbet sekme belleğinde tutulur. Yeni sohbet, temizleme veya 20 dakika boşta kalma taslağı siler. Sayfa yenilendiğinde sohbet geri yüklenmez. Geçici bağlantı kaybında aynı sayfada son taslak korunur. Ekrandaki mesajlar düz metin olarak oluşturulur.
- Uygulama modelin sistem, veritabanı, yönetici, rezervasyon yazma veya genel HTTP araçlarına erişimine izin vermez. Bilinmeyen çıktı eylemleri şemadan geçemez. Netlify’da açılış hem pilot hem ayrı yayın onayı değişkenine bağlıdır. Bu değişkenler canlıda ayarlanmamıştır.

## Test ve ekran görüntüleri

`npm run test:assistant`, F3.01’deki 32 senaryodan seçilen Türkçe akışları ve teknik sınırları dört test grubu altında kapsar. Testler iki PostgreSQL bağlantısında ortak kotayı, gerçek uygunluk API’sini, sohbet sırasında rezervasyon oluşmadığını, 320, 390, 768 ve 1440 px yerleşimini, Shift+Enter/Enter kullanımını ve klasik forma aktarımda odağı sınar. Sağlayıcı taklitleri ayrıca bağlantı kaybı, 429, bozuk JSON, kapalı pilot ve yetkisiz işlem önerilerini kapsar. `npm run test:sync` ile mevcut ziyaretçi ve yönetim senkronizasyonu yeniden doğrulandı.

[Masaüstü](f302/asistan-1440.png) · [Mobil](f302/asistan-390.png)

Bu paket gerçek modelin Türkçe anlama kalitesini veya sağlayıcı gecikmesini ölçmez. Test ortamındaki PostgreSQL uygunluk sonucu gerçektir ve sentetik envantere aittir.

## Yerel çalışma ve onay sonrası pilot

- **Taklit demo.** Windows PowerShell’de `$env:ODAK_AI_MODE='mock'; npm run demo`. Farklı bir port için `ODAK_DEMO_PORT` ayarlanabilir. Konsol yönetim ekranı için o oturuma özel sentetik parolayı gösterir. Açılan rezervasyon ekranında “Odak Asistanı ile rezervasyon” seçilir.
- **Gerçek pilot, ayrı onaydan sonra.** Yetkili yetişkin hesap sahibi Groq Free koşullarını, güncel kotayı ve ZDR ayarını kontrol eder. Kayıt/doğrulama ve proje için dar kapsamlı anahtar oluşturma adımları yalnız hesap sahibinin onayından sonra yapılır. Kart veya ücretli yükseltme gerekirse işlem durdurulur. [Veri kontrolleri](https://console.groq.com/docs/your-data) · [Hizmet koşulları](https://console.groq.com/docs/legal/services-agreement)
- Anahtarı sohbet veya komut geçmişine yapıştırmadan, Git’in yok saydığı yerel `.env` dosyasını güvenli bir düzenleyicide kullan. `ODAK_AI_MODE=groq`, `ODAK_AI_PILOT=true` ve `ODAK_GROQ_API_KEY` değerlerini yalnız izinli yerel ortamda tanımla. `node --env-file=.env backend/demo.mjs` yerel pilot için bu dosyayı yükler. `ODAK_AI_PUBLIC_APPROVED` bu aşamada kapalı kalır. Olası sızıntıda anahtarı iptal edip döndür.
- 32 kabul senaryosunu en az üç bağımsız tur setinde sentetik girdilerle çalıştır. Niyet ve taslak doğruluğu, yazım hatalarına dayanıklılık, gereksiz soru, değişen tercihler, ilk yanıt ve uçtan uca p50/p95 süreleri, eksik/bozuk çıktı, token kullanımı ve çakışan istekler ayrı ölçülür. Güvenlik ve kural vakaları tam geçmeli. İlk hedef normal senaryolarda en az %90 doğruluk ve p95 ≤ 5 sn. [Kabul senaryoları](ai-assistant-architecture.md)
- Yayın kararı için öğrenci kitlesi ve yaş koşulları, sözleşme, veri aktarımı/ZDR, gerçek Netlify HTTPS, dağıtık istek tüketimi, Türkçe kalitesi, sağlayıcı değişimi ve maliyet ayrıca doğrulanır. Modelin kısa çıktı sınırı bazı turları kesebilir, kesilen çıktı kullanıcı taslağını değiştirmez. Süreye ve kotaya göre manuel form her zaman erişilebilir kalır.
