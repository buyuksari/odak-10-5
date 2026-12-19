# Gelecekteki geliştirmeler

## Nihai kapsam ve geliştirme sırası

Odak 10,5, internette yayınlanan ve gerçek rezervasyon taleplerini yönetebilen bir sisteme dönüşecek. Önce E02 İletişim ve I10 genel kalite denetimi tamamlanacak. Canlı sistem, bu aşamalardan sonra ayrı bir geliştirme çalışması olarak başlayacak.

### Canlı rezervasyon ve iletişim

- Gerçek rezervasyon taleplerini ve durumlarını kaydeden bir sistem ve veritabanı.
- Gerçek kapasiteye, zaman aralıklarına ve mevcut kayıtlara göre uygunluk ve çakışma kontrolü.
- Uygun yerin otomatik atanması. Eşzamanlı taleplerde aynı yerin çakışan saatlere atanmasının önlenmesi.
- Yetkili kullanıcılar için güvenli bir yönetici paneli. Rezervasyonları inceleme, onaylama ve iptal etme.
- Rezervasyon işlemleri için Gmail üzerinden bildirimler ve gerçek mesaj gönderen iletişim formu.
- Kişisel verilere erişimin sınırlandırılması, güvenli saklama ve silme süreçlerinin belirlenmesi.
- İnternet üzerinden yayınlama ve yayın sonrası gerçek cihazlarla doğrulama. Ayrıntılar [yayınlama planında](deployment-plan.md).

Yapay zekâ destekli Odak Asistanı ve etkileşimli 3D mimari galeri de nihai kapsama dahil. Bu fikirlerin ayrıntıları aşağıda yer alıyor. Canlı sistem çalışması, hesap açılması ve hizmet etkinleştirilmesi henüz başlamadı.

## Etkileşimli 3D mimari mekân keşfi

**Durum** — Ertelendi. I10 kalite denetimi tamamlandıktan sonra yeniden değerlendirilecek.

- Mevcut Odak 10,5 dış cephe görselini referans alan mat beyaz bir mimari maket.
- Üç katlı bina ve bahçenin modellenmesi.
- Fare maketin üzerine geldiğinde katların birbirinden ayrılması.
- Seçilen katın renklendirilmesi ve kamera görünümünün seçilen alana yaklaşması.
- Fotogerçekçi konsept görseli ile renklendirilmiş izometrik iç mekân modelinin birlikte gösterilmesi.
- Bahçenin bağımsız seçilebilmesi.
- Mobil dokunma ve klavye erişimi.
- Gerçek 3D ile kütüphanesiz CSS, SVG ve Vanilla JavaScript seçeneklerinin görsel kalite, erişilebilirlik, performans ve dersin kütüphane kısıtları açısından karşılaştırılması.

## Dil modeli destekli Odak Asistanı

**Durum** — I08 kapsamı dışında ertelendi. Dersin ön yüz kısıtları ve açık kapsam onayı doğrultusunda ayrıca değerlendirilecek.

- Konuşma dilindeki Türkçe ifadeleri, yazım hatalarını, önceki mesaja göndermeleri ve değişen tercihleri anlayan bir danışman.
- Başlangıçta tek çalışma, daha sonra arkadaşların katılması gibi aşamalı kişi planları için eksik katılım saati ve toplam kişi sayısını soran bir akış.
- Tarayıcıda yerel model ile güvenli sunucu üzerinden dil modeli API’sinin Türkçe kalitesi, cihaz uyumluluğu, veri güvenliği ve maliyet açısından karşılaştırılması.
- Dil modeli yalnızca sohbet ve ihtiyaç çıkarımı için kullanılır. Kapasite, zaman çakışması, uygunluk ve yer kodu deterministik rezervasyon motorunca doğrulanır.
- Uzak API değerlendirilirse anahtar sunucuda tutulur, iletişim bilgileri model servisine gönderilmez. Klasik form bağımsız çalışır.
- Canlı değerlendirme, en az 20 farklı Türkçe sohbet senaryosuyla yapılır.

## Faz 4 — Yayınlama
Netlify, Supabase ve Odak 10,5 Gmail hesapları ile Gmail sağlayıcı seçimi, OAuth ve gerçek teslimat doğrulaması Faz 4’e alınmıştır. [Yayınlama planı](deployment-plan.md)
