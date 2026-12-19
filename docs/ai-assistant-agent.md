# Odak Asistanı araç çağırma pilotu

14 Aralık 2026 · `codex/faz-3` · Değişiklik öncesi yerel kontrol noktası `1d346d0`.

## Uygulama

- `backend/assistant-agent.mjs` normal Türkçe yanıtı ve göreli tarih yorumunu GPT-OSS 20B’ye bırakır. Araçlar taslak günceller, uygunluğu kontrol eder ve az sayıda alternatif arar. Davranış sunucuda tanımlanır ve izinli araçların hiçbirinde yer tutma, rezervasyon veya yönetici işlemi bulunmaz.
- `backend/assistant.mjs` ve `assistant-provider.mjs` mevcut PostgreSQL kota rezervasyonunu her Groq çağrısına uygular ve sağlayıcının bildirdiği token tüketimiyle uzlaştırır. Araç argümanları sunucuda doğrulanır. Groq’un Structured Outputs özelliği aynı istekte araç çağrısıyla birleşmediği için araç şeması ve sonucun doğrulanması uygulamada kalır.
- Konuşma geçmişi ve son taslak, IP ile oturum kimliğine bağlı olarak süreç belleğinde tutulur. Son beş mesaj çifti saklanır ve 20 dakika kullanılmayan oturum temizlenir. Normal yazım hataları sözlükten geçirilmez. Açık iletişim ve kimlik biçimleri filtrelenir. Serbest metinde kişisel veri tespiti ve model çıktısı denetimi eksiksiz değildir. Pilot sentetik verilerle sınırlıdır.
- `js/reservation-chat.js` taslak düzenleme, hızlı başlangıç seçenekleri, klasik forma aktarım ve başarısız mesajı koruma akışını sunar. İşlem durumunun kaynakları klasik rezervasyon API’si, PostgreSQL ve yönetici panelidir.

## Son sürümdeki yerel kontroller

- Araç izin listesi, dört saat, sessiz kat, geçmiş tarih, gece yarısı, oturum ayrımı, taslak güncelleme, sentetik kişisel veri filtresi ve yanıltıcı onay mesajı yeniden üretimi için 4 test geçti.
- Rezervasyon kurallarının gerçek PostgreSQL, HTTP ve Chrome paketi geçti.
- İki bağımsız Chrome oturumundaki mevcut rezervasyon akışı geçti. Talebin yönetime yansıması 11,18 sn, onayın ziyaretçiye yansıması 0,22 sn, iptalin yansıması 11,64 sn sürdü. Veritabanında iptal ve işlem geçmişi doğrulandı. Bu süreler klasik akışa aittir.
- `git diff --check` temiz. Yerel Groq ortam dosyası Git kapsamında değil.

## Gerçek Groq ve Chrome

Kabul değerlendirmesinde doğru API yanıtı, doğru alan ve form aktarımı ayrı ayrı kontrol edildi. Doğal konuşma, doğru bağlam, güvenilir öneri ve kota nedeniyle kesilmeden tamamlama ayrıca değerlendirildi. Klasik form onay testi tek başına model görüşmesinin başarılı olduğunu göstermez.

