# F3.02.3 — Hibrit rezervasyon asistanı

**Dal** `codex/faz-3` · **Model** Groq `openai/gpt-oss-20b` · **Ortam** Kapalı yerel pilot

## Mimari

Önceki akış geçerli her mesajı Groq’a yolluyor ve Groq’a geçmeyen taslak alanlarını da içeren bir nesneye en az 1.500 token ayırıyordu. Üçüncü mesaj aynı dakikanın 4.500 token bütçesine takılabiliyordu. Belirsiz mesajlar bile önce bir model çağrısı tüketiyordu.

Yeni akış, kesin alan, tarih, saat, süre, kişi sayısı ve basit onayları yerelde işler. `bahçe4` bir bahçe tercihi ve teyit bekleyen 4 sayısı üretir. Teyit öncesinde dört kişi üzerinden uygunluk aranmaz. Yazım hatalı, bağlama bağlı ve doluluk alternatifi isteyen ifadeler GPT-OSS 20B’ye gider. Model kısa bir doğal soru, alan ve sonradan katılım işareti önerebilir. Model metni soru biçimi ve içerik denetiminden geçer. Alan gerekçesi ile uygunluk bilgisi mevcut envanter ve sunucu doğrulamasından gelir.

Mesaj normalizasyonu ile kişisel veri kontrolü ayrı. Sözlükte olmayan kelimeler mesajdan düşürülmüyor. Güvenli yakınlıkla açıklanabilen yazım hataları, örneğin `tke` ve `gekecek`, orijinal biçimiyle model girdisinde kalıyor. Kişisel veri sinyali veya güvenle sınıflandırılamayan ifade varsa kullanıcıdan yeniden yazması isteniyor. Bu koruma serbest metindeki bütün adları veya hassas verileri kesin olarak tespit edemez. Pilot yalnız sentetik bilgi içindir.

## Kota ve hata yönetimi

| Kapsam | Yeni varsayılan |
| --- | --- |
| Yerel IP | Takvim dakikasında 18 sohbet mesajı |
| Yerel sohbet | Takvim dakikasında 12, UTC gününde 80 mesaj ve aynı oturumda tek etkin işlem |
| Dağıtık model bütçesi | Kayan 60 saniyede 8 çağrı ve 6.500 token, kayan 24 saatte 80 çağrı ve 120.000 token |
| Groq | Güncel yayımlanan Free sınırının altında yerel varsayılanlar. Hesabın kota yanıtı ayrıca uygulanır. |

Rezervasyon tahmini, gerçekten giden sistem talimatı, JSON şeması ve mesajların UTF-8 boyutu, küçük protokol payı ve 250 çıkış tokeni üst sınırından hesaplanır. Örneğin yazım hatalı pilot turunda **1.753** ön rezervasyon yapıldı ve bildirilen **578** token ile uzlaştırıldı. UTF-8 temelli ön rezervasyon kasıtlı olarak ihtiyatlıdır. Groq tüketimi bildirmezse sistem ön rezervasyonu korur. PostgreSQL belirli bir çağrının uzlaştırmasını yalnız bir kez yapar. Aynı anda gelen çağrılar bütçe ayırma sırasında atomik kontrol edilir.

Groq dakika, gün ve token nedenleri başlık ve hata sınıfından belirlenebiliyorsa ayrı mesajlanır. Tanınamayan 429 genel bir sağlayıcı kotası mesajına dönüşür. Bildirilen bekleme süresi PostgreSQL’de paylaşılır. Ağ hatası, sağlayıcı hizmet hatası ve yerel kota ayrı gösterilir. Kullanıcı mesajı hata halinde giriş alanında kalır. **Plan mesajı gönderildi.** yer tutucusu kaldırıldı ve otomatik tekrar eklenmedi.

