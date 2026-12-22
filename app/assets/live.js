const floors=['Giriş & Bahçe','1. Kat','2. Kat']
const inventory=[
 '<b>Bahçe · ZK-M09–12</b> · Açık ortak alan, toplam 15 kişi<br>Yalnızca kişi sayın kadar yer ayrılır · 1–15 kişi',
 '<b>Kafe alanı · ZK-M01–08</b> · İç mekânda ortak kullanım, toplam 30 kişi<br>Deri Bank & Ortak Meşe · Yalnızca kişi sayın kadar yer ayrılır · 1–30 kişi',
 '<b>Toplantı odaları · K1-O01–04</b> · 4 ayrı ses yalıtımlı & projeksiyonlu oda<br>1–6 kişi (önerilen 4–6) · 1 saat ₺320 · 5 saatlik paket ₺1.400 (çoklu oturum)',
 '<b>Grup masaları · K1-DNM01–30</b> · 5 ortak masa, her biri 6 kişilik (30 yer)<br>Birlikte gelenler aynı masada kalır · Bireysel veya 1–6 kişi · Tekli ₺140 · 4’lü paket ₺480',
 '<b>Sessiz çalışma alanı · K2-M01–40</b> · 40 tek kişilik sessiz masa<br>Pencere (7) · Duvar (7) · Orta uzun (26) · Yalnızca bireysel · 60 şifreli dolap (D-01–60)'
]
const tariffs='Günlük ₺120 · Gece (23.00–07.00) ₺100<br>Giriş + Çay ₺150 · Filtre Kahve ile ₺180 · Özel Kahve ile ₺220'
const areas=['bahce','zemin','toplanti','bir','iki']
const maxParties=[15,30,6,6,1]
const labels=['Giriş & Bahçe · Bahçe','Giriş & Bahçe · Kafe alanı','1. Kat · Toplantı odaları','1. Kat · Grup masaları','2. Kat · Sessiz çalışma alanı']
const areaHero=['garden','ground','rooms','exam','quiet']
const statusNames={held:'Geçici olarak ayrıldı',pending:'Yönetici onayı bekleniyor',confirmed:'Onaylandı',expired:'Süresi doldu',cancelled:'İptal edildi',rejected:'Reddedildi'}
const live=r=>['held','pending','confirmed'].includes(r.status)&&r.end>now()
const current=()=>user.res.find(r=>live(r)&&r.status==='confirmed'&&r.start<=now())
const next=()=>current()||user.res.filter(live).sort((a,b)=>a.start-b.start)[0]
const avatar=()=>'<div class="avatar">'+(user.photo?'<img src="'+user.photo+'" alt="">':esc(user.name[0]))+'</div>'
const today=()=>new Date(now()+3*hour).toISOString().slice(0,10)
const instant=p=>Date.parse(p.date+'T'+p.time+':00+03:00')
let plan,kind,attempt,offset=0,aiMode=null,aiBusy=false

