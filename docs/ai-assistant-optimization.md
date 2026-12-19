# F3.02.2 — Odak Asistanı konuşma kalitesi

**Ortam** Kapalı, sentetik yerel pilot · `codex/faz-3` · 14 Aralık 2026

## Başlangıç ve kök neden

İlk geniş şemada model, niyetin yanı sıra sekiz taslak alanını, temizlenecek değerleri ve belirsizlik bayraklarını birlikte üretmek zorundaydı. İlk tam koşu 11/27 gerçek model senaryosu ile %40,7’de kaldı. Tarayıcıya aktarılabilecek tamamlanmış taslak oluşmadı. [F3.02.1 raporu](ai-assistant-pilot.md)

Eski sürümde sentetik bir teşhis koşusunda ham yapılandırılmış çıktı, `readModel` sonucuyla karşılaştırıldı. 3’te `area: "oda"` ve `environment: "quiet"` geldi. Sunucu alan kodu sözleşmesi nedeniyle çıktıyı reddetti. 19’da doğru kişi, süre ve saat değerlerinin yanında `area: "kafe"` geldi ve sunucu izinli kod olan `zemin` yerine bu etiketi almadı. 13’te `party: 2`, `later: true` ve geri dönen tarih/saat/kişi değerlerini tekrar geçersiz kılan bayraklar geldi. Şema denetimi bu yapıyı kabul etti. Hata, yapısal denetimin ötesinde anlam ve çelişki yönetimindeydi. 5’in tekrarında sağlayıcı çıktı hatası döndüğü için karşılaştırılabilir bir ham nesne oluşmadı.

| Vaka | Sınıf | Bulgular |
| --- | --- | --- |
| 1 | JSON şeması, sistem talimatları | Aşamalı katılım için çok alanlı çıktı reddedildi. İlk koşunun ham çıktısı saklanmamıştı. |
| 2 | JSON şeması | İlk teşhiste Groq `json_validate_failed` döndürdü. Sonraki F3.02.1 tam koşusunda vaka geçti. |
| 3 | Sunucu doğrulaması, iş kuralı | Ham teşhiste alan adı kod yerine gönderildi. Dört kişi bilgisi anlaşılmıştı, sessiz kat kuralı güvenli tarafta kaldı. |
| 5 | Tarih ve saat, sistem talimatları | Bitişin ertesi güne taşınması ve tarih sorusu tutarlı değildi. |
| 7 | Konuşma bağlamı, JSON şeması | Alan değişikliğinin taşınması doğrulama hatasında durdu. Hangi alan değerinin reddedildiği ilk koşuda ölçülmedi. |
| 11 | Türkçe yorum, tarih ve saat | Saat dilimi belirtilmemesine rağmen 15.00 seçildi. |
| 13 | Kişi sayısı, bağlam, sistem talimatları | ”İki arkadaşımla” toplam iki kişi ve sonradan katılım olarak yorumlandı. Kesin değerlerle belirsizlik bayrakları çelişti. |
| 14, 17 | Türkçe yorum, konuşma niyeti | Bilgi sorusuna plan doldurma yanıtı verildi veya bireysel grup masası isteği eksik kaldı. |
| 16 | JSON şeması, iş kuralı | 4,5 saatlik istek anlamlı bir üst sınır yanıtına dönüşmedi. İlk reddedilen ham alan kayıtta yoktu. |
| 18, 20 | JSON şeması, iş kuralı | Kapasiteyi aşan istek ilgili kapasite mesajı yerine çıktı hatası aldı. İlk reddedilen ham alan kayıtta yoktu. |
| 19 | Sunucu doğrulaması | Ham teşhiste sayı, süre ve zaman doğruydu. Alan etiketi izinli kimlik değildi. |
| 22 | Tarih ve saat | İkinci zamanın ertesi gün bitişi olduğu ve sürenin üç saat olduğu tutarlı çözülemedi. |
| 25, 28 | Sistem talimatları, JSON şeması | Günlük tekrar ve fiyat sorularında geçerli işlem sınıfı üretilemedi. İlk ham çıktı saklanmamıştı. |
| 26 | Klasik form aktarımı, ön koşulda eksik taslak | Gerçek Groq tarayıcı koşusunda tam taslak oluşmadı. Yerel aktarım bileşeni regresyonda geçti. Arızayı frontend hatası olarak doğrulayan kanıt yok. |
| 32 | JSON şeması | Geçerli sessiz kat planı sunucuya ulaşmadı. İlk reddedilen ham alan kayıtta yoktu. |

