# Odak 10,5 tasarım sistemi

Kaynak: `istemler.md`, marka kimliği ve I01. Site dili Türkçe. Resmî slogan **Senin alanın. Senin ritmin.**

| Değer | Kullanım |
|---|---|
| Lacivert `#0F3D6E` | Başlık, gezinme ve tam genişlikte koyu yüzey |
| Yeşil `#1F5A48` | Açık yüzeyde ikincil vurgu |
| Krem `#E6DEC8` | Açık yüzey ve lacivert üzerindeki metin |
| Antrasit `#333F4C` | Açık yüzeyde gövde metni |
| Turuncu `#EE5406` | Dekoratif vurgu. Küçük metin ya da tek başına durum göstergesi olarak kullanma. |

## Yerleşim ve tipografi

- `css/tokens.css` renklerin, tipografinin, boşlukların, köşelerin ve hareketin CSS kaynağıdır. Birim 8 px, içerik genişliği en fazla 1200 px. Tam genişlikli yüzeyler içinde bu sınırı uygulamak için `.icerik` kullanılır.
- Mobilde akış tek sütunludur. 48 rem'den itibaren sayfa başlığı ve açıklaması 3:2 editoryal düzene geçer. Rezervasyon ve iletişim daha kısa, tek sütunlu bir giriş kullanır.
- Fraunces ana ve bölüm başlıklarında kullanılır. Gerçek Fraunces Italic yalnız seçili başlıklarda editoryal vurgu sağlar. Manrope açıklamalarda, gezinmede, butonlarda, etiketlerde, slogan ve diğer küçük metinlerde kullanılır. Gövde 400, arayüz ve slogan 500, etkin bağlantılar ve ana eylemler 600 ağırlığındadır. Başlık boyutu `clamp()` ile ölçeklenir.
- Küçük ve orta köşe yarıçapları 4 ve 8 px. Hafif gölge ileride yükseltilmiş bileşenlerde kullanılabilir. Lacivert ve krem yüzeyler arasındaki geçiş ve tipografi I01'in görsel ritmini kurar.
- Gezinme dar genişlikte satır atlar. Bağlantılar en az 44 px yüksekliğindedir. Geçerli sayfa alt çizgi ve `aria-current="page"` ile belirtilir. Ana içeriğe atlama bağlantısı ve görünür klavye odağı ortak iskeletin parçasıdır.
- Hareket tokenları 160 ve 240 ms. Gezinme geçişi yalnızca `prefers-reduced-motion: no-preference` durumunda uygulanır.

## Görsel kalite ve içerik kuralları

Bu kuralları sonraki tüm geliştirme aşamalarında uygula.

- Genel yapay zekâ tasarım klişelerinden ve hazır şablon görünümünden kaçın.
- Her başlığın üzerine küçük boyutlu, tamamı büyük harfle yazılmış etiket ekleme. Etiketleri içerikte bir işlevi olduğunda kullan.
- Gereksiz dekoratif çizgiler, noktalar, yıldızlar, parıltılar ve geometrik süslemeler ekleme.
- Başlıkların sonunda gereksiz noktalama işaretleri kullanma. Resmî marka sloganını birebir koru: “Senin alanın. Senin ritmin.”
- Kısa, noktalı ve üç parçalı pazarlama sloganlarını tekrarlama. Her bölüme şiirsel veya soyut ad verme. Gerektiğinde açık ve işlevsel Türkçe başlıklar kullan.
- Bölümleri yalnızca anlamlı bir sıra olduğunda numaralandır. Yuvarlatılmış kartları, içeriklerin gruplandırılması işe yaradığında kullan.
- Yalnızca Fraunces ve Manrope font ailelerini kullan. Fraunces Italic’i seçili başlıklardaki editoryal vurguyla sınırlandır.
- Aynı kompozisyonu tüm sayfalara uygulama. Yerleşimi her sayfanın amacına ve içeriğine göre kur.
- Kullanıcıya fayda sağlamayan animasyon ve dekoratif efektlerden kaçın.
- Özgün marka kimliğini görsel, tipografi, boşluk ve kompozisyonla kur. Profesyonel, sinematik ve gösterişli tasarım hedefini koru.
- Türkçe metinler doğal, anlaşılır ve işletmeye özgü olsun.
- Yapay zekâ destekli konsept görsel açıklamalarını ve ders projesi bilgilendirmelerini koru.

## I01 uygulama kapsamı

Altı doğrudan açılabilen HTML sayfası var. Her sayfada ortak header, nav ve footer ile sayfaya özgü bir başlık ve kısa açıklama bulunur. Ana sayfanın başlığı marka sloganıdır. Hero, açılır mobil menü, galeri davranışları ve formlar sonraki istemlere aittir. Kesinleşmemiş adres, saat ve iletişim bilgileri ziyaretçiye doğrulanmış bilgi olarak sunulmaz.

## I02 üst menü

Üst menüde solda ana sayfaya bağlı logo, ortada beş gezinme bağlantısı, sağda lacivert rezervasyon bağlantısı bulunur. Aktif sayfada turuncu çizgi ve daha kalın yazı birlikte kullanılır. Masaüstünde üst menü sabitlenir ve bağlantı hedefleri için kaydırma payı ayrılır. Dar ekranda bağlantılar doğal akışta satır atlar.

Orijinal `assets/images/logo.png` kaynak dosyadır. Üst menü için çevre boşluğu kırpılmış, arka planı şeffaf kayıpsız WebP, favicon için oranı korunan şeffaf dolgulu kare PNG kullanılır. Logo masaüstünde 76 px ve mobilde 44 px yüksekliğinde, oranı korunarak gösterilir.

## I03 mobil gezinme

980 px ve altında Menü düğmesi, aynı gezinme bağlantılarını içeren krem paneli açar. Panelde Manrope bağlantı tipografisi, ince ayırıcılar ve listenin sonunda lacivert rezervasyon bağlantısı kullanılır. JavaScript kapalıyken bağlantılar görünür kalır. Panelin açılış hareketi 160 ms sürer ve azaltılmış hareket tercihinde uygulanmaz.

## Font kaynağı

Fraunces ve Manrope, Google Fonts deposunun OFL dağıtımlarıdır. Yerel font dosyaları ve lisansları `assets/fonts/` altında tutulur. Site fontları yüklemek için üçüncü taraf sunucuya tarayıcı isteği göndermez.