function nextSlot(extraMin=0){
 const base=Math.ceil((now()+60000)/1800000)*1800000+extraMin*60000
 const iso=new Date(base+3*hour).toISOString()
 return {date:iso.slice(0,10),time:iso.slice(11,16)}
}
function resetPlan(){
 level=1;kind=2;attempt=null
 const s=nextSlot()
 plan={date:s.date,time:s.time,minutes:60,party:4}
}
function pickFloor(i){
 level=i;kind=[1,2,4][i];plan.party=[2,4,1][i];render()
}
function validPlan(p){
 const idxA=areas.indexOf(p?.area)
 return idxA>=0&&Number.isFinite(instant(p))&&instant(p)>=now()&&p.minutes>=30&&p.minutes<=240&&p.minutes%30===0&&Number.isInteger(p.party)&&p.party>0&&p.party<=maxParties[idxA]
}
async function api(path,data,headers={},method=data?'POST':'GET'){
 let response
 try{response=await fetch(path,{method,headers:{...headers,...(data&&{'Content-Type':'application/json'})},body:data?JSON.stringify(data):undefined,cache:'no-store',signal:AbortSignal.timeout(45000)})}
 catch{throw Error('Bağlantı kurulamadı. Kayıtlarını kontrol et.')}
 const t=Date.parse(response.headers.get('X-Odak-Server-Time'))
 if(Number.isFinite(t))offset=t-Date.now()
 const result=await response.json().catch(()=>null)
 if(!response.ok||!result)throw Error(result?.error?.message||'İşlem tamamlanamadı ('+response.status+').')
 return result
}
function floorMap(lvl,k){
 if(lvl===0){
  return '<div class="floor-map">'+
   '<div class="fm-head"><span>Giriş & Bahçe · Mimari Yerleşim</span><small>Dokunarak alan seç</small></div>'+
   '<div class="fm-ground">'+
   btn('<b>Kafe alanı</b><small>ZK-M01–08 · 30 kişi</small>',()=>{kind=1;plan.party=Math.min(30,Math.max(1,plan.party||2));render()},'fm-room'+(k===1?' on-zone':''))+
   btn('<b>Bahçe</b><small>ZK-M09–12 · 15 kişi</small>',()=>{kind=0;plan.party=Math.min(15,Math.max(1,plan.party||2));render()},'fm-room'+(k===0?' on-zone':''))+
   '</div>'+
   '<small class="fm-foot">Deri Bank (2) · Ortak Meşe (6) · Ahşap Bahçe (4) · Self-Servis Kafe Barı</small></div>'
 }
 if(lvl===1){
  return '<div class="floor-map">'+
   '<div class="fm-head"><span>1. Kat · Mimari Yerleşim</span><small>Dokunarak alan seç</small></div>'+
   '<div class="fm-rooms '+(k===2?'lit':'')+'">'+
   each(['K1-O01','K1-O02','K1-O03','K1-O04'],c=>btn('<b>'+c+'</b><small>Oda</small>',()=>{kind=2;plan.party=4;render()},'fm-room'+(k===2?' on-zone':'')))+
   '</div>'+
   '<div class="fm-tables '+(k===3?'lit':'')+'">'+
   each(['G1','G2','G3','G4','G5'],(c,i)=>btn('<b>'+c+'</b><small>6 yer</small>',()=>{kind=3;plan.party=2;render()},'fm-table'+(k===3?' on-zone':'')))+
   '</div>'+
   '<small class="fm-foot">4 projeksiyonlu ses yalıtımlı oda · 5 ortak grup masası (K1-DNM01–30)</small></div>'
 }
 return '<div class="floor-map">'+
  '<div class="fm-head"><span>2. Kat · Derin Odak</span><small>40 tek kişilik sessiz masa</small></div>'+
  '<div class="fm-k2">'+
  '<div class="fm-zone lit-k2"><b>Pencere</b><small>K2-M01–07</small><span>7 masa</span></div>'+
  '<div class="fm-zone mid lit-k2"><b>Orta Uzun</b><small>K2-M15–40</small><span>26 masa</span></div>'+
  '<div class="fm-zone lit-k2"><b>Duvar</b><small>K2-M08–14</small><span>7 masa</span></div>'+
  '</div>'+
  btn(icon('lock-keyhole')+'<span><b>60 Şifreli Dolap</b> · D-01–D-60</span>'+icon('chevron-right'),'locker','fm-locker')+
  '</div>'
}
function tariffCard(){
 return '<span class="kicker sec-kicker">GİRİŞ TARİFESİ</span><div class="tariff-card">'+
  '<div class="tf-top"><div><small>Günlük Giriş</small><b>₺120</b><span>07:00 – 23:00</span></div><div><small>Gece Girişi</small><b>₺100</b><span>23:00 – 07:00</span></div></div>'+
  '<div class="tf-list">'+
  '<div><span>Giriş + Büyük Demleme Çay</span><b>₺150</b></div>'+
  '<div><span>Giriş + Filtre Kahve</span><b>₺180</b></div>'+
  '<div><span>Giriş + Özel Kahve</span><b>₺220</b></div>'+
  '</div></div>'
}
function vibeStrip(){
 return '<div class="vibe-strip">'+
  btn('Derin Sessizlik',()=>{level=2;kind=4;plan.party=1;render()},'vibe-btn'+(level===2?' on':''))+
  btn('Ekip & Sunum',()=>{level=1;kind=2;plan.party=4;render()},'vibe-btn'+(level===1&&kind===2?' on':''))+
  btn('Kafe & Bahçe',()=>{level=0;kind=1;plan.party=2;render()},'vibe-btn'+(level===0?' on':''))+
 '</div>'
}
function reservationForm(){
 if(!plan)resetPlan()
 const head=row(title('Rezervasyon')+btn('Kayıtlarım','reservations'))+vibeStrip()+chips(floors,level,pickFloor)
 if(!plan.date)plan.date=today()
 const times=range(48).map(i=>pad(i>>1)+':'+(i%2?'30':'00'))
 if(plan.time&&!times.includes(plan.time)){times.push(plan.time);times.sort()}
 if(!plan.time||!Number.isFinite(instant(plan))||instant(plan)<now())plan.time=times.find(time=>instant({...plan,time})>=now())||''
 const maxP=maxParties[kind]||1
 plan.party=Math.min(maxP,Math.max(1,plan.party||1))
 const durOpts=[30,60,90,120,180,240]
 if(!durOpts.includes(plan.minutes)){durOpts.push(plan.minutes);durOpts.sort((a,b)=>a-b)}
 const durLabel=m=>m<60?m+' dk':(m%60?(m/60).toFixed(1).replace('.',',')+' sa':(m/60)+' sa')
 const durPicker='<label>Süre</label><div class="dur-grid">'+each(durOpts,m=>btn(durLabel(m),()=>{plan.minutes=m;render()},'dur-chip'+(plan.minutes===m?' on':'')))+'</div>'
 const partyPicker=kind===4?
  '<div class="party-bar"><span>Kişi sayısı</span><b>1 kişi · Sessiz masa</b></div>':
  '<div class="party-bar"><span>Kişi sayısı</span><div class="stepper">'+btn(icon('minus'),()=>{if(plan.party>1){plan.party--;render()}},'step-btn','Azalt')+'<b>'+plan.party+' kişi</b>'+btn(icon('plus'),()=>{if(plan.party<maxP){plan.party++;render()}},'step-btn','Artır')+'</div></div>'
 const subChips=level===0?
  chips(['Bahçe (15 kişi)','Kafe alanı (30 kişi)'],kind,i=>{kind=i;plan.party=Math.min(maxParties[i],Math.max(1,plan.party||2));render()}):
  level===1?chips(['Toplantı odaları (4)','Grup masaları (30)'],kind-2,i=>{kind=i+2;plan.party=i?2:4;render()}):''
 const heroSub=level===0?(kind===0?'Giriş & Bahçe · Açık Alan':'Giriş & Bahçe · Kafe Alanı'):level===1?'1. Kat · Üretim & Grup Çalışması':'2. Kat · Derin Odak'
 return head+subChips+
 hero(areaHero[kind],heroSub)+
 floorMap(level,kind)+
 card('<div class="info-note">'+inventory[kind]+'</div>')+
 card(form(grid(field('Tarih','date','date',plan.date,'required min="'+today()+'"')+'<div><label>Saat</label>'+btn('<span>'+(plan.time||'Saat seç')+'</span>'+icon('clock'),openDial,'timeField','Saat seç')+'</div>')+
 durPicker+partyPicker+
 small('Yer kodunu sistem otomatik atar. Geçmiş saat seçilemez, en fazla 4 saat.'),'Özeti gör',()=>{if(!validPlan({...plan,area:areas[kind]}))return toast('Geçmiş olmayan bir tarih ve saat seç.');go('review')}))+
 (level===0?link('Kafe Menüsüne Git','cafe','coffee','Self-servis bar · Giriş & Bahçe'):'')+
 tariffCard()
}
document.onchange=e=>{
 if(page!=='reserve')return
 const {name,value}=e.target
 if(!plan||!Object.hasOwn(plan,name))return
 if(name==='date'){
  plan.date=value||today()
  if(!plan.time||!Number.isFinite(instant(plan))||instant(plan)<now()){
   plan.time=range(48).map(i=>pad(i>>1)+':'+(i%2?'30':'00')).find(time=>instant({...plan,time})>=now())||''
  }
  render()
  return
 }
 plan[name]=name==='time'?value:Number(value)
}
function review(){
 const a=instant(plan),profile=user.email===demo?{}:user
 return title('Rezervasyon özeti')+
  '<div class="bill"><div class="row"><b>'+labels[kind]+'</b><span class="pill-light">'+plan.party+' kişi</span></div>'+
  '<div class="sum"><p>'+date(a)+' – '+date(a+60000*plan.minutes)+'</p><small>Süre · '+plan.minutes+' dk</small></div></div>'+
  card((user.email===demo?'<div class="status-box">Sunum hesabında canlı CRM ve QR kartı için gerçek ad ve e-posta adresini gir.</div>':'')+form(each(range(plan.party),i=>{
  const u=i?{}:profile
  return (plan.party>1?'<h3>'+(i+1)+'. katılımcı</h3>':'')+field('Ad Soyad','name'+i,'text',u.name,'required maxlength=55')+field('E-posta','email'+i,'email',u.email,'required maxlength=100')+field('Telefon · isteğe bağlı','tel'+i,'tel',u.tel,'placeholder="05xx xxx xx xx"')
  })+small('Bilgiler ODAK CRM’e canlı iletilir. Onay ve QR giriş kartı gerçek e-posta adresine gönderilir.')+'<div role="status" id="progress"></div>','Canlı rezervasyon gönder',submitPlan))
}
const endpoint=r=>'/api/reservations/'+encodeURIComponent(r.id)
function updateRecord(r,data){
 if(!Object.hasOwn(statusNames,data.status))throw Error('Rezervasyon durumu okunamadı.')
 Object.assign(r,{status:data.status,place:data.place_code||r.place,start:Date.parse(data.starts_at)||r.start,end:Date.parse(data.ends_at)||r.end})
 store.save()
}
function showProgress(text,isErr=false){
 const msg=$('#progress')
 if(!msg)return
 msg.className=isErr?'alert-box':'status-box'
 msg.textContent=text
}
async function submitPlan(d){
 const p={...plan,area:areas[kind]}
 if(!validPlan(p))return showProgress('Saat veya süre geçersiz. Geri dönerek seçimini yenile.',true)
 const participants=range(p.party).map(i=>{
  let tel=(d['tel'+i]||'').replace(/[\s()+-]/g,'').replace(/^(90|0)(?=5\d{9}$)/,'')
  return {name:d['name'+i].trim(),channel:'email',value:d['email'+i].trim().toLowerCase(),alternate:tel?'90'+tel:null}
 })
 if(participants.some(x=>!/\S+\s+\S+/.test(x.name)||!/^.+@.+\..+$/.test(x.value)||x.value.endsWith('.example')||x.alternate&&!/^905\d{9}$/.test(x.alternate))||new Set(participants.map(x=>x.value)).size!==p.party)return showProgress('Ad soyadı, geçerli ve birbirinden farklı gerçek e-posta adreslerini kontrol et.',true)
 const fingerprint=JSON.stringify(p)
 if(attempt?.fingerprint!==fingerprint)attempt={fingerprint,key:btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')}
 try{
  showProgress('Müsaitlik kontrol ediliyor…')
  if(attempt.record && !live(attempt.record))throw Error('Yer tutma süresi doldu. Yeniden saat seç.')
  if(!attempt.record){
   if(!(await api('/api/availability',p)).available)return showProgress('Seçilen saatte boş yer yok. Başka bir saat veya alan dene.',true)
   if(!validPlan(p))return showProgress('Başlangıç saati geçti.',true)
   const h=await api('/api/holds',p,{'Idempotency-Key':attempt.key})
   if(!h.reference||!h.place_code)throw Error('Yer kodu alınamadı.')
   const r={id:h.reference,count:p.party,start:instant(p),end:instant(p)+p.minutes*60000}
   attempt.record=r;user.res.unshift(r);updateRecord(r,h)
  }
  const r=attempt.record
  showProgress(r.place+' · Rezervasyon talebi CRM’e gönderiliyor…')
  if(r.status==='held'&&!validPlan(p))throw Error('Başlangıç saati geçti.')
  if(r.status==='held')updateRecord(r,await api(endpoint(r)+'/submit',{participants}))
  chosen=r;attempt=null;finish('receipt');setTimeout(refresh,0)
 }catch(err){showProgress(err.message+(attempt?.record?' Kayıtlarım bölümünden durumu kontrol edebilirsin.':''),true)}
}
const cards=new WeakMap(),errors=new WeakMap()
let polling=false
async function refresh(){
 if(locked||polling||!user)return
 const owner=user
 polling=true
 try{
  for(const r of owner.res.filter(live)){
   if(locked||owner!==user)break
   const previous=r.status,problem=errors.get(r),before=cards.has(r)
   try{
    const result=await api(endpoint(r))
    if(owner!==user||locked)break
    updateRecord(r,result)
    if(r.status==='confirmed'&&!cards.has(r)){
     const data=await api(endpoint(r)+'/entry-cards')
     if(!data.cards?.length)throw Error('Kart henüz hazır değil.')
     cards.set(r,data.cards)
    }
    errors.delete(r)
   }catch(e){errors.set(r,e.message)}
   if(owner===user&&!locked&&['receipt','ticket','reservations','home','session'].includes(page)&&(previous!==r.status||problem!==errors.get(r)||before!==cards.has(r)))render()
  }
 }finally{polling=false}
}
async function cancel(r){
 if(locked||polling)return toast('Durum güncelleniyor, tekrar dene.')
 if(!confirm(r.place+' rezervasyonu iptal edilsin mi?'))return
 locked=true
 try{updateRecord(r,await api(endpoint(r),null,{},'DELETE'));cards.delete(r);errors.delete(r);toast('Rezervasyon iptal edildi.');render()}
 catch(e){toast(e.message)}finally{locked=false}
}
function ticket(r){
 if(!r)return '<div class="phys-ticket"><div class="pt-top"><span class="kicker">GİRİŞ BİLETİ</span><h3>Aktif kayıt yok</h3><small>Bahçe, Kafe alanı, 1. veya 2. kattaki çalışma alanlarından yer ayırarak QR giriş biletini alabilirsin.</small></div><div class="ticket-perf"></div><div class="pt-bot">'+cta('Yer Ayır','reserve')+'</div></div>'
 const badgeCls=r.status==='confirmed'?'ok':r.status==='cancelled'||r.status==='rejected'||r.status==='expired'?'full':'warn'
 const qrBlock=live(r)&&r.status==='confirmed'?(each(cards.get(r)||[],c=>'<div class="pass"><b>'+esc(c.name)+'</b><img alt="QR giriş kartı" src="'+esc(c.image)+'"><output>'+esc(c.manual)+'</output>'+btn(icon('download')+' Bileti İndir (PNG)',()=>downloadTicketPng({code:c.manual,title:r.place+' · '+c.name,subtitle:date(r.start)+' – '+date(r.end),imgSrc:c.image}),'ghost')+'</div>')||small('QR giriş kartı hazırlanıyor…')):''
 return '<div class="phys-ticket"><span class="ticket-sheen" aria-hidden="true"></span><div class="pt-top">'+
  row('<span class="kicker">ODAK 10,5 BİLET</span><span class="badge '+badgeCls+'">'+statusNames[r.status]+'</span>')+
  '<h3>'+esc(r.place)+' · '+r.count+' kişi</h3>'+
  '<p>'+date(r.start)+' – '+date(r.end)+'</p>'+small('Referans: '+esc(r.id))+
  (errors.has(r)?'<div class="alert-box">'+esc(errors.get(r))+'</div>':'')+
  '</div><div class="ticket-perf"></div><div class="pt-bot">'+
  qrBlock+
  (live(r)?row(btn(icon('refresh-cw')+' Yenile',refresh,'ghost')+btn('İptal et',()=>cancel(r),'ghost red')):small('Kayıt durumu: '+statusNames[r.status]))+
  '</div></div>'
}

let conversation,recorder=null,recStream=null,recChunks=[],recTimer=null,listening=false,transcribing=false
function stopVoice(sendAudio=false){
 clearTimeout(recTimer);recTimer=null
 if(recorder&&recorder.state!=='inactive'){
  recorder._send=sendAudio
  try{recorder.stop()}catch{}
  return
 }
 if(recStream){recStream.getTracks().forEach(t=>t.stop());recStream=null}
 recorder=null;listening=false
}
function syncVoiceUI(textVal){
 const inp=$('[name=msg]'),mb=$('.mic-btn')
 if(inp){
  if(textVal!==undefined)inp.value=textVal
  inp.placeholder=transcribing?'Sesin yazıya dökülüyor…':listening?'Konuşabilirsin…':'Mesajını yaz…'
 }
 if(mb){
  mb.disabled=aiBusy||transcribing
  mb.classList.toggle('listening',listening)
  mb.setAttribute('aria-label',listening?'Kaydı bitir ve metne dök':'Sesle yaz')
 }
}
async function toggleVoice(){
 if(aiBusy||transcribing)return
 if(listening){stopVoice(true);return}
 if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){
  return toast('Bu tarayıcıda mikrofon kaydı desteklenmiyor.','err')
 }
 let stream
 try{stream=await navigator.mediaDevices.getUserMedia({audio:true})}
 catch(e){
  const msg=e?.name==='NotAllowedError'?'Mikrofon izni verilmedi. Adres çubuğundan izin ver.':
   e?.name==='NotFoundError'?'Bilgisayarda aktif mikrofon bulunamadı.':
   'Mikrofon açılamadı. Tekrar dene.'
  return toast(msg,'err')
 }
 recStream=stream;recChunks=[]
 const savedDraft=$('[name=msg]')?.value||''
 const mime=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus','audio/mp4'].find(t=>{
  try{return MediaRecorder.isTypeSupported(t)}catch{return false}
 })||''
 let mr
 try{mr=new MediaRecorder(stream,mime?{mimeType:mime}:undefined)}
 catch{mr=new MediaRecorder(stream)}
 mr._send=true
 mr.ondataavailable=e=>{if(e.data&&e.data.size>0)recChunks.push(e.data)}
 mr.onstop=()=>{
  const shouldSend=mr._send
  const chunks=recChunks
  const draft=$('[name=msg]')?.value??savedDraft
  recChunks=[]
  if(recStream){recStream.getTracks().forEach(t=>t.stop());recStream=null}
  recorder=null;listening=false;clearTimeout(recTimer);recTimer=null
  if(page==='chat'||page==='ai'){render();syncVoiceUI(draft)}
  if(!shouldSend)return
  if(!chunks.length)return toast('Ses kaydı alınamadı, tekrar dene.','err')
  const blob=new Blob(chunks,{type:mr.mimeType||mime||'audio/webm'})
  if(blob.size<350)return toast('Ses kaydı çok kısa, konuşup tekrar dene.','err')
  const fr=new FileReader()
  fr.onload=()=>{
   const b64=String(fr.result||'').split(',')[1]||''
   if(b64)transcribeAudio(b64,blob.type||'audio/webm')
   else toast('Ses dosyası hazırlanamadı.','err')
  }
  fr.onerror=()=>toast('Ses dosyası okunamadı.','err')
  fr.readAsDataURL(blob)
 }
 recorder=mr
 mr.start()
 listening=true
 if(page==='chat'||page==='ai'){render();syncVoiceUI(savedDraft)}
 recTimer=setTimeout(()=>{if(listening)stopVoice(true)},25000)
}
async function transcribeAudio(audioBase64,mimeType){
 if(transcribing)return
 transcribing=true
 syncVoiceUI()
 try{
  const result=await api('/api/ai-transcribe',{audio:audioBase64,mimeType})
  const txt=String(result.text||'').trim()
  if(!txt){
   toast('Konuşma algılanamadı, mikrofona yakın konuşup tekrar dene.','err')
   return
  }
  const inp=$('[name=msg]')
  if(inp){
   inp.value=inp.value.trim()?inp.value.trim()+' '+txt:txt
   inp.focus()
  }
  toast('Sesin yazıya çevrildi.','ok')
 }catch(e){
  toast('Ses yazıya çevrilemedi: '+e.message,'err')
 }finally{
  transcribing=false
  syncVoiceUI()
 }
}
function normalizePlan(raw){
 if(!raw||!areas.includes(raw.area))return null
 const idxA=areas.indexOf(raw.area)
 const dateStr=raw.date,timeStr=raw.time
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr||''))||!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(timeStr||'')))return null
 const minutes=Math.min(240,Math.max(30,Math.round((Number(raw.minutes)||60)/30)*30))
 const party=Math.min(maxParties[idxA],Math.max(1,Number(raw.party)||1))
 return {area:raw.area,date:dateStr,time:timeStr,minutes,party}
}
function applyChatPlan(p,directReview=true){
 const idxArea=areas.indexOf(p.area)
 if(idxArea<0)return go('reserve')
 go('reserve')
 level=idxArea<=1?0:idxArea<=3?1:2
 kind=idxArea
 plan={date:p.date,time:p.time,minutes:p.minutes,party:Math.min(maxParties[idxArea],Math.max(1,p.party||1))}
 attempt=null
 if(directReview&&validPlan({...plan,area:p.area}))go('review')
 else render()
}
function renderPlanCard(p){
 const idxArea=areas.indexOf(p.area)
 if(idxArea<0)return ''
 const startMs=instant(p)
 const ok=validPlan(p)
 const rangeTxt=Number.isFinite(startMs)?(date(startMs)+' – '+date(startMs+p.minutes*60000)):(p.date+' · '+p.time)
 return '<div class="plan-card"><div class="row"><span class="plan-tag">'+icon('calendar-days')+' Rezervasyon Planı</span><span class="pill-light">'+p.minutes+' dk · '+p.party+' kişi</span></div>'+
  '<strong>'+labels[idxArea]+'</strong><small>'+rangeTxt+'</small>'+
  '<div class="plan-actions">'+
  btn(ok?'Bu Planla Rezervasyona Geç':'Saati Seç & Devam Et',()=>applyChatPlan(p,ok),'cta')+
  (ok?btn('Düzenle',()=>applyChatPlan(p,false),'ghost'):'')+
  '</div></div>'
}
function renderWidget(w){
 if(!w||!w.type)return ''
 if(w.type==='cafe'&&Array.isArray(w.items)&&w.items.length){
  const items=w.items.filter(id=>Number.isInteger(id)&&id>=0&&id<menu.length).slice(0,3)
  if(!items.length)return ''
  return '<div class="gen-card"><div class="row"><span class="gen-tag">'+icon('coffee')+' Kafe Önerisi</span><span class="badge free">Self-servis</span></div>'+
   '<div class="gen-cafe-list">'+each(items,id=>
    '<div class="gen-cafe-row"><img src="assets/cafe_'+id+'.jpg" alt=""><div><b>'+esc(menu[id])+'</b><small>'+money(cost[id])+'</small></div>'+
    btn(icon('plus')+' Ekle',()=>{addCart(id,1);toast(menu[id]+' sepete eklendi.','ok');render()},'gen-add')+'</div>'
   )+'</div>'+
   btn('Sepete Git ('+cartCount()+')','cart','gen-cta')+'</div>'
 }
 if(w.type==='pomodoro'){
  const mins=Math.min(120,Math.max(5,Number(w.minutes)||25))
  return '<div class="gen-card gen-focus"><div class="row"><span class="gen-tag">'+icon('timer')+' Derin Odak</span><span class="pill-light">'+mins+' dk</span></div>'+
   '<strong>Pomodoro Oturumu</strong><small>Tek tıkla sayacı ve günlük odak halkanı başlat.</small>'+
   btn(icon('play')+' '+mins+' dk Odak Başlat',()=>{user.minutes=mins;user.until=now()+mins*60000;user.left=null;store.save();go('timer');toast(mins+' dk odak başladı!','ok')},'cta')+'</div>'
 }
 if(w.type==='prices'){
  return '<div class="gen-card"><div class="row"><span class="gen-tag">'+icon('sparkles')+' Paketler & Tarifeler</span><span class="badge muted">Bandırma 7/24</span></div>'+
   '<div class="gen-price-grid">'+
   '<div><small>Günlük Giriş</small><b>₺120</b></div>'+
   '<div><small>Gece (23–07)</small><b>₺100</b></div>'+
   '<div><small>Grup Odası</small><b>₺320/sa · 5 sa ₺1.400</b></div>'+
   '<div><small>2. Kat Dolap</small><b>₺350/ay</b></div>'+
   '</div>'+
   '<div class="gen-actions">'+btn('Yer Ayır','reserve','gen-cta')+btn('Dolaplar','locker','ghost')+'</div></div>'
 }
 return ''
}
async function sendPrompt(text){
 if(aiBusy)return
 const clean=String(text||'').trim()
 if(!clean)return
 aiBusy=true
 const turn={q:clean,a:null,plan:null,widget:null}
 ;(user.dialog??=[]).push(turn)
 store.save()
 render()
 try{
  const config=await api('/api/health')
  aiMode='Canlı Asistan'
  let result,suggestedPlan=null,suggestedWidget=null
  if(config.ai){
   const history=(user.dialog||[]).slice(0,-1).filter(m=>m.a).slice(-6).flatMap(m=>[{role:'user',parts:[{text:m.q}]},{role:'model',parts:[{text:m.a}]}])
   history.push({role:'user',parts:[{text:clean}]})
   result=await api('/api/ai-chat',{contents:history})
   suggestedPlan=normalizePlan(result.plan)
   suggestedWidget=suggestedPlan?null:(result.widget||null)
  }else{
   if(!conversation)conversation={session:crypto.randomUUID(),draft:Object.fromEntries(['area','date','time','minutes','party','purpose','environment','later'].map(k=>[k,null])),pending:null}
   result=await api('/api/assistant/turn',{...conversation,message:clean})
   conversation.draft=result.draft;conversation.pending=result.pending||result.missing?.[0]||null
   suggestedPlan=normalizePlan(result.draft)
  }
  if(!result.reply)throw Error('Yanıt alınamadı.')
  turn.a=result.reply
  turn.plan=suggestedPlan
  turn.widget=suggestedWidget
  store.save()
 }catch(e){
  turn.a='Bağlantı sorunu: '+e.message
  turn.error=true
  store.save()
 }finally{
  aiBusy=false
  render()
 }
}
async function askAI({msg}){
 const input=$('[name=msg]')
 if(input)input.value=''
 await sendPrompt(msg)
}
function formatAnswer(s){
 return esc(s)
  .replace(/\*\*([^*\n]+)\*\*/g,'<b>$1</b>')
  .replace(/(^|\n)[ \t]*[*-][ \t]+/g,'$1• ')
  .replace(/`/g,'')
}
function chatTurn(m){
 const userBubble='<div class="bubble user"><p>'+esc(m.q)+'</p></div>'
 if(m.a===null){
  return userBubble+'<div class="bubble bot typing"><span class="bot-dot">'+icon('sparkles')+'</span><div class="bubble-body"><span class="dots" aria-label="Yazıyor"><i></i><i></i><i></i></span></div></div>'
 }
 const cardHtml=m.plan?renderPlanCard(m.plan):(m.widget?renderWidget(m.widget):'')
 return userBubble+'<div class="bubble bot'+(m.error?' err':'')+'"><span class="bot-dot">'+icon('sparkles')+'</span><div class="bubble-body"><p class="answer">'+formatAnswer(m.a)+'</p>'+cardHtml+'</div></div>'
}
function chatScreen(){
 const dialog=user.dialog||[]
 const starters=['Yarın 15:00 · 2. kat 2 saat ayarla','Soğuk bir içecek öner','25 dk odak başlat','Giriş ve oda fiyatları neler?']
 return '<div class="chat-wrap">'+
  row('<div>'+title('ODAK AI')+small(aiMode||'Canlı Mekan & Rezervasyon Asistanı')+'</div>'+btn('Yeni sohbet',()=>{conversation=null;user.dialog=[];store.save();render()},'ghost'))+
  '<div class="chat-feed">'+
  (!dialog.length?
   '<div class="bubble bot"><span class="bot-dot">'+icon('sparkles')+'</span><div class="bubble-body"><p>Sohbet hazır. Kat durumu, fiyatlar veya yer ayırtma için yazabilir ya da mikrofona basıp konuşabilirsin.</p></div></div>'+
   '<div class="starter-list">'+each(starters,s=>btn(s,()=>sendPrompt(s),'starter'))+'</div>':
   each(dialog,chatTurn))+
  '</div>'+
  (listening?'<div class="voice-bar"><span class="v-wave"><i></i><i></i><i></i><i></i></span><span>Dinleniyor… bitince mikrofona tekrar bas</span></div>':'')+
  '<form class="composer" data-submit="'+bind(askAI)+'"><input name="msg" type="text" placeholder="'+(transcribing?'Sesin yazıya dökülüyor…':listening?'Konuşabilirsin…':'Mesajını yaz…')+'" required maxlength="500" autocomplete="off" '+(aiBusy?'disabled':'')+'>'+btn(icon('mic'),toggleVoice,'mic-btn'+(listening?' listening':''),listening?'Kaydı bitir ve metne dök':'Sesle yaz')+'<button class="send-btn" aria-label="Gönder" '+(aiBusy?'disabled':'')+'>'+icon('send')+'</button></form>'+
  '</div>'
}

let floorSnapshot,checkingFloors=false
function paintFloors(){
 const box=$('#floor-window')
 if(!box||!floorSnapshot)return
 const {time,end,states}=floorSnapshot
 box.textContent=time+'–'+end+' · Canlı'
 states.forEach((state,i)=>{
  const target=$('#space'+i)
  if(!target)return
  target.textContent=state===true?'Müsait':state===false?'Dolu':'Veri yok'
  target.className='badge '+(state===true?'ok':state===false?'full':'muted')
 })
}
async function checkFloors(){
 if(document.hidden||page!=='home'||!user)return
 paintFloors()
 if(checkingFloors||(floorSnapshot&&now()-floorSnapshot.updated<60000))return
 checkingFloors=true
 try{
  const startMs=Math.ceil((now()+60000)/60000)*60000
  const iso=new Date(startMs+3*hour).toISOString()
  const dateStr=iso.slice(0,10),timeStr=iso.slice(11,16)
  const endStr=new Date(startMs+3*hour+1800000).toISOString().slice(11,16)
  const states=await Promise.all(areas.map(async area=>{
   try{return (await api('/api/availability',{area,date:dateStr,time:timeStr,minutes:30,party:1})).available}
   catch{return null}
  }))
  floorSnapshot={date:dateStr,time:timeStr,end:endStr,states,updated:now()}
  paintFloors()
 }finally{checkingFloors=false}
}
function openSpace(i){
 go('reserve')
 level=i<=1?0:i<=3?1:2;kind=i;plan.party=[2,2,4,2,1][i];plan.minutes=60
 if(floorSnapshot&&instant(floorSnapshot)>now()){
  plan.date=floorSnapshot.date;plan.time=floorSnapshot.time
 }
 render()
}
function floorSummary(){
 const rows=[
  ['Bahçe','Giriş & Bahçe · Açık alan · 15 kişi',0,'f0'],
  ['Kafe alanı','Giriş & Bahçe · İç ortak alan · 30 kişi',1,'f0'],
  ['1. Kat · Toplantı odaları','Projeksiyonlu · 4 oda · 4–6 kişi',2,'f1'],
  ['1. Kat · Grup masaları','5 ortak masa · 30 yer',3,'f1'],
  ['2. Kat · Sessiz çalışma alanı','Derin Sessizlik · 40 tek kişilik masa',4,'f2']
 ]
 return '<div class="kicker-row"><span class="kicker">MEKAN DURUMU</span><small id="floor-window">Canlı</small></div>'+
  each(rows,([label,sub,idxSpace,cls],i)=>
  btn('<div><strong>'+label+'</strong><small>'+sub+'</small></div><span class="badge shimmer" id="space'+i+'">&nbsp;</span>'+icon('chevron-right'),()=>openSpace(idxSpace),'floor '+cls,label))
}
setInterval(checkFloors,15000)
document.addEventListener('visibilitychange',checkFloors)

function openDial(){
 if(!plan.date)plan.date=today()
 const dialog=document.createElement('dialog')
 dialog.className='timePicker'
 dialog.setAttribute('aria-label','Başlangıç saati')
 const fallbackTime=nextSlot().time
 let [h,m]=(/^\d{2}:\d{2}$/.test(plan.time||'')?plan.time:fallbackTime).split(':').map(Number),minutes=false
 const format=()=>pad(h)+':'+pad(m)
 const past=(a,b)=>instant({...plan,time:pad(a)+':'+pad(b)})<now()
 dialog.innerHTML='<small>Başlangıç saati</small><div class="readout"><button type="button" aria-label="Saat"></button> : <button type="button" aria-label="Dakika"></button></div><div class="quick-times"><button type="button" data-q="0">En yakın</button><button type="button" data-q="30">+30 dk</button><button type="button" data-q="60">+1 sa</button></div><div class="dial"></div><small role="status"></small><div class="row"><button type="button" data-act="cancel">Vazgeç</button><button class="accept" type="button" data-act="ok">Tamam</button></div>'
 document.body.append(dialog)
 const hours=dialog.querySelector('[aria-label="Saat"]'),mins=dialog.querySelector('[aria-label="Dakika"]')
 const cancelBtn=dialog.querySelector('[data-act="cancel"]'),accept=dialog.querySelector('[data-act="ok"]')
 const face=dialog.querySelector('.dial'),notice=dialog.querySelector('[role=status]')
 dialog.querySelectorAll('[data-q]').forEach(qb=>{
  qb.onclick=()=>{
   const s=nextSlot(Number(qb.dataset.q))
   plan.date=s.date
   const [nh,nm]=s.time.split(':').map(Number)
   h=nh;m=nm;minutes=false;paint()
  }
 })
 function paint(){
  hours.textContent=pad(h);mins.textContent=pad(m)
  hours.classList.toggle('picked',!minutes);mins.classList.toggle('picked',minutes)
  const val=minutes?m:h,angle=val*(minutes?6:30),radius=!minutes&&(h===0||h>12)?26:41
  face.innerHTML='<div class="hand" style="height:'+radius+'%;transform:rotate('+angle+'deg)"></div>'
  const values=minutes?range(12).map(i=>i*5):range(24)
  if(minutes&&m%5)values.push(m)
  for(const v of values){
   const a=v*Math.PI/(minutes?30:6),r=!minutes&&(v===0||v>12)?26:41
   const b=document.createElement('button')
   b.type='button';b.textContent=pad(v);b.disabled=minutes?past(h,v):past(v,59)
   b.style.left=(50+r*Math.sin(a))+'%';b.style.top=(50-r*Math.cos(a))+'%'
   if(val===v)b.className='picked'
   else if(minutes&&Math.min(Math.abs(m-v),60-Math.abs(m-v))<4)b.style.visibility='hidden'
   b.onclick=()=>choose(v)
   face.append(b)
  }
  accept.disabled=past(h,m)
  notice.textContent=accept.disabled?'Geçmiş saat seçilemez.':minutes?'Dakikayı seç veya ibreyi sürükle.':'Saati seç · 24 saat'
 }
 function choose(v){
  if(minutes){if(past(h,v))return paint();m=v}
  else{if(past(v,59))return paint();h=v;if(past(h,m))m=range(60).find(i=>!past(h,i))??59;minutes=true}
  paint()
 }
 let drag
 face.onpointerdown=e=>{drag=[e.clientX,e.clientY,e.target.closest('button')];face.setPointerCapture(e.pointerId)}
 face.onpointermove=e=>{
  if(!drag||Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<6)return
  const rect=face.getBoundingClientRect(),x=e.clientX-rect.left-rect.width/2,y=e.clientY-rect.top-rect.height/2
  const r=Math.hypot(x,y)/rect.width
  if(r<.14||r>.53)return
  const hand=face.querySelector('.hand')
  hand.style.transform='rotate('+Math.atan2(x,-y)+'rad)'
  hand.style.height=minutes||r>=.335?'41%':'26%'
 }
 face.onpointerup=e=>{
  if(!drag)return
  const rect=face.getBoundingClientRect(),x=e.clientX-rect.left-rect.width/2,y=e.clientY-rect.top-rect.height/2
  drag=null
  const d=Math.hypot(x,y)/rect.width
  if(d<.14||d>.53)return
  const n=minutes?60:12,v=Math.round((Math.atan2(x,-y)/Math.PI/2+1)*n)%n
  choose(minutes?v:d<.335?(v?v+12:0):v||12)
 }
 face.onpointercancel=()=>{drag=null;paint()}
 hours.onclick=()=>{minutes=false;paint()}
 mins.onclick=()=>{minutes=true;paint()}
 cancelBtn.onclick=()=>dialog.close()
 dialog.onclose=()=>dialog.remove()
 accept.onclick=()=>{
  if(past(h,m)){paint();return}
  plan.time=format();dialog.close();render()
 }
 paint();dialog.showModal()
}
