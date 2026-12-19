const oneriler = {
  sessiz: { alan: 'iki', metin: 'İkinci katı öneriyorum. Sessiz çalışma alanı, tek başına odaklanmak ve sınava hazırlanmak için tasarlandı.' },
  grup: { alan: 'bir', metin: 'Birinci katı öneriyorum. Grup çalışma alanı, birlikte çalışmanız için tasarlandı.' },
  sosyal: { alan: 'zemin', metin: 'Zemin katı öneriyorum. Sosyal çalışma alanı, bilgisayarla çalışmak veya kahve molası vermek için daha rahat bir seçenek.' }
};

export function alanOner(metin) {
  const kelimeler = metin.trim().toLocaleLowerCase('tr-TR');
  if (Object.hasOwn(oneriler, kelimeler)) return oneriler[kelimeler];
  if (/grup|arkadaş|birlikte|ekip/.test(kelimeler)) return oneriler.grup;
  if (/sessiz|sınav|tek baş|bireysel|odaklan/.test(kelimeler)) return oneriler.sessiz;
  if (/bilgisayar|kahve|rahat|sosyal|laptop/.test(kelimeler)) return oneriler.sosyal;
  return { metin: 'Sessizce tek başına mı, arkadaşlarınla mı, yoksa kahve alanına yakın bir yerde mi çalışmak istersin?' };
}