Free model tablosunda yayımlanan GPT-OSS 20B sınırları 10 RPM, 100 RPD, 8.000 TPM ve 200.000 TPD. Hesap ve diğer istemciler kalan kotayı etkileyebilir. [Groq limitleri](https://console.groq.com/docs/rate-limits)

## Örnek görüşmeler

- Masaüstü, “önce tke olucam sonra arkadaşlarım gekecek” → Asistan ortak başlangıç ile bireysel kullanım seçeneklerini açıkladı. “Ortak başlangıç istiyorum” → “bahçe4” → “Evet” → “Yarın” → “15.00” → “iki saat”. Alan, tarih, saat, iki saat süre ve dört kişi, veritabanı sorgusundan sonra klasik forma doğru taşındı.
- Mobil, “iki arkadaşımla gelicem” → Taslak üç kişi olarak başladı. “bahçe4” ile dört kişi önerisi teyit edilene kadar taslağa kesin sayı yazılmadı. “Evet” → “Yarın” → “16.00” → “iki saat” ile tamamlanan taslak klasik forma doğru taşındı.

| Gerçek Groq destekli görüşme | Mesaj | API çağrısı | Bildirilen token | Sonuç |
| --- | ---: | ---: | ---: | --- |
| Masaüstü | 7 | 1 | 578 | Uygunluk ve forma aktarım geçti |
| Mobil | 6 | 1 | 566 | Uygunluk ve forma aktarım geçti |

Ekran görüntüleri [masaüstü](f3023/hibrit-masaustu.png) ve [mobil](f3023/hibrit-mobil.png) kapsamındadır. Modern Web Guidance erişilebilir hata bildirimleri ve giriş odağı için kullanıldı.

Son kabul denemesinde iki görüşme ve yedi ek ifade toplam **20 mesaj** üretti. **12 mesaj yerelde** işlendi ve **8 gerçek Groq çağrısı** yapıldı. Yedi çağrıda bildirilen toplam **3.926 token** vardı. “Ben önce tek başıma gelirim” turunda sağlayıcıdan doğrulanabilir sonuç ve kullanım sayısı gelmedi. Kişi sayısı yerelde korundu ve arayüz yerel işleme geçildiğini belirtti. Bu tur modelin doğal yanıt başarısı olarak sayılmadı. “Arkadaşlarım bir saat sonra gelecek” sonraki turda bağlamla birlikte anlaşıldı. “Sessiz olsun ama konuşmamız da gerekiyor” konuşmaya uygun alana yöneldi. “Yarın 2den 5e” saati belirsiz bıraktı. “Aslında bahçe değil içerisi olsun” alanı kafe olarak değiştirdi. “Bana uygun bi yer bulsana” için öneri veya planı netleştiren soru üretildi.

## Rezervasyon ve kapasite

Sohbet ve forma aktarım, iki gerçek Groq tarayıcı akışında yer tutma veya rezervasyon yazma isteği üretmedi. Ayrı izole PostgreSQL testinde ziyaretçi sohbetle sıfır model çağrısında tam bir plan oluşturdu. Klasik formda bilinçli olarak yer ayırdı, sentetik katılımcılarla talebi gönderdi ve yönetici bu talebi onayladı. Ayrı bir ziyaretçi aynı dolu zaman aralığında engellendi. Yönetici iptal edince kapasite yeniden kullanılabildi. Testte talep yönetime **10,64 sn**, yönetici onayı ziyaretçiye **0,85 sn** içinde yansıdı. Bunlar panelin sorgulama döngüsüne bağlı örnek ölçümlerdir.

Ek canlı pilot denemesinde beş sentetik tutma ile grup alanı dolduruldu. Groq destekli sohbet üç başka alanın uygunluğunu PostgreSQL’den doğruladı ve sentetik tutmalar serbest bırakıldı. Bu çağrı **545 token** bildirdi. Son kabul denemesinde bu vakayla birlikte **9 çağrıda en az 4.471 token** ölçüldü. Kullanım bilgisi gelmeyen bir çağrı toplamı belirsiz bırakıyor. Gerçek kabul koşusunda kota reddi görülmedi. Kota ve bağlantı hatalarının ayrıştırılması kontrollü testlerde sınandı.

F3.01 teknik matrisindeki 28 HTTP vakası aynı taslak ve davranış ölçütleriyle yerel sağlayıcı üzerinden geçti. 26 numaralı aktarım gerçek Groq ve Chrome ile, kalan 29–31 hata ve eski yanıt kontrolleri tarayıcı ile sağlayıcı taklitlerinde sınandı. Bu karma kabul yöntemi 32 senaryoyu kapsar. Sonuç tüm teknik vakaların Groq ile yeniden çalıştırıldığı anlamına gelmez.

## Günlük kapasite tahmini

Uygulamanın 80 model çağrısı/gün sınırı altında, görüşme başına bir çağrı ile teorik olarak yaklaşık **80**, iki çağrı ile **40** tamamlanabilir görüşme vardır. Bu, sırf model kullanan görüşmeler için yaklaşık bir üst bütçedir. Yalnız yerel girdilerle tamamlananlar Groq bütçesinden harcamaz. Varsayım, 24 saatlik pencerede başka tüketim olmaması, model çağrılarının başarısızlık veya yeniden deneme üretmemesi ve dakika/yerel sohbet limitlerinin darboğaz oluşturmamasıdır. Model hataları ve yarıda kalan görüşmeler de kota tüketir.

## Kalan noktalar

Sohbet deneyimi sonlu sentetik set ile denetlendi. İlk keşif koşusunda, sonradan katılım kararı açıkken kullanıcı başka bir saat yazdığında asistan ortak başlangıç kararını öne aldı. Saat belirsizliğini o turda ayrıca sormadı. Son kabul koşusunda saat vakası bağımsız bir görüşmede geçti. Açık sonradan katılım durumunda iki belirsizliği bir arada çözmek hâlâ iyileştirilebilir. Doğal Türkçe için yeni varyasyonlar ve erişilebilirlik için ekran okuyucu ile canlı oturumlar ayrıca değerlendirilmeli. Groq yanıtı bozuksa açık tanınan alanlar korunur ve arayüz yerel işleme geçtiğini belirtir. Oturumlar arasında ortak üretim kotası için tek kalıcı PostgreSQL envanteri gerekir. İzole yerel demo yeniden başlarken yeni bir veritabanı ile açılır, Groq hesabının kotası bundan bağımsız devam eder. Pilot yalnızca 127.0.0.1 üzerinden bu bilgisayarda çalışır.
