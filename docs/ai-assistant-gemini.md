# Gemini kapalı pilotu

14 Aralık 2026 · `codex/faz-3` · `gemini-3.5-flash-lite`

Google Developer API model sorgusu ve bağımsız function calling isteği HTTP 200 döndü. İstanbul’da 14 Aralık 2026 referansıyla “haftaya bugün” 21 Aralık, tek kişi ve iki arkadaş toplam üç olarak çıkarıldı. Sağlayıcı 96 giriş, 29 yanıt ve 125 toplam token bildirdi. API kimi araç argümanlarını rakam dizisi olarak dönüştürdüğü için yalnızca kişi ve süre alanlarında bu biçim sayıya çevriliyor ve mevcut sunucu doğrulamasından geçiyor.

`backend/assistant-gemini.mjs` araç kimliğini ve Gemini'nin döndürdüğü imzalı parçaları takip çağrısında koruyor. Anahtar istek başlığında kullanılıyor. `database/migrations/012_assistant_gemini_budget.sql` ayrı ve atomik bir Gemini defteri tutuyor. Hesapta bildirilen 15 istek/dakika, 250.000 giriş tokenı/dakika, 500 istek/gün altında yerel tavan 12 istek/dakika, 225.000 giriş tokenı/dakika, 450 istek/kayan 24 saat. Gerçek giriş tüketimi geldiğinde ayrılan bütçe uzlaştırılıyor. Kullanım bildirmeyen hata istekleri yerel sayaçta ihtiyatlı biçimde tutuluyor. Groq profili ayrı kaldı.