Kaynak uygulamaları: Araç kapsamını dar tutma ve ihtiyaç hâlinde adım ekleme [Anthropic](https://www.anthropic.com/research/building-effective-agents); çağrı ve sonuç eşleştirme [OpenAI](https://developers.openai.com/api/docs/guides/function-calling), [Groq Tool Use](https://console.groq.com/docs/tool-use/overview), [Groq Structured Outputs](https://console.groq.com/docs/structured-outputs); konuşma ile işlem sonucunu ayrı puanlama [Anthropic Evals](https://www.anthropic.com/research/demystifying-evals-for-ai-agents); kullanıcıya düzeltme, çıkış ve yeniden deneme imkânı [Microsoft HAX](https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines/), [NNGroup](https://www.nngroup.com/articles/ai-chatbots-design-guidelines/).

320, 390, 768 ve 1440 px’de yatay taşma görülmedi. Sohbet açıldığında klasik adım göstergesi gizleniyor. [Masaüstü görünümü](assistant-agent/masaustu-arayuz.png) · [Mobil görünüm](assistant-agent/mobil-arayuz.png).

Model sözleşmesi tarih, saat ve süre değişikliklerinde kullanıcı mesajından bir alıntı ister. Sunucu bu alıntının konuşmada bulunduğunu ve söz konusu zaman alanıyla ilgili bir işaret taşıdığını kontrol eder. Böylece yalnızca katılımcı sayısı verildiğinde modelin kendi başına gün veya saat seçmesi taslağa yansımaz. Alıntının varlığı her göreli tarih yorumunun doğru olduğunu kanıtlamaz; formda kullanıcı kontrolü ve API’de kesin kurallar sürer.

Chrome’da 390 px genişlikte klavyeyle “Taslağı düzenle” odağı ve Shift+Enter satır ekleme geçti. Yaşam döngüsü testlerinin onay ve iptal ölçümü mevcut klasik akışı kapsar.

### Persona gözlemleri

| Persona ve hedef | Çağrı | Bildirilen token | Değerlendirme |
|---|---:|---:|---|
| Sınav, sessiz çalışma | 5 | 6.361 | Sessiz alan önerildi. Açık tarih ve saat tekrar teyit istendi; uygunluk ve aktarım tamamlanmadı. |
| Sonradan arkadaşları katılan öğrenci | 7 | 9.150 | Mesaj gizlilik filtresini geçti. “tke” bir yer adı gibi yorumlandı ve dakika bütçesi akışı kesti. |
| İlk ziyaret ve kahve | 3 | 4.102 | Uygunluk, form aktarımı ve test talebi teknik olarak ilerledi. Model menü ayrıntısı ve yerin hazır olduğu iddiası üretti; konuşma kabulü başarısız. |
| Bahçeden iç mekâna geçen ziyaretçi | 3 | 3.646 | Yerel dakika token bütçesi nedeniyle tercih değişikliği doğrulanamadı. |

Örneğin “önce tke olucam sonra arkadaşlarım gekecek” mesajına Groq “TKE’ye ne zaman gelmek istediğinizi…” diye yanıt verdi. Mesaj filtre tarafından değiştirilmedi. Hata gerçek modelin yorumundaydı. Dört tamamlanmış persona kaydında toplam 18 Groq çağrısı ve bildirilen 23.259 token ölçüldü. Bu, dört başarılı kullanıcı görüşmesi anlamına gelmez. `local_tokens_minute` yerel PostgreSQL bütçesinden geldi. Testte görülen kota engeli Groq 429 olarak kaydedilmedi.

Tek mesajla bütün bilgileri veren kullanıcı ayrıca öncelikli olarak yeniden denendi. Gerçek model 17.00 ve 120 dakikayı yanıtında doğru söyledi, ancak doğrulanmış taslağı tamamlayamadı ve bilgileri tekrar sordu. Bu görüşme 5 çağrı ve 6.443 bildirilen token kullandı. Beş sonuç kaydında toplam 23 çağrı ve 29.702 bildirilen token ölçüldü. Kesilen çalışmadaki sonlanmamış turlar ve önceki geliştirme denemeleri bu toplama dahil değil.

Yazım hatalı birden çok bilgi, gece çalışması, kalabalık toplantı, dolu alanda alternatif ve grup masası hakkında bilgi isteyen beş personanın son sürümde tam sonucu kaydedilemedi. Dakika bütçesi art arda devreye girdiği için pilotu durdurdum. Son sürümde Groq’dan başlayıp yönetici onayının ziyaretçi ekranında görülmesine kadar uzanan bir akış doğrulanmadı. Normal konuşma, güvenilir öneri ve kota kabulü açık kaldı. Kapalı Groq demosu 8808’de çalışıyor.
