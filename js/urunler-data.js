export const kategoriler = {
  katlar: 'Katlar',
  destek: 'Destekleyici Ürünler',
  kafe: 'Kafe Deneyimi',
};

export const urunler = [
  {
    "id": "g01",
    "kategori": "katlar",
    "ad": "Zemin Kat — Kafe & Bahçe",
    "kartBasligi": "Zemin Kat",
    "altBaslik": "Kafe & Bahçe",
    "kisa": "Kahve molaları, sohbet ve rahat çalışma için kafe ve açık hava bahçesi.",
    "aciklama": "Zemin kat, kahve molası vermek, sohbet etmek ve daha rahat bir ortamda çalışmak isteyenler için kafe ve bahçe alanıdır.",
    "icerik": [
      "30 kişilik ortak kafe alanı",
      "15 kişilik açık hava çalışma bahçesi",
      "İçecek satışı zemin kattadır; içecekler bütün katlarda ve bahçede tüketilebilir."
    ],
    "not": "Açık bahçede sigara içilebilir. Kapalı alanlarda sigara kullanılamaz.",
    "gorsel": "zemin-kat-kafe.webp",
    "alt": "Ahşap masalar ve oturma alanlarıyla zemin kat konsepti",
    "fiyat": "Ortak çalışma alanlarına giriş paketleriyle erişilir (120 TL'den başlayan günlük, 100 TL gece geçişi · Saatlik ücret yok)."
  },
  {
    "id": "g02",
    "kategori": "katlar",
    "ad": "1. Kat — Üretim & Sınav",
    "kartBasligi": "1. Kat",
    "altBaslik": "Üretim & Sınav",
    "kisa": "Sunum provası ve grup projeleri için projeksiyonlu çalışma ve toplantı odaları.",
    "aciklama": "Birinci kat, birlikte öğrenmek, grup ödevi hazırlamak, proje üzerinde çalışmak ve sınav düzeninde deneme çözmek isteyenler içindir.",
    "icerik": [
      "5 adet 6 kişilik ortak masa (30 kişilik sınav & ortak çalışma düzeni)",
      "4 bağımsız ses yalıtımlı toplantı / grup odası",
      "Odalar projeksiyonlu; sunum provası ve ekip projelerine uygun"
    ],
    "not": "Ortak masalarda bireysel kullanım da mümkündür. Toplantı odasının kapasitesi ve uygunluğu rezervasyon sırasında doğrulanır.",
    "gorsel": "birinci-kat-grup.webp",
    "alt": "Ortak masaların yer aldığı grup çalışma katı konsepti",
    "ornekFiyatlar": [
      { "label": "Yalıtımlı grup odası (1 saat)", "amount": 320 },
      { "label": "Grup odası 5 saatlik paket", "amount": 1400 }
    ]
  },
  {
    "id": "g03",
    "kategori": "katlar",
    "ad": "2. Kat — Derin Odak",
    "kartBasligi": "2. Kat",
    "altBaslik": "Derin Odak",
    "kisa": "Bireysel odaklanma için bölmeli çalışma masaları.",
    "aciklama": "İkinci kat, tek başına çalışmak veya sınava hazırlanmak isteyenler için sessiz bir alandır.",
    "icerik": [
      "40 tek kişilik bölmeli sessiz çalışma masası",
      "60 adet kişisel şifreli eşya dolabı",
      "Sınav hazırlığı, okuma ve kesintisiz bireysel odaklanma"
    ],
    "not": "Sessiz kat yalnızca bireysel kullanıma ayrılır. Bir rezervasyon en fazla dört saat olabilir.",
    "gorsel": "ikinci-kat-sessiz.webp",
    "alt": "Bölmeli bireysel çalışma masalarıyla sessiz kat konsepti",
    "fiyat": "Ortak çalışma alanlarına giriş paketleriyle erişilir (120 TL'den başlayan günlük, 100 TL gece geçişi · Saatlik ücret yok)."
  },
  {
    "id": "g04",
    "kategori": "destek",
    "ad": "Giriş Paketleri",
    "kisa": "Tek giriş paketleri ve üyelik seçenekleri.",
    "aciklama": "Tek giriş paketlerini ve haftalık, 15 günlük veya aylık üyelikleri karşılaştır.",
    "icerik": [
      "Çalışma alanına erişim seçenekleri"
    ],
    "not": "Çalışma alanları ortak giriş tarifesine dahildir.",
    "gorsel": "giris-paketleri.webp",
    "alt": "Masada sergilenen temsili giriş paketi kartları",
    "fiyat": "Güncel giriş ve üyelik tarifesi"
  },
  {
    "id": "g05",
    "kategori": "destek",
    "ad": "Deneme Paketleri",
    "kisa": "YKS ve KPSS deneme oturumları, tekli veya 4'lü paket.",
    "aciklama": "Deneme paketleri, sınava hazırlanan öğrencilerin bireysel çalışmalarını desteklemek için sunulur.",
    "icerik": [
      "YKS (TYT/AYT) ve KPSS deneme kitapçıkları",
      "Optik form, değerlendirme ve cevap anahtarı",
      "1. Kat 30 kişilik sınav düzeninde tekli oturum veya 4'lü paket"
    ],
    "not": "Deneme takvimi ve kitapçık bilgisi resepsiyonda paylaşılır.",
    "gorsel": "deneme-paketleri.webp",
    "alt": "Çalışma masasında deneme kitapçığı ve optik form",
    "ornekFiyatlar": [
      { "label": "Tekli YKS/KPSS deneme oturumu", "amount": 140 },
      { "label": "4'lü deneme paketi", "amount": 480 }
    ]
  },
  {
    "id": "g06",
    "kategori": "destek",
    "ad": "Kişisel Dolaplar",
    "kisa": "İkinci katta 60 adet kişisel şifreli eşya dolabı.",
    "aciklama": "Çalışma sırasında kişisel eşyalarını yanında taşımak istemeyen ziyaretçiler için ikinci katta şifreli dolaplar bulunur.",
    "icerik": [
      "Konum: 2. Kat · 60 adet kişisel şifreli dolap",
      "Kişisel şifreli elektronik kilit sistemi",
      "30 günlük abonelik ve resepsiyondan kolay yenileme"
    ],
    "not": "Şifreli dolaplar 30 günlük üyelikle resepsiyondan tanımlanır.",
    "gorsel": "kisisel-dolaplar.webp",
    "alt": "İkinci kattaki kişisel dolapların konsept görseli",
    "ornekFiyatlar": [
      { "label": "Aylık şifreli dolap (30 gün)", "amount": 350 }
    ]
  },
  {
    "id": "g07",
    "kategori": "kafe",
    "ad": "Sıcak İçecekler",
    "kisa": "Çalışma molaları için kahve ve çay seçenekleri.",
    "aciklama": "İçecekler zemin kattaki kafede satılır; bütün katlarda ve bahçede tüketilebilir.",
    "icerik": [
      "Çay, filtre kahve ve espresso bazlı kahveler",
      "Giriş paketine dahil içecek dışında ek sipariş seçenekleri"
    ],
    "not": "Güncel menü ve alerjen bilgisi kafede paylaşılır.",
    "gorsel": "sicak-icecekler.webp",
    "alt": "Masada sunulan sıcak kahve ve çay konsepti",
    "ornekFiyatlar": [
      { "label": "Büyük demleme çay", "amount": 45 },
      { "label": "Filtre kahve", "amount": 90 },
      { "label": "Americano", "amount": 100 },
      { "label": "Latte / Cappuccino", "amount": 120 }
    ]
  },
  {
    "id": "g08",
    "kategori": "kafe",
    "ad": "Soğuk İçecekler",
    "kisa": "Buzlu kahve ve limonata gibi soğuk içecek seçenekleri.",
    "aciklama": "İçecekler zemin kattaki kafede satılır; bütün katlarda ve bahçede tüketilebilir.",
    "icerik": [
      "Soğuk kahve çeşitleri",
      "Ev yapımı taze limonata"
    ],
    "not": "Güncel menü ve alerjen bilgisi kafede paylaşılır.",
    "gorsel": "soguk-icecekler.webp",
    "alt": "Buzlu içeceklerle soğuk içecek seçkisi konsepti",
    "ornekFiyatlar": [
      { "label": "Soğuk kahve", "amount": 135 },
      { "label": "Ev yapımı limonata", "amount": 95 }
    ]
  },
  {
    "id": "g09",
    "kategori": "kafe",
    "ad": "Yiyecek ve Atıştırmalıklar",
    "kisa": "Kahve molalarına eşlik eden hafif yiyecekler.",
    "aciklama": "Tost, sandviç, tereyağlı kruvasan, brownie ve kurabiye seçenekleriyle çalışma molalarına eşlik eden taze atıştırmalıklar.",
    "icerik": [
      "Tost ve sandviç",
      "Tereyağlı kruvasan",
      "Brownie ve kurabiye"
    ],
    "not": "Güncel menü ve alerjen bilgisi kafede paylaşılır.",
    "gorsel": "atistirmaliklar.webp",
    "alt": "Masada sandviç ve fırın ürünlerinden oluşan temsili seçki",
    "ornekFiyatlar": [
      { "label": "Tost / Sandviç", "amount": 145 },
      { "label": "Tereyağlı kruvasan", "amount": 110 },
      { "label": "Brownie / Kurabiye", "amount": 95 }
    ]
  }
];
