const photo = (number, alt) => ({
  src: 'assets/images/galeri/galeri-' + String(number).padStart(2, '0') + '.webp',
  alt,
});

export const overview = {
  title: 'Bina ve bahçe', photos: [{ src: 'assets/images/galeri/dis-cephe-aksam.webp', alt: 'Geniş cam cepheli Odak 10,5 dış mekân konsepti' }],
  description: 'Geniş cam cepheli üç katı ve açık hava çalışma alanını incele.', features: [],
};
export const information = {
  zemin: { title: 'Zemin kat', photos: [photo(2, 'Cam cephenin yanında ahşap masaların bulunduğu kafe konsepti'), photo(5, 'Ahşap kahve tezgâhı ve espresso makinesi')],
    description: 'Ahşap çalışma masaları, içecek tezgâhı ve bahçeye açılan cam cephe.',
    features: ['30 kişilik ortak kafe alanı', 'İçecek satışı zemin kattaki kafede. İçecekler diğer katlara ve bahçeye götürülebilir.'] },
  bir: { title: 'Birinci kat', photos: [photo(3, 'Ortak masalar ve cam bölmeli toplantı odaları')],
    description: 'Ortak projeler ve sunum provası için grup masaları ile ayrı toplantı odaları.',
    features: ['5 ortak masa · masa başına 6 kişi', '3 toplantı odası · demo envanterinde oda başına 6 kişi', 'Grup çalışma ve toplantı odalarında projeksiyon'] },
  iki: { title: 'İkinci kat', photos: [photo(4, 'Lacivert ayrıntılarla bölmeli bireysel çalışma masaları')],
    description: 'Bölmeli masalar ve bireysel odaklanma için sessiz çalışma alanı.',
    features: ['55 tek kişilik masa', 'Her rezervasyon yalnızca 1 kişi için'] },
  bahce: { title: 'Bahçe', photos: [photo(6, 'Yeşillik ve ahşap masaların yer aldığı açık hava çalışma alanı')],
    description: 'Cam cephenin yanında bitkilerle çevrili, ortak açık hava çalışma alanı.',
    features: ['15 kişilik açık hava alanı', 'İçecekler bahçede tüketilebilir', 'Açık bahçede sigara içilebilir'] },
};
