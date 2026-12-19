# F3.05 · Yayın öncesi kontrol

**15 Aralık 2026 · Karar:** Yerel demo çalışıyor. Canlıya geçişin ön koşulları aşağıda açık.

## Doğrulananlar

- Chrome’da altı ziyaretçi sayfası 320, 390, 768 ve 1440 px genişliklerde açıldı. Aktif navigasyon, logo, footer ve 19 benzersiz yerel bağlantı kontrol edildi. Test sırasında yatay taşma, bozuk görsel veya tarayıcı hatası gözlenmedi.
- Ana sayfada masaüstü video oynatma, durdurma ve devam etme çalıştı. Sessiz oynatma ve döngü öznitelikleri doğrulandı. Mobilde video oynamadı. Keşfet’te dokuz kart ve detay penceresi çalıştı. İletişimde boş form uyarısı, geçerli ön izleme ve sekiz SSS doğrulandı. Ön izlemede POST isteği oluşmadı.
- Galeri kat ve bahçe filtreleri, fotoğraf diyaloğu, sıfırlama ve turun bütün kat sırası Chrome’da geçti. Tur sırası tarayıcı saati hızlandırılarak doğrulandı. Harici istekler engelliyken model yerel kaynaklarla çalıştı.
- İşletme metinleri ve rezervasyon kuralları karşılaştırıldı. Her gün 24 saat, kişi başı sabit giriş tarifesi, girişte ödeme, dört saat sınırı, bahçe/kafe 15/30 kişi, 5 × 6 ortak masa, 3 toplantı odası ve 55 bireysel masa esas alınıyor. Sigara açık bahçeyle, içecek satışı zemin kat kafesiyle sınırlı. İçecekler tüm katlarda ve bahçede tüketilebilir. Grup çalışma ve toplantı odalarında projeksiyon var.
- İzole PostgreSQL’de 001–013 migration’ları, sentetik seed, erişim kuralları ve paralel çakışma kontrolü geçti. Chrome regresyonu klasik rezervasyonu ve gece yarısını aşan 15 kişilik bahçe akışını, kapasite, onay, iptal ve ziyaretçi güncellemesini kapsadı. Bildirim gözlem süreleri yaklaşık 10–12 saniyeydi.
- Gerçek Gemini ile tek sentetik bahçe rezervasyonu sohbetten talebe, yönetici onayına ve ziyaretçi durumuna kadar geçti. Test aracı dört sağlayıcı çağrısı raporladı, üç çağrıdan toplam 5.816 token bilgisi alındı. Talep yerel demoda sentetik test kaydı olarak kaldı.
- QR testinde bireysel ve grup kartı üretimi, PNG indirme, görselden QR çözme, yetkili doğrulama ve giriş kaydı geçti. Fiziksel kamera kullanılmadı.
- Demo 8814 üzerinden yanıt verdi; otomatik başlatıcı JavaScript sözdizimi kontrol edildi. Yerel gizli profil dosyaları Git tarafından izlenmiyor. Seçili anahtar biçimleri için çalışma ağacı ve Git geçmişi taramasında eşleşme çıkmadı. Yerel sunucu gizli profiller, Git yapılandırması ve belge yolları için 404 döndü. Bu tarama kapsamlı sır denetiminin yerini tutmaz.

## Düzeltilen hata

Keşfet’in başlangıç HTML’i eski görselleri referans alıyordu; JavaScript çalışınca bunlar yeni dosyalara dönüyordu. Dokuz HTML yolu ve boyutu katalog verisiyle eşitlendi. Açıklamalar ve kart düzeni korundu.

## Yayın geçitleri

| Öncelik | Açık işlem |
|---|---|
| P1 | Netlify Functions kaynakları mevcut. Yayın dizinini ve açık dosya listesini belirleyen yapılandırma, paketleme ve varsayılan veritabanı kipinin dağıtımda seçilmesi F4’te doğrulanmalı. Proje kökü doğrudan yayımlanmamalı. |
| P1 | Canlı Supabase üzerinde migration sırası, Auth/JWT/MFA, RLS ve güvenli çerezler, eşzamanlılık, yedekleme ve geri yükleme sınanmalı. Canlı işletme izinleri ve gerçek veri geçidi ayrı tutulmalı. |
| P1 | Gemini sağlayıcısı mevcut kodda yerel pilotla sınırlı. Açık yayın için yaş, bölge, ücretsiz proje kotası, istem verisinin işlenmesi ve KVKK kapsamındaki kararlar alınmalı. AEA, İsviçre ve Birleşik Krallık’ta sağlayıcı ücretli kullanım koşulu öngörüyor. |
| P1 | Netlify Forms algılama ve gerçek teslimat, Gmail bildirimleri ve üretim sırlarının fonksiyonlara tanımlanması doğrulanmalı. |
| P2 | Gerçek cihaz kamerası ve HTTPS izni, Firefox/Safari, ekran okuyucu, hareketli hero üzerinde kapsamlı kontrast ve gerçek dağıtım performansı bekliyor. Bu turdaki tekil yerel galeri LCP gözlemi yaklaşık 1,84 sn. Hero video 565 kB. Bunlar üretim performansı ölçümü değildir. |

Kaynaklar: [Gemini koşulları](https://ai.google.dev/gemini-api/terms), [Gemini kota belgeleri](https://ai.google.dev/gemini-api/docs/rate-limits), [Netlify yapılandırması](https://docs.netlify.com/build/configure-builds/file-based-configuration/).
