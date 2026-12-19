# I08 yer atama simülasyonu

Her kat için örnek yer kodları ve kişi kapasiteleri `js/reservation-data.js` içinde tanımlıdır. Klasik akış ve kural tabanlı Odak Asistanı aynı form taslağını ve oturum içi müsaitliği kullanır.

1. Tarih ile saat cihazın yerel saatinde birleştirilir. Geçmiş başlangıç reddedilir. Bitiş, başlangıca çalışma süresinin dakika karşılığı eklenerek hesaplanır. Bu hesap ertesi güne veya aya geçebilir.
2. Seçilen kattaki yerler kişi kapasitesine göre elenir. Kalanlar kapasite ve koda göre tanımlanan sırayla kontrol edilir. İlk uygun kod seçilir.
3. Mevcut ve yeni zaman aralıkları yarı açık kabul edilir. Çakışma koşulu `yeniBaşlangıç < mevcutBitiş && mevcutBaşlangıç < yeniBitiş` şeklindedir. Bir plan, önceki planın tam bitişinde başlayabilir.
4. Uygun yer yoksa algoritma aynı anda uygun başka bir katı ve aynı katta sonraki 24 saat içinde yarım saatlik adımlarla ilk uygun zamanı arar. Kullanıcı öneriyi seçip tekrar kontrol edebilir.
5. Ön izleme tamamlanınca örnek yer kodu ve zaman aralığı bu sekmenin belleğine eklenir. Aynı plan düzenlenirken kendi kaydı hesaba katılmaz. Yeni planlar önceki örnek atamalarla çakışamaz.

Tekrarlanabilir doluluk örneği, sayfanın açıldığı günün ertesi günü 10.00–12.00 arasında birinci katın iki yerini dolu kabul eder. Varsayılan sınırlar 0,5–8 saat ve 1–12 kişi olup her yerin kapasitesi daha düşük olabilir. Bunlar işletme kapasitesi veya çalışma saatleri değildir.

Bu ön yüz prototipi sekmeler arasında eşzamanlı çalışmaz. Yenileme oturum içi atamaları siler. Kişisel bilgiler tarayıcıya kalıcı olarak yazılmaz veya bir sunucuya gönderilmez. Ön izleme tamamlandığında iletişim alanları temizlenir. Odak Asistanı kullanıcı girdisini yerel kurallarla sınıflandırır.

## Odak Asistanı

İlk I08 akışı, örnek çalışma ihtiyaçlarından veya kısa serbest metinden kat önerir. Kullanıcı öneriyi değiştirebilir. Tarih, saat, süre ve kişi bilgileri her iki yöntem için ortak formda girilir ve klasik forma geçerken korunur.

## Doğal dil sınırları

Asistan yazımı sadeleştirir ve tanımlı Türkçe kalıplarla çalışır. Yazılan mesajı sessiz çalışma, ortak çalışma veya sosyal çalışma ihtiyacına göre sınıflandırmaya çalışır. Tarih, saat, süre ve kişi bilgisi klasik form alanlarında doğrulanır. “İlk tek olucam ama sonra arkadaşlarım da gelicek” ve “Başta tek çalışacağım, sonradan arkadaşlarım katılacak” gibi konuşma dilindeki aşamalı katılım anlatımları uygun bir kat önerisi üretmeyebilir. Model tabanlı anlam çıkarma veya yazım hatalarını bağlamdan düzeltme kapsamı yoktur. Anlaşılmayan mesajda kullanıcıdan açıklama istenir ve klasik form kullanılabilir.

Ortak formdaki seçimler oturumda geçici olarak tutulur. Yer ataması belirli bir başlangıç ve bitiş arasındaki tek kişi sayısına göre yapılır. Sonradan katılan kişileri ayrı zaman aralıklarında modelleyen bir akış bulunmaz. Fiyat, çalışma saatleri ve gerçek müsaitlik hakkında yalnızca doğrulanmış konsept bilgisi kullanılır.
