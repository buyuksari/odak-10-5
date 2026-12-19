# F2.07 — Güvenlik ve genel sistem denetimi

11 Aralık 2026 · `codex/faz-2` · Yerel PostgreSQL 17, HTTP ve Chrome. Test verileri sentetiktir. Faz 4 servisleri etkin değildir.

## Bulgular

| Öncelik | Gözlem ve neden | Düzeltme veya kalan işlem |
| --- | --- | --- |
| P0 | Yerel testlerde kritik veri ifşası veya sistemin tamamını durduran hata görülmedi. | Canlı kimlik, ağ ve dağıtım sınırları Faz 4’te sınanacak. |
| P1 · düzeltildi | Tutma ve yönetici giriş sınırları süreç belleğindeydi. Ayrı Function örnekleri aynı kotayı paylaşmıyordu. | `database/migrations/009_rate_limits.sql`, `backend/rate-limit.mjs` ve yerel/Netlify bağdaştırıcıları ortak PostgreSQL sayacı kullanıyor. İki bağlantının 10 isteğinden 6’sı kabul edildi, 4’ü 429 aldı. |
| P1 · yerelde düzeltildi | Ziyaretçi arayüzü HttpOnly çerez bekliyordu. Netlify rezervasyon bağdaştırıcısı yerel sunucunun kullandığı çerez dönüşümünü atlıyordu. | `backend/preview.mjs` ortak katmanı ve `netlify/functions/reservations.mjs` ile belirteç yanıt gövdesinden çıkarılıyor. Secure, HttpOnly, SameSite=Strict, kayıt kapsamı, aynı köken ve canlı yapılandırma eksikliğinde kapalı kalma bağdaştırıcı testinde doğrulandı. |
| P2 · açık | IP sınırı paylaşımlı ağlarda kullanıcıları birlikte etkiler ve çok kaynaklı spam’i tek başına engellemez. Genel 90/dk sınırı süreç içindedir. | Faz 4’te platform katmanı, anormal tutma oranları ve kapasite tüketimi birlikte izlenmeli. Gerekirse erişilebilir ek spam doğrulaması uygulanmalı. |
| P2 · açık | 12 saniyelik görünür sekme sorguları, özellikle birden fazla yönetici açıkken kredi ve DB tüketir. | Yayın öncesi gerçek trafik ve fatura ölçümünde aralığı, aktif yönetici sayısını ve geri çekilme stratejisini değerlendir. |
| P3 · düzeltildi | Yönetim sayfasında favicon tanımı olmadığı için Chrome varsayılan istekte 404 kaydetti. | `admin/index.html` mevcut faviconu kullanır. |
| P3 · düzeltildi | Eski yönetim testi artık toplantı odasına ait olan `T-01` kodunu yeniden kullanıyordu. | Test benzersiz sentetik kodla güncellendi. Ürün davranışı korunuyor. |

## Rezervasyon, yönetim ve iletişim sonuçları

- `npm run test:booking-rules`: Gerçek PostgreSQL, HTTP ve Chrome regresyonu geçti. Dört saat, sessiz katta tek katılımcı, bahçe 15, kafe 30, 5 × 6 ortak masa, 3 özel toplantı odası ve 55 sessiz masa denetlendi. Atama grubu bölmüyor. Çok katılımcılı giriş, e-posta ve Türkiye telefon normalizasyonu, mükerrer iletişim bilgileri, İstanbul takvim günü ve 00.00 sınırı, eş zamanlı kapasite, iptal ve süre dolumu ilgili katmanlarda sınandı.
- `npm run test:sync`: SQL migration, seed, rol erişimi ve gerçek paralel kilit testleri geçti. Bağımsız Chrome oturumlarında yeni talep **8,60 sn**, onay **2,92 sn**, iptal **11,08 sn** içinde diğer ekrana yansıdı. İptalden sonra kapasite tekrar kullanılabildi. Yerel varsayılanlar geçici tutma için 15, yönetici onayı için 120 dakikadır. Sistem ayarı değişikliği mevcut kayıtların son tarihini değiştirmez.
- `npm run test:email`: 1000 karakter, ön izleme, yerel gönderim kilidi, taklit Netlify hata ve başarı yanıtı, eş zamanlı kuyruk işleyicileri, tekrar gönderim, onay, iptal, süre dolumu, yalnız telefonlu kayıtlar ve gönderim hatasında rezervasyonun korunması geçti. İletişim adresi boşken merkezî ayar sahte adres üretmiyor. Çalışan test sağlayıcısı yalnız sentetik adres kabul etti.
- `npm run test:audit`: **4/4 geçti.** Yönetici regresyonu giriş, hatalı parola, üyelik, süre dolumu, çıkış, çerez, PII erişimi, takvim, filtre, eş zamanlı onay, envanter, sistem ayarları ve işlem geçmişini kapsıyor. Canlı yapılandırma eksik olduğunda Netlify yönetim bağdaştırıcısı kapalı kalır. Yerel sentetik kimlik sağlayıcısı Netlify çalışma ortamını ve `supabase` modunu kabul etmez.

## Güvenlik sınırları