## Değişiklikler

`backend/assistant-provider.mjs` modelden yalnız `intent` ve `area` alanlarını ister. İki alan da kapalı bir seçenek listesiyle doğrulanır. Sağlayıcıya süzülmüş mesaj, önceki alan kodu ve bekleyen soru kategorisi gönderilir. Önceki planın tarihi, saati, kişi bilgileri ve iletişim verileri bunun dışında kalır.

`backend/assistant-evidence.mjs` açık metinden takvim, süre ve kişi ilişkisini çözer. Sayının başvuranı içerip içermediği birlikte gelme ekinden ve kişi ifadesinden anlaşılır. “Daha” veya “ekle” bir artış işlemi yapar, bunun için bilinen kişi sayısı gerekir. Düzeltme ve sonradan katılım ayrı durumlardır. Tarih, saat parçası, aralık, üst sınır ve kapasite mevcut backend ile doğrulanır. Bilinmeyen bir değer eski taslağı kendiliğinden silmez. Sunucu değişikliğin gerektirdiği uygunluğu tekrar sorgular.

Geçersiz şemada ek model çağrısı yoktur. Başarısız çıktı atılır ve yalnız açıkça çözülebilen rezervasyon verisi işlenir. Arayüz bu yolu açıkça bildirir. Ağ hatası ve kota aşımı halinde mevcut yedek akış ve klasik form korunur. Yazma işlemi, yer tutma ve yönetici API’si asistanın erişim alanı dışında kalır.

## Karşılaştırma yöntemi

