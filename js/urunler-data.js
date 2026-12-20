export const kategoriler = {
  katlar: 'Katlar',
  destek: 'Destekleyici Ürünler',
  kafe: 'Kafe Deneyimi',
};

export const urunler = [
  {
    "id": "g01",
    "kategori": "katlar",
    "ad": "Zemin Kat — Sosyal Alan",
    "kartBasligi": "Zemin Kat",
    "altBaslik": "Sosyal çalışma alanı",
    "kisa": "Kahve molaları, sohbet ve rahat çalışma için düşünülen sosyal alan.",
    "aciklama": "Zemin kat, kahve molası vermek, sohbet etmek ve daha rahat bir ortamda çalışmak isteyenler için planlanıyor.",
    "icerik": [
      "30 kişilik ortak kafe alanı",
      "15 kişilik açık hava çalışma bahçesi",
      "İçecek satışı zemin kattadır; içecekler bütün katlarda ve bahçede tüketilebilir."
    ],
    "not": "Açık bahçede sigara içilebilir. Kapalı alanlarda sigara kullanılamaz.",
    "gorsel": "zemin-kat-kafe.webp",
    "alt": "Ahşap masalar ve oturma alanlarıyla zemin kat konsepti"
  },
  {
    "id": "g02",
    "kategori": "katlar",
    "ad": "Birinci Kat — Grup Çalışma Alanı",
    "kartBasligi": "1. Kat",
    "altBaslik": "Grup çalışma alanı",
    "kisa": "Sunum provası ve grup projeleri için projeksiyonlu çalışma ve toplantı odaları.",
    "aciklama": "Birinci kat, birlikte öğrenmek, grup ödevi hazırlamak ve proje üzerinde çalışmak isteyenler için düşünülüyor.",
    "icerik": [
      "Beş adet altı kişilik ortak masa",
      "Dört bağımsız toplantı odası",
      "Projeksiyonlu grup çalışma ve toplantı odaları"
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
    "ad": "İkinci Kat — Sessiz Çalışma Alanı",
    "kartBasligi": "2. Kat",
    "altBaslik": "Sessiz çalışma alanı",
    "kisa": "Bireysel odaklanma için bölmeli çalışma masaları.",
    "aciklama": "İkinci kat, tek başına çalışmak veya sınava hazırlanmak isteyenler için sessiz bir alan olarak planlanıyor.",
    "icerik": [
      "40 tek kişilik bölmeli çalışma masası",
      "Sınav hazırlığı, okuma ve bireysel odaklanma alanı"
    ],
    "not": "Sessiz kat yalnızca bireysel kullanıma ayrılır. Bir rezervasyon en fazla dört saat olabilir.",
    "gorsel": "ikinci-kat-sessiz.webp",
    "alt": "Bölmeli bireysel çalışma masalarıyla sessiz kat konsepti"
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
    "kisa": "Sınava hazırlığı desteklemek için düşünülen çalışma materyalleri.",
    "aciklama": "Deneme paketleri, sınava hazırlanan öğrencilerin bireysel çalışmalarını desteklemek için planlanıyor.",
    "icerik": [
      "TYT ve AYT deneme kitapçıkları",
      "Optik form ve cevap anahtarı",
      "Tekli deneme oturumu veya dörtlü çalışma paketi"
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
    "kisa": "İkinci katta planlanan kişisel eşya dolapları.",
    "aciklama": "Çalışma sırasında kişisel eşyalarını yanında taşımak istemeyen ziyaretçiler için ikinci katta dolaplar planlanıyor.",
    "icerik": [
      "Konum: 2. Kat · 60 şifreli dolap",
      "Elektronik kilit konsepti",
      "Ziyaret boyunca veya düzenli kullanım için dolap seçeneği"
    ],
    "not": "Şifreli dolaplar 30 günlük üyelikle resepsiyondan tanımlanır.",
    "gorsel": "kisisel-dolaplar.webp",
    "alt": "İkinci kat için planlanan kişisel dolapların konsept görseli",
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
      "Buzlu kahve konsepti",
      "Limonata konsepti"
    ],
    "not": "Güncel menü ve alerjen bilgisi kafede paylaşılır.",
    "gorsel": "soguk-icecekler.webp",
    "alt": "Buzlu içeceklerle soğuk içecek seçkisi konsepti",
    "ornekFiyatlar": [
      { "label": "Soğuk kahve", "amount": 135 }
    ]
  },
  {
    "id": "g09",
    "kategori": "kafe",
    "ad": "Yiyecek ve Atıştırmalıklar",
    "kisa": "Kahve molalarına eşlik edecek hafif yiyecekler.",
    "aciklama": "Sandviç, kruvasan, kurabiye ve brownie, değerlendirilmekte olan örnekler arasında.",
    "icerik": [
      "Sandviç ve kruvasan konsepti",
      "Kurabiye ve brownie konsepti"
    ],
    "not": "Güncel menü ve alerjen bilgisi kafede paylaşılır.",
    "gorsel": "atistirmaliklar.webp",
    "alt": "Masada sandviç ve fırın ürünlerinden oluşan temsili seçki",
    "ornekFiyatlar": [
      { "label": "Tost / Sandviç", "amount": 145 },
      { "label": "Brownie / Kurabiye", "amount": 95 }
    ]
  }
];