- PostgreSQL sorgularında bağlanan parametreler kullanılıyor. Rezervasyon tablosu ve katılımcı verileri ayrı yetkilerle korunuyor. İşlem geçmişinde yetkili kimliği ve işlem türü tutuluyor. Yetkisiz rol kotayı doğrudan tüketemedi ve sayaç satırlarını okuyamadı. Yerel rol ayarları gerçek Supabase Auth/RLS iddialarının yerini tutmaz.
- Kayıt referansı tek başına erişim sağlamaz. Tarayıcı, kayıt kapsamlı çerezi kullanır. Referans sekme oturumunda tutulur. İletişim alanları ve erişim belirteci bu depoya yazılmaz. Yönetici yazma işlemlerinde Origin kontrolü bulunur. Yerel demo ortamı HTTP ve loopback ile sınırlıdır.
- Kullanıcı verisinin temas ettiği DOM çıktı noktalarında metin bağlama, e-posta şablonunda kaçış kullanılıyor. Bu denetim tam kapsamlı XSS, SQL injection veya dış sızma testi değildir. Kaynaklarda seçili özel anahtar ve yaygın sağlayıcı belirteci imzaları için sonuç çıkmadı. `.env.local`, kimlik dosyası ve test çıktısı yok sayma kuralları kontrol edildi. Eski Git geçmişinde ve canlı ortamda kapsamlı sır taraması ayrı yapılmalı.
- PostgreSQL sayacı sunucu dakikasını esas alır. Geçici tutma 6/dk, talep gönderimi 12/dk ve yönetici giriş/MFA toplamı 10/dk ile sınırlıdır. Yerelde soketten, Netlify’da platformun `Context.ip` alanından alınan IP HMAC ile özetlenir. İstemcinin gönderdiği yönlendirme başlıkları hesaba katılmaz. Ortak sınır aşıldığında Retry-After ile 429 dönülür. Başarılı sayaç işlemleri eski satırları küçük gruplar halinde süpürür. Trafik kesilirse eski satırlar yeni işlem gelene kadar kalabilir. Faz 4’te zamanlanmış silme ve anahtar rotasyonu kararı verilmeli. [Netlify Functions API](https://docs.netlify.com/build/functions/api/)

## Kullanılabilirlik, erişilebilirlik ve maliyet

- Chrome taramasında 320, 390, 768, 1024, 1440 ve 1920 px’de altı ziyaretçi sayfası ve yönetim girişi yatay taşma, konsol hatası veya başarısız yerel HTTP yanıtı üretmedi. 390 px’de ziyaretçi menüsü Enter ile açıldı ve Escape ile kapandı. Yönetici regresyonunda oturumlu görünüm ve mobil menü de sınandı.
- Marka tonlarından örnek metin kontrastları krem/lacivert 8,18:1, krem/antrasit 8,00:1, beyaz/yeşil 8,03:1. Krem/turuncu 2,65:1 olduğundan metin çifti olarak AA eşiğini karşılamaz. Bu hesaplar bileşen durumları, fotoğraf/video üstü metin, ekran okuyucu veya WCAG kapsamının tamamına ilişkin sonuç vermez.
- Rezervasyon çakışma sorgusunda zaman aralığına yönelik GiST indeksleri bulunuyor. `EXPLAIN ANALYZE` sentetik küçük veri kümesinde 0,02 ms sorgu çalışma süresi verdi. Üretim ölçeğinde sorgu planı, havuz bağlantı sınırı, API gecikme dağılımı, LCP ve CLS ayrıca ölçülmeli.
- Ziyaretçi terminal durumlarında ve gizli sekmede otomatik sorgu durur. Yönetim tarafı oturum ve görünür ekranla sınırlar. Tek uç noktanın 12 saniyede bir çağrılması görünür sekme başına saatte en çok 300 çağrı demektir. Bu hızda iki sekmenin 600 çağrısı yalnız web isteği kaleminde yaklaşık 0,12 kredi eder. Veri aktarımı, çalıştırma, ekran başına ek istekler, dağıtım ve başka trafikten doğan tüketim bu hesaba dahil değildir. [Netlify kredi fiyatlandırması](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/billing-faq-for-credit-based-plans/)

## Faz 4 yayın öncesi zorunlu kontroller

1. Kapalı dağıtımda Supabase Auth ve MFA kayıt/challenge, gerçek JWT doğrulaması, üyelik iptali ve oturum sona ermesi, REST/RLS rol sınırları ve DB yetkileri.
2. Netlify HTTPS üzerinden Secure çerez, aynı köken ve referans yetkilendirmesi, özel dosya izin listesi, hatalı yapılandırmada erişimin kapanması, iki gerçek Function örneğinde ortak hız sınırı ve çalışma süresi/kota ölçümü.
3. Netlify Forms keşfi, gerçek spam davranışı, Gmail hesabı ve alıcı doğrulaması, Gmail API sağlayıcı kararı ve OAuth, izinli teslimat ve başarısız gönderim testleri, işlem kuyruğunun zamanlanması.
4. Veri saklama ve silme, KVKK ve sağlayıcılar arası aktarım, log incelemesi, dağıtım dosyası denetimi, yedekten geri dönme ve gizli anahtar rotasyonu.
5. Firefox, Safari, gerçek mobil cihaz, ekran okuyucu, tüm odak ve kontrast durumları ile internet bağlantısı üzerinde performans.

## Yerel sürüm kapanışı

`v2.0.0-local` öncesinde `test:booking-rules`, `test:email`, `test:sync` ve `test:audit` yeniden çalıştırıldı. Dört komut da başarılı tamamlandı. Son iki oturumlu koşuda talep 11,59 sn, onay 11,99 sn ve iptal 11,49 sn içinde karşı ekrana yansıdı. Yerel geliştirme tamamlandı. Canlı ortam güvenlik testleri henüz gerçekleştirilmedi.

Bu aşamada değişen uygulama dosyaları `backend/{api,admin,local,preview,rate-limit,demo}.mjs`, `netlify/functions/{manage,reservations}.mjs`, `database/migrations/009_rate_limits.sql`, `database/tests/{phase-2-audit,admin-browser}.test.mjs`, `package.json` ve `admin/index.html`. Hesap ve yayınlama sırası `deployment-plan.md`, `technical-architecture.md`, `email-integration.md` ve `future-enhancements.md` belgelerine işlendi.
