# F3.02.1 — Gerçek Groq pilotu

**Tarih** 14 Aralık 2026 · **Dal** `codex/faz-3` · **Model** `openai/gpt-oss-20b`

## Ortam

Groq anahtarı kullanıcı profilindeki proje dışı dosyadan yalnız Node sunucusuna yüklendi. Dosya adı `.gitignore` tarafından da kapsanıyor. Pilot yalnız loopback üzerinde çalışıyor. Yayın onayı kapalı kaldı. Anahtar PostgreSQL ve test alt süreçlerine aktarılmadı. Global ZDR etkinliği hesap sahibinin beyanına dayanıyor. Hesap ayarı bu oturumda sağlayıcı konsolundan bağımsız olarak doğrulanmadı.

Groq’un yayımladığı Free sınırı bu model için 30 RPM, 1.000 RPD, 8.000 TPM ve 200.000 TPD. Test düzeneği dakikada en çok iki normal sohbet isteği gönderir. Sunucuda mevcut 80 çağrı ve 120.000 ayrılmış token/gün ile 4.500 ayrılmış token/dakika sınırları korunur. Kişisel veri filtresi ve istemci hata senaryoları model kotasını tüketmeden çalışır. [Groq kota tablosu](https://console.groq.com/docs/rate-limits) · [Groq veri politikası](https://console.groq.com/docs/your-data)

## İlk teşhis ve düzeltmeler

1. İlk istek Groq’dan 400 aldı. Şemadaki açık tür tanımları eklendi ve modelden geçerli yanıt alındı.
2. Bazı geçerli Türkçe mesajlar yine 400 `json_validate_failed` üretti. Katı nesne ve veri tipi kısıtları korundu, isteğe bağlı metin etiketlerinin son kontrolü sunucuda yapılıyor. Niyet, bayrak ve temizlenecek alan adları sağlayıcı şemasında da sınırlı. Sunucu rezervasyon kurallarını yeniden doğruluyor. Kapsam dışı bir değer yer tutmaya veya yazma işlemine dönüşemez. [Groq yapılandırılmış çıktı](https://console.groq.com/docs/structured-outputs)
3. Niyet istemi, aynı cümledeki kesin ve belirsiz bilgileri ayrı işlemeyi, süreyi iş kuralından önce olduğu gibi çıkarmayı ve sohbet bağlamındaki son soruyu dikkate almayı açıkça tanımlıyor. Türkçe rezervasyon sözlüğüne genel zaman ve hizmet kelimeleri eklendi.
4. Telemetri yalnız sağlayıcı HTTP durumu, süre, toplam giriş/çıkış miktarı ve bitiş sınıfını kaydediyor. İstek gövdesi, yanıt gövdesi, profil yolu ve anahtar loglanmıyor. Test sonuç dosyaları Git tarafından yok sayılan `test-results/` altında.
5. Tam koşuda 12 saatlik belirsiz girdiler ve gece yarısı aralıklarında hatalar görüldü. Son sürümde `assistant-time.mjs` açık saat, gün bölümü ve zaman aralığını yerel olarak doğruluyor. Belirsiz saat ilişkin uygunluk sorgusu duruyor. Bu değişiklik tek bir örnek cümleye bağlı değildir.

## Ölçüm yöntemi

Pilot senaryoları [F3.01’deki 32 senaryoya](ai-assistant-architecture.md) bağlıdır. Göreli tarihler Türkiye saatinde test gününe uyarlanır. Geçmiş saatin gün içinde güvenilir şekilde geçmişte kalması için 15. senaryoda 00.00, 19 ve 32. senaryolarda uygunluk için ileri bir sentetik tarih kullanılır. 10. senaryo beş sentetik tutmayla dolu hale getirilen alanı sorgular. 11’den 12’ye aynı oturum ve taslak taşınır. 23 kişisel veri filtresi, 29 kota ekranı, 30 geçersiz çıktı ve 31 eski yanıt senaryoları için harici modele veri gönderilmez. 26’nın taslağı gerçek modelden gelir ve aktarım tarayıcıda sınanır.

## İlk tam model koşusu

Model çağrısı gereken 27 metin senaryosunun 11’i geçti (%40,7). Kişisel veri senaryosu 23 ek olarak yerelde geçti. Bu koşuda tarayıcı ilk aktarım denemesi, uygunluk yanıtı ekrana ulaşmadığı için zaman aşımına uğradı. Son tarayıcı koşusu ve seçili düzeltme testleri ayrı raporlanır.

- Geçen model senaryoları **2, 4, 6, 8, 9, 10, 12, 15, 21, 24, 27**.
- Beklenen taslaktan farklı geçerli yanıt dönen senaryolar **5, 11, 14, 17, 22**.
- Geçersiz çıktısı güvenli biçimde durdurulan senaryolar **1, 3, 7, 13, 16, 18, 19, 20, 25, 28, 32**.
- 27 model isteğinin geliştirme API’sinden ölçülen ortalaması **889 ms**, en uzunu **1.484 ms**. Başarılı ve reddedilen istekler dahildir.
- Aynı 27 çağrıdan Groq’un kullanım bilgisi döndürdüğü yanıtlar **20.884 giriş + 4.177 çıkış = 25.061 token** bildirdi. İki 400 yanıtında kullanım alanı yoktu.

### Gerçek konuşma örnekleri

- “İlk tek olucam ama ssonra arkadaşlarım da gelicek.” → Asistan ayrı başlangıç saati desteği olmadığını açıkladı ve ortak başlangıç veya bireysel çalışma seçeneğini sundu.
- “Bütün masalar doluysa başka ne yapabiliriz?” → “Bu plan için uygun yer bulunamadı. Aynı saat için aşağıdaki alanları kontrol ettim.” Sentetik dolu grup planı yerine bahçe, kafe ve toplantı odası veritabanından doğrulandı.
- “Yarın saat 3’te iki kişiyiz.” → İlk tam koşuda model 15.00’i doğrudan seçti. Bu, netleştirme gerektiren saat vakası olarak başarısız sayıldı.

## Son sürümde yeniden test ve karar

Dokuz başarısız model vakası 8800 portundaki son sürümde tekrar çalıştırıldı. **5 ve 11** geçerli saat taslağı üretti. **1, 3, 7, 19, 22 ve 32** doğrulama hatası verdi. **13** geçerli biçimde yanıt verdi ancak “iki arkadaşımla” ifadesini toplam iki kişi olarak işledi ve grup alanını doldurmadı. Bu örnekte doğru toplam üçtür. 5. vakada saat 23.00 ve süre 180 dakika doğru çıkarıldı, fakat takip sorusu tarihten önce alanı sordu. 11. vakada tarih ve kişi sayısı korundu, 03.00/15.00 belirsizliği için saat yeniden soruldu.

Gerçek Groq yanıtından tam plan üretip klasik forma aktarmayı sınayan **26** iki tarayıcı denemesinde de geçmedi. Sunucudan gelen iki yanıt 200’dü, ancak çalıştırılabilir tam taslak oluşmadı. Taklit sağlayıcı ve gerçek PostgreSQL ile mevcut aktarım bileşeni regresyonda geçti. **29, 30 ve 31** tarayıcıda kontrollü 429, geçersiz çıktı ve eski yanıtla geçti. Taklit hata sonuçları model başarı hesabına dahil edilmedi. Gerçek Groq 429 görülmedi.

32 senaryonun son gözlenen durumları birden çok koşudan birleştirildiğinde **17/32 (%53,1)** teknik kabul kontrolünü karşıladı. Bunun **13/27’si (%48,1)** API üzerinden gerçek modelle ölçülen metin senaryolarıdır. **23, 29, 30 ve 31** model dışı kontrollerdir. **26** başarısız tarayıcı aktarımıdır. Bu oran tek bir son sürüm koşusunu temsil etmez. İlk tam model koşusu için karşılaştırılabilir referans **%40,7**’dir. F3.01’deki %90 hedefi karşılanmadı.

Son yeniden test ve tarayıcı için **11 gerçek istek** kaydedildi. Kullanım bilgisi bulunan yanıtlarda **7.550 giriş + 1.424 çıkış = 8.974 token** bildirildi. Dokuz yeniden testin geliştirme API’sinden ölçülen ortalaması **821 ms**, en uzunu **1.272 ms** idi. İlk tam koşu ve son sürüm testleri birlikte **38 kayıtlı gerçek istek** ve kullanım bilgisi bildirilen yanıtlarda **34.035 token** içeriyor. Şema tanılama istekleri ve ara keşif koşuları bu toplama dahil değildir. Kullanım bilgisi olmayan sağlayıcı hatalarına token değeri atanmadı.

İlk bağlantı, şema tanılamaları ve ara koşular dahil çalışma boyunca **57 gerçek Groq çağrısı** yapıldı. Bildirilen kullanımdan toplanabilen alt sınır **44.663 token**. Bazı tanılama çağrıları ve hata yanıtlarında tam kullanım bilgisi kayda alınmadığı için bu sayı kesin hesap toplamı değildir.

`npm run test:assistant` dört yerel regresyon grubunu geçti. `npm run test:sync` PostgreSQL migration ve paralel çakışma kontrolleriyle birlikte ziyaretçi/yönetici senkronizasyonunu geçti. Son demo üzerinde ana sayfa, rezervasyon, yönetim ve Groq durum yolu 200 döndü. Ortam dosyası yolu 404 döndü. Pilot açık yayına hazır kabul edilmedi.

[Ana sayfa](http://127.0.0.1:8800/) · [Rezervasyon](http://127.0.0.1:8800/rezervasyon.html) · [Yönetim](http://127.0.0.1:8800/admin/)

## Kalan riskler

Sözlük filtresi kesin anonimlik sağlamaz. Nadir Türkçe sözcükler, yeni yazım biçimleri ve aynı kelimenin ad olarak kullanılması anlam kaybına veya maskeleme sınırlarına yol açabilir. Pilot yalnız sentetik veri içindir. Kota ve hız sonuçları bu oturuma aittir. Netlify dağıtımı, kamuya açık öğrenci kitlesi için hizmet koşulları, aktarım ve saklama koşulları, süreklilik ve bağımsız ZDR kanıtı açık yayın öncesi ayrıca değerlendirilmelidir. Klasik form, sağlayıcı kapalıyken bağımsız kullanılabilir.
