const dialog = document.querySelector('#galeri-detay');
const dugmeler = [...document.querySelectorAll('.galeri-fotograf')];
const resim = dialog.querySelector('.galeri-detay-gorsel');
const baslik = dialog.querySelector('#galeri-detay-baslik');
const aciklama = dialog.querySelector('.galeri-detay-aciklama');
const sayac = dialog.querySelector('.galeri-sayac');
const duyuru = dialog.querySelector('.galeri-duyuru');
const kapat = dialog.querySelector('.galeri-kapat');
const onceki = dialog.querySelector('.galeri-onceki');
const sonraki = dialog.querySelector('.galeri-sonraki');
let sira = 0;
let fotograflar = [];

function goster(yeniSira) {
  sira = (yeniSira + fotograflar.length) % fotograflar.length;
  const kaynak = fotograflar[sira];
  const kucukResim = kaynak.querySelector('img');
  const kare = kaynak.closest('.galeri-kare');
  resim.width = Number(kucukResim.getAttribute('width'));
  resim.height = Number(kucukResim.getAttribute('height'));
  resim.alt = kucukResim.alt;
  resim.src = kucukResim.src;
  baslik.textContent = kare.querySelector('figcaption').textContent;
  aciklama.textContent = kaynak.dataset.aciklama;
  sayac.textContent = String(sira + 1).padStart(2, '0') + ' / ' + String(fotograflar.length).padStart(2, '0');
  duyuru.textContent = baslik.textContent + '. Görsel ' + (sira + 1) + ', toplam ' + fotograflar.length + '.';
}

dugmeler.forEach((dugme) => {
  dugme.addEventListener('click', () => {
    if (dialog.open) return;
    fotograflar = dugmeler.filter((button) => !button.closest('.galeri-kare').hidden);
    onceki.disabled = sonraki.disabled = fotograflar.length < 2;
    goster(fotograflar.indexOf(dugme));
    // İşaretçiyle açıldığında da tarayıcı kapanışta odağı bu düğmeye döndürür.
    dugme.focus({ preventScroll: true });
    dialog.showModal();
    dialog.scrollTop = 0;
  });
  dugme.disabled = false;
});

kapat.addEventListener('click', () => dialog.close());
onceki.addEventListener('click', () => goster(sira - 1));
sonraki.addEventListener('click', () => goster(sira + 1));

dialog.addEventListener('keydown', (olay) => {
  if (olay.key === 'ArrowLeft' || olay.key === 'ArrowRight') {
    olay.preventDefault();
    goster(sira + (olay.key === 'ArrowLeft' ? -1 : 1));
  } else if (olay.key === 'Tab' && olay.shiftKey && document.activeElement === kapat) {
    olay.preventDefault();
    (sonraki.disabled ? kapat : sonraki).focus();
  } else if (olay.key === 'Tab' && !olay.shiftKey && document.activeElement === sonraki) {
    olay.preventDefault();
    kapat.focus();
  }
});

// Filtre çipleri: 3D maketin kat düğmeleriyle aynı yolu kullanır; fotoğrafların hidden durumu tek kaynaktır.
const filtre = document.querySelector('.galeri-filtre');
if (filtre) {
  const kareler = [...document.querySelectorAll('.galeri-kare')];
  const izgara = document.querySelector('.galeri-izgara');
  const cipler = [...filtre.querySelectorAll('button')];
  const katDugmeleri = [...document.querySelectorAll('.maket-controls [data-area]')];
  const alanOf = (kare) => kare.dataset.galleryArea;

  // Her bölümün ilk fotoğrafı "Tümü" görünümünde geniş (bento) kare olur.
  const goruldu = new Set();
  kareler.forEach((kare) => {
    if (!goruldu.has(alanOf(kare))) { goruldu.add(alanOf(kare)); kare.classList.add('galeri-kare--oncu'); }
  });

  function durumuYansit() {
    const gorunen = kareler.filter((kare) => !kare.hidden);
    const alanlar = new Set(gorunen.map(alanOf));
    const etkin = gorunen.length === kareler.length ? 'tumu' : alanlar.size === 1 ? [...alanlar][0] : 'tumu';
    cipler.forEach((cip) => cip.setAttribute('aria-pressed', String(cip.dataset.filtre === etkin)));
    izgara.dataset.filtre = etkin === 'tumu' ? 'tumu' : 'secili';
  }

  cipler.forEach((cip) => cip.addEventListener('click', () => {
    const alan = cip.dataset.filtre;
    const hedef = alan === 'tumu' ? 'genel' : alan;
    const dugme = katDugmeleri.find((d) => d.dataset.area === hedef);
    if (dugme) dugme.click(); // 3D maket ve kat paneli ile eşleşir; 'genel' hepsini gösterir.
    if (alan === 'genel') kareler.forEach((kare) => { kare.hidden = alanOf(kare) !== 'genel'; });
    durumuYansit();
  }));

  new MutationObserver(durumuYansit).observe(izgara, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  durumuYansit();
  filtre.hidden = false;
}