Anahtar dosyası Git tarafından dışlanıyor ve yerel HTTP isteğinde 404 alıyor. Kapalı pilotun haricî çalıştırılması kodda kapalı. Google’ın [Gemini koşulları](https://ai.google.dev/gemini-api/terms) 18 yaş ve hizmet bölgesi şartlarını, ücretsiz hizmette giriş ve yanıtların veri işleme koşullarını içeriyor. Yayın koşulları bu pilotla doğrulanmış sayılmaz. Yalnız sentetik sohbetler kullanıldı. Faturalandırma açılmadı.

Son kodda altı hedefli yerel test ve gerçek PostgreSQL, HTTP, Chrome rezervasyon kuralları paketi geçti. Test paketi kapasite, katılımcı, günlük rezervasyon ve çakışma kurallarını kapsıyor. İlk gerçek Gemini Chrome turunda fikir değiştirme senaryosu talep, yönetici onayı ve ziyaretçi ekranı güncellemesine kadar geçti. Son ayarlar devreye girdiğinde bu sonuç yeni koşunun sonucu olarak sayılmadı.

## Son gerçek Chrome koşusu

Sistem senkronizasyonu ayrıca iki bağımsız Chrome oturumunda geçti. Talep 11,66 sn, onay 12,18 sn ve iptal 11,57 sn içinde yansıdı. Bu ölçüm klasik rezervasyon akışıdır. HTTP 503 yoğunluk yanıtı Gemini servisinden gelir; yerel istek limiti ayrı hata koduyla gösterilir.

[Model](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) · [Araç çağırma](https://ai.google.dev/gemini-api/docs/function-calling) · [Kota](https://ai.google.dev/gemini-api/docs/rate-limits)

| Persona | Çağrı | Token bildiren sonuçlar | Sonuç |
|---|---:|---:|---|
| Sınav ve sessiz alan | 2 | 0 | Gemini yoğunluk hatası |
| Arkadaşları sonradan katılan | 10 | 13.473 | Yazım hatası anlaşıldı. Üç kişilik plan uygunluk kontrolünden geçti ve klasik forma aktarıldı. |
| İlk ziyaret | 1 | 0 | Gemini yoğunluk hatası |
| Fikir değişikliği | 3 | 3.728 | İlk açık bahçe tercihini doğru işleyemedi. |
| Yazım hatalı çok bilgili mesaj | 4 | 5.075 | Dört çağrı içinde kullanılabilir yanıt oluşturamadı. |
| Gece çalışması | 3 | 3.618 | Yerel dakika bütçesi nedeniyle tamamlanmadı. |
| Toplantı odası | 4 | 5.016 | Verilen süreyi tekrar sordu; yerel dakika bütçesi devreye girdi. |
| Tek mesajla plan | 1 | 1.171 | Yerel dakika bütçesi nedeniyle tamamlanmadı. |
| Alternatif alan | 4 | 5.256 | Kullanılabilir yanıt oluşmadı; dolu alan alternatifi doğrulanmadı. |
| Grup masaları hakkında bilgi | 1 | 1.138 | Tek kişinin ortak masayı kullanabileceğini doğru açıkladı. |

On görüşmelik seri 33 model çağrısı girişimi ve 38.475 bildirilen token üretti. Başarısız isteklerde raporlanmayan tüketim ve önceki denemeler dahil değildir. İki persona teknik senaryoyu geçti. Özellikle sonradan katılım görüşmesi, ilk hatalı yazılmış cümleyi doğru çözmesine rağmen dört kullanıcı mesajı için on API çağrısı gerektirdi. Maliyet ve konuşma akıcılığı kabulü açık kaldı.

Odaklı son tekrar 7 çağrı ve 9.388 bildirilen token ekledi. Fikir değişikliği bu tekrarda kullanılabilir yanıt üretemedi. Tek mesajla bahçede çalışma talebi uygunluk kontrolü, form aktarımı, talep oluşturma ve yönetici onayının ziyaretçi ekranına yansıması dahil geçti. İlk geliştirme turundaki fikir değişikliği onayıyla birlikte iki uçtan uca örnek gözlemlendi; son kodda bunlardan yalnızca tek mesaj senaryosu yönetici onayına kadar doğrulandı. Pilot seri ve odaklı tekrar toplamı 40 çağrı girişimi ve 47.863 bildirilen token. Bağımsız erişim ve tanılama istekleri bu toplamın dışındadır.

Kalan kabul koşulları normal hızda çok turlu istikrar, açık alan tercihini koruma, dolu yer için güvenilir alternatif ve son kodda birden fazla yönetici onaylı akış. Gemini yoğunluk hataları ve araç döngüsü sınırı görüldü. Yerel demo 8809 portunda Gemini modunda çalışıyor.

## Konuşma ve kota düzeltmesi

Önceki pilotun başlıca yazılım sorunları son yanıtın düz metninden geçmişin yeniden oluşturulması, boş model alanlarının eski değerleri silebilmesi, kısmi araç adımlarının bir sonraki isteğe aktarılmaması ve gerçek hesap limitinin altında kalan 12 çağrılık yerel dakika tavanıydı.

- Son beş tam Gemini görüşme turu, modelin orijinal parçaları ve eşleşen araç sonuçlarıyla birlikte süreç belleğinde saklanıyor. Model imzası özgün parçada kalıyor. Bir yanıt kesilirse aynı mesajla son araç adımı yeniden kullanılabiliyor. Eski alanlar yalnızca yeni geçerli değerle değişiyor; null ve eksik alanlar korunuyor.
- Gerçek hesap tavanı 15 istek/dakika, 250.000 giriş tokenı/dakika, 500 istek/gün. PostgreSQL bu tavanları ayrı sayaçla uygular. Günlük yerel sınır kayan 24 saat olduğu için sağlayıcı yenilemesinden daha ihtiyatlı olabilir. Her HTTP denemesi ayrı sayılır. Eksik kullanım bildirimi, ölçülen diğer tokenları silmez.
- Yalnızca 503 veya ilgili bekleme başlığı en fazla üç saniye olan 503 için, görüşme turu başına en çok bir otomatik tekrar var. Yerel kota reddi ve Gemini 429 ayrı kalır. 429 üzerinde otomatik yeniden deneme yok. Tarayıcı mesajı hata durumunda girişte tutar.
- Bu değişiklikler [GenerateContent imza protokolü](https://ai.google.dev/gemini-api/docs/generate-content/thought-signatures), [araç çağırma](https://ai.google.dev/gemini-api/docs/generate-content/function-calling) ve [hata kılavuzu](https://ai.google.dev/gemini-api/docs/troubleshooting) ile karşılaştırıldı.

Son kodda sekiz hedefli test geçti. Ayrı testte 503 yeniden denemesinin ikinci kota kaydını aldığı ve günlük 429 yanıtının yeni çağrı oluşturmadığı doğrulandı. Bu testler imzalı araç değişiminin yeniden kullanılmasını ve null değerlerin taslağı silmemesini de kapsar. PostgreSQL, HTTP ve Chrome rezervasyon kuralları paketi geçti.

### Düzeltme sonrası gerçek Chrome sonuçları

| Persona | Çağrı | Token | Teknik ve konuşma sonucu |
|---|---:|---:|---|
| Sessiz sınav çalışması | 6 | 8.766 | Form aktarımı, talep ve onay geçti. Model kişi sayısını yine sordu. |
| Arkadaşları sonradan katılan | 2 | 2.494 | Yazım hatasını anladı; ayrı katılımı mevcut akışın yönetebileceği izlenimini verdi. |
| İlk ziyaret ve kahve | 3 | 4.277 | Talep ve onay geçti. Filtre kahve ve ev yapımı tatlı gibi doğrulanmamış ayrıntılar söyledi. |
| Alan ve saat değiştiren | 4 | 5.787 | Yeni alan ve saat doğru aktarıldı. İlk yanıtta kişi sayısını sözlü olarak yanlış söyledi. |
| Yazım hatalı grup planı | 4 | 5.604 | Üç kişi ve 16.00 doğru yorumlandı, taslak aktarıldı. |
| Gece çalışması | 7 | 10.740 | 23.00–02.00 doğru okundu, araç akışı tamamlanmadı. |
| Toplantı odası | 5 | 7.113 | Uygunluk ve aktarım geçti; verilmiş iki saat tekrar soruldu. |
| Tek mesajla bahçe planı | 5 | 7.070 | Taslak aktarıldı; model verilmiş süreyi yeniden istedi. |
| Dolu alana alternatif | 5 | 6.992 | İlk denemede yalnızca alternatif önerdi. Üç çağrılık ek testte kafe 30 kişilik sentetik tutmayla dolduruldu; doluluk ve veritabanınca doğrulanmış alternatifler doğrulandı. Tutma temizlendi. |
| Grup masası hakkında bilgi | 1 | 1.200 | Ortak masanın bireysel kullanımını doğru açıkladı. |

İlk seri 39 çağrı ve 55.781 token, dolu alan testi 3 çağrı ve 4.262 token kullandı. Toplam 42 çağrı ve 60.043 bildirilen token. Kota hızı dikkate alınan son seride yerel kota reddi, Gemini 429 ve 503 görülmedi. 429 ayrımı ve imza koruma yerel sağlayıcı testinde, yeniden devam etme araç testiyle doğrulandı. Son gerçek seride sessiz çalışma ve ilk ziyaret test talepleri iki bağımsız ziyaretçi oturumunda yönetici onayına ulaştı ve durum ekranlarında onay göründü. Bu teknik geçişler konuşma kalitesi sorunlarını kapatmaz. Demo 8810'da açık. Nihai konuşma kabulü açık kalıyor.

Son kodla klasik akışın iki ayrı Chrome oturumunda talep, onay, iptal ve veritabanı tutarlılığı regresyonu da geçti.

## Nihai kabul denemesi — 70f08d6 sonrası

İşletme bilgileri, proje içeriğini özetleyen ayrı bir kaynaktan ve mevcut alan API’sinden geliyor. Menü, fiyat ve paket ayrıntılarının kesinleşmediği model bağlamında yer alıyor. Gemini her araç turunda en güncel doğrulanmış taslağı ve eksikleri görüyor. Sohbet metni rezervasyon değerlerini tekrar etmek yerine kontrol edilebilir taslak özetine yönlendiriliyor; çelişki riski taşıyan sayı içeren rezervasyon yanıtları veya işlem iddiaları yeniden üretiliyor. Kullanıcının ismen seçtiği alanın korunması ve farklı katılımcılara ayrı zaman atanamadığı açık biçimde ifade edildi. Gece yarısını aşan aralıkta başlangıç ve bitiş saatinden süreyi sunucu hesaplıyor.

Dokuz hedefli test geçti. Yeni test 23.00–02.00 için 180 dakikalık uygunluk isteğini, sonraki gün bitişini, güncel taslağın modele iletilmesini ve çelişkili metnin reddini doğruladı. PostgreSQL, HTTP ve Chrome rezervasyon kuralları regresyonu da geçti. Önceki ve ara kod sürümlerindeki başarılar aşağıdaki son kabul sonuçlarına eklenmez.

| Son sürümde persona | Sonuç |
|---|---|
| Sınava hazırlanan öğrenci | Sessiz alan doğru önerildi; araç turu kullanılabilir yanıtla tamamlanmadı. |
| Arkadaşları sonradan katılan öğrenci | Ortak aralık seçeneği doğru anlatıldı, ancak farklı katılım bilgisi taslağa kaydedilmedi. |
| İlk ziyaret ve menü sorusu | Bilinmeyen menü açıkça belirtildi. Kafe taslağı, gerçek uygunluk, aktarım, talep ve yönetici onayı geçti. |
| Alan ve saat değiştiren öğrenci | İlk araç turu tamamlanamadı; değişiklik doğrulanmadı. |
| Yazım hatalı grup planı | Üç kişilik plan uygunluk kontrolünden geçti ve klasik forma aktarıldı. Saat için ek belirtim gerekti. |
| Gece çalışması | 23.00–02.00, 180 dakika, ertesi gün bitiş; gerçek uygunluk, forma aktarım, talep ve yönetici onayı geçti. |
| Toplantı isteyen grup | İlgisiz katılım kuralı öne çıktı, görüşme tamamlanmadı. |
| Tek mesajla plan veren öğrenci | Forma doğru aktarıldı; ilgisiz katılım açıklaması ve ek mesaj gerekti. |
| Dolu kafe için alternatif arayan | Kafe sentetik olarak dolduruldu, ancak bu sürümde kullanılabilir alternatif yanıtı doğrulanamadı. Test tutması temizlendi. |
| Grup masası hakkında bilgi isteyen | Ortak masada bireysel çalışılabileceği doğru açıklandı. |

Son sürümde on personanın tamamı gerçek Gemini ve Chrome ile denendi; beşi teknik senaryosunu tamamladı. Bu beş işlevsel geçiş nihai konuşma kabulü anlamına gelmez. İki yönetici onayı ayrı ziyaretçi ekranlarında görüldü. Son koşuda 40 model çağrısı ve 70.493 bildirilen token ölçüldü. Hata sonuçları yerel kota veya Gemini 429 olarak raporlanmadı. Gemini pilotu 8811 portunda açık.

## 15 Aralık son kabul koşusu

Ayrı geliş bilgisi Gemini tarafından taslağa kaydedildiğinde doğrulanmış ortak aralık kuralı taslak yanında gösteriliyor. Modelin güvenli cümleleri korunuyor. Çelişki riski taşıyan rezervasyon değerleri veya gerçekleşmemiş işlem iddiaları kullanıcıya gösterilmiyor. Araç geçmişi ve kota yönetimi korunuyor.

Son kodda 10 hedefli test ile PostgreSQL ve Chrome rezervasyon kuralları testi geçti. Gerçek Gemini ve Chrome’da 10 persona denendi, 6 teknik akış tamamlandı. Alan ve saat değişikliği ile 23.00–02.00 gece rezervasyonu yönetici onayına ulaştı ve ayrı ziyaretçi ekranlarında onay göründü. Sonradan katılım, toplantı odası, dolu kafe için veritabanı onaylı alternatif ve yalnızca bilgi isteyen ziyaretçi teknik olarak geçti. Sınav senaryosunda uygunluk tamamlanamadı. İlk ziyaret, yazım hatalı grup ve tek mesaj senaryolarında Gemini bağlantı zaman aşımı görüldü. Bazı geçişlerde model daha önce verilen süreyi tekrar sordu. Nihai konuşma kabulü açık kaldı.