Groq’un ücretsiz limit tablosu GPT-OSS 20B ve GPT-OSS 120B için model başına dakikada 30 istek ve 8.000 token, günde 1.000 istek ve 200.000 token gösteriyor. İki model katı yapılandırılmış çıktıyı destekliyor. 120B daha büyük bir karşılaştırma adayıdır. Genel çok dilli ölçümler bu projenin Türkçe başarısını tek başına kanıtlamaz. Qwen 3.8 27B de katı şema destekleyen ücretsiz adaydır, bu çalışmada gerçek karşılaştırmaya dahil edilmedi. [Groq kotaları](https://console.groq.com/docs/rate-limits) · [Katı JSON desteği](https://console.groq.com/docs/structured-outputs) · [120B model kartı](https://console.groq.com/docs/model/openai/gpt-oss-120b)

Aynı testler, aynı backend kuralları ve aynı sentetik PostgreSQL envanteri kullanıldı. Her modelin demo veritabanı ayrıydı. Program model başına dakikada en çok iki çağrı yaptı. Eski 32 vaka ayrı, yeni altı ifade ayrı sayılır. Kişisel veri engeli, kontrollü kota/çıktı hatası ve eski yanıt senaryoları canlı model doğruluğundan ayrılır. Başarı, geçerli taslak ve beklenen davranış üzerinden ölçülür. Türkçe ifade çeşitliliği için altı yeni vaka aynı yöntemle kullanılır.

## Ölçülen sonuçlar

| Ölçüt | Başlangıç 20B | Optimize 20B | Optimize 120B |
| --- | ---: | ---: | ---: |
| Gerçek Groq ile 27 ortak metin vakası | 11/27 (%40,7) | 26/27 (%96,3) | 25/27 (%92,6) |
| 32 vakanın tamamı, tarayıcı ve güvenlik kontrolleri dahil | — | 31/32 (%96,9) | 30/32 (%93,8) |
| Yeni Türkçe ifadeler | — | 6/6 | 6/6 |
| Ortak metin vakalarında ortalama / en uzun HTTP yanıtı | 889 / 1.484 ms | 776 / 1.518 ms | 864 / 1.786 ms |
| Gerçek model yanıtından klasik forma aktarım | Geçmedi | Geçti, 1.005 ms | Geçti, 939 ms |
| Yapılandırılmış sınıflandırması kabul edilen sağlayıcı çağrıları | — | 33/34 | 34/34 |
| Karşılaştırma çağrıları ve bildirilen tokenler | 27 / 25.061 | 34 / 13.166 | 34 / 13.629 |

Başlangıç satırındaki token hesabı yalnız eski 27 metin çağrısına dayanır. Yeni iki sütunun tokenleri 27 ortak metin vakası, altı yeni vaka ve bir gerçek tarayıcı çağrısını kapsar. 20B’de 10.513 giriş ve 2.653 çıkış, 120B’de 10.827 giriş ve 2.802 çıkış tokeni bildirildi. 20B’nin ek 37. vakasında Groq 400 döndürdü ve kullanım bilgisi bildirmedi. Açık “yarın” bilgisi yerelde işlendi, belirsiz saat için soru soruldu. Bu vaka bütünleşik davranışta geçti ve geçerli model sınıflandırması sayılmadı. 120B’nin ek ifadelerdeki en uzun ölçümü 3.245 ms oldu. Gerçek sağlayıcı 429 görülmedi.

20B’nin karşılaştırma koşusunda 17. vaka, “yalnız çalışabilir miyim” ifadesinin kişi sayısını dolduramaması nedeniyle kaldı. 120B aynı vakaya ek olarak 9’da tarih değiştirme isteğini kapsam dışı sınıflandırdı. Filtreye ortak çalışma fiilinin çekimli biçimleri eklendi ve açık tarih düzenleme işleminin model niyetiyle silinmesi önlendi. Son sürümde bu iki vaka ve üç ek ifade hedefli olarak tekrar sınandı. Son düzeltmeler için yapılan hedefli koşu, tablodaki tam koşularla birleştirilerek yeni bir 32/32 iddiasına dönüştürülmedi.

8803’teki son sürümün hedefli gerçek model koşusunda **9, 17, 33, 35 ve 37’nin tamamı geçti**. Beş sohbet isteğinin ortalaması 741 ms, en uzunu 1.098 ms idi. Gerçek modelden klasik forma aktarım 1.075 ms’de yeniden geçti. Aynı tarayıcı koşusunda 29, 30 ve 31 numaralı yerel kontroller de geçti ve yazma isteği görülmedi. Son koşunun altı gerçek sağlayıcı çağrısı 1.902 giriş ve 537 çıkış olmak üzere **2.439 token** bildirdi.

## Seçim ve yayın sınırı

**Yerel pilot önerisi GPT-OSS 20B.** 20B aynı ortak vakalarda bir ek doğru sonuç ve daha düşük ortalama gecikme verdi. Toplam bildirilen tokeni de biraz daha azdı. 120B sağlayıcı şeması açısından bu koşuda daha tutarlı çalıştı. Bu fark, görev başarısındaki ve gecikmedeki farkı telafi etmedi. Tarayıcı aktarımı iki modelde de gerçek Groq yanıtıyla doğrulandı.

Kapasite, süre, sessiz kat, aynı gün tekrarı ve yetkisiz işlem için çalıştırılan kritik kontroller geçti. Sohbet ve forma aktarım sırasında yazma isteği oluşmadı. Uygunluğu dolu sentetik grup masalarıyla ve veritabanından doğrulanan alternatiflerle sınadım. `npm run test:assistant` beş grubu, `npm run test:sync` PostgreSQL çakışma ve yönetici senkronizasyonunu geçti.

Ölçülen sonuç sentetik vaka setine aittir. Serbest Türkçenin tamamı, nadir çekimler, karmaşık katılımcı planları ve sağlayıcının ilerideki davranışı bu orandan çıkarılamaz. Sözlük filtresi kesin anonimlik sağlamaz. Yayın öncesinde veri aktarımı, sağlayıcı koşulları, öğrenci kitlesi ve üretim kotası ayrıca değerlendirilir. Gönderim, otomatik ücretli geçiş ve kamuya açık yapay zekâ erişimi kapalı kaldı.

[Ana sayfa](http://127.0.0.1:8803/) · [Rezervasyon](http://127.0.0.1:8803/rezervasyon.html) · [Yönetim](http://127.0.0.1:8803/admin/)
