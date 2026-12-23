const $=s=>document.querySelector(s), root=$('main'),sys=matchMedia('(prefers-color-scheme:dark)'),dark=()=>db.theme===1||db.theme===2&&sys.matches
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'), low=s=>s.trim().toLocaleLowerCase('tr'),money=n=>(n<0?'−₺':'₺')+Math.abs(n).toLocaleString('tr'),pad=n=>String(n).padStart(2,'0'),date=t=>new Date(t).toLocaleString('tr',{timeZone:'Europe/Istanbul',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}),range=n=>Array.from({length:n},(_,i)=>i),each=(a,f)=>a.map(f).join(''),pic=n=>`assets/img_venue_${n}.jpg`,icon=n=>icons[n]||'',card=s=>`<section>${s}</section>`,grid=s=>`<div class="grid">${s}</div>`,row=s=>`<div class="row">${s}</div>`,title=s=>`<h2>${s}</h2>`,small=s=>`<small>${s}</small>`,hero=(p,s='',c='')=>`<div class="hero ${c}" style="background-image:linear-gradient(180deg,rgba(14,12,10,.12) 0%,rgba(14,12,10,.44) 48%,rgba(14,12,10,.90) 100%),url('${pic(p)}')">${s}</div>`
let page=user?'home':db.intro?'login':'intro',actions=[],historyStack=[],idx=0,reg,checkout,edit,level=1,start,end,zoom=1,view=0,filter=0,search='',product=0,productQty=1,productOpt=0,rentPeriod=0,payMethod=0,useReward=false,readyOrderId=null,tip,otp,tab=0,chosen,locked=false,planBusy=false,kvkkRead=false
function bind(f){return actions.push(typeof f==='string'?()=>go(f):f)-1}
function btn(s,f,c='',label=''){return `<button type=button class="${c}" data-i="${bind(f)}" aria-label="${esc(label||s.replace(/<[^>]+>/g,'').trim())}">${s}</button>`}
const cta=(s,f)=>btn(s,f,'cta'),link=(s,f,i='chevron-right',sub='')=>btn(`${icon(i)}<span>${s}${sub?small(sub):''}</span>${icon('chevron-right')}`,f,'link'),field=(label,name,type='text',value='',attrs='required')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`,select=(label,name,a,v=0)=>`<label>${label}<select name="${name}">${each(a,(s,i)=>`<option value="${i}" ${i==v?'selected':''}>${s}</option>`)}</select></label>`,form=(s,t,f)=>`<form data-submit="${bind(f)}">${s}<button class=cta>${t}</button></form>`,chips=(a,v,f)=>`<div class="chips">${each(a,(s,i)=>btn(s,()=>f(i),i===v?'on':''))}</div>`
document.onclick=e=>{
 const eye=e.target.closest('[data-eye]')
 if(eye){
  const inp=eye.closest('.in-wrap')?.querySelector('input')
  if(inp){const show=inp.type==='password';inp.type=show?'text':'password';eye.innerHTML=icon(show?'eye-off':'eye')}
  return
 }
 const kRow=e.target.closest('#kvkkRow')
 if(kRow&&!kvkkRead){e.preventDefault();openKvkkModal();return}
 let b=e.target.closest('[data-i]');if(b&&!locked)actions[b.dataset.i]()
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const d=$('dialog[open]');if(d)d.close()}})
document.onsubmit=async e=>{e.preventDefault();if(locked)return;locked=true;try{await actions[e.target.dataset.submit](Object.fromEntries(new FormData(e.target)))}finally{locked=false}}
function hideToast(){let a=$('aside');if(a)a.hidden=true;clearTimeout(tip)}
function toast(s,tone=''){let a=$('aside');a.textContent=s;a.className=tone;a.hidden=false;clearTimeout(tip);tip=setTimeout(()=>a.hidden=true,3200)}
const tabs=['home','reserve','ai','cafe','profile'],names=['Ana Sayfa','Rezervasyon','ODAK AI','Kafe','Profil'],symbols=['house','calendar-days','sparkles','coffee','user-round']
function go(p,clear=false){
 hideToast();stopVoice()
 if(clear||tabs.includes(p)||p==='login')historyStack=[]
 else historyStack.push(page)
 if(tabs.includes(p))tab=tabs.indexOf(p)
 if(p==='reserve')resetPlan()
 if(p==='intro')idx=0
 if(p==='payment')payMethod=0
 if(p==='signup')kvkkRead=false
 if(p==='cart'&&!(user?.rewards>0))useReward=false
 filter=0;search='';page=p;render(true)
}
function back(){hideToast();stopVoice();page=historyStack.pop()||(user?tabs[tab]:'login');filter=0;search='';render(true)}
const palettes=[
 {id:'imza',name:'ODAK İmza',sub:'Lacivert · Turuncu · Krem',sw:['#0E3154','#C94C12','#F4EEE3'],tc:['#F4EEE3','#0B1521']},
 {id:'botanik',name:'ODAK Botanik',sub:'Orman Yeşili · Turuncu · Krem',sw:['#154239','#C64D15','#F2EFE7'],tc:['#F2EFE7','#0B1614']},
 {id:'kutuphane',name:'ODAK Kütüphane',sub:'Gece Laciverti · Yeşil · Krem',sw:['#102840','#1A6B55','#F6F1E6'],tc:['#F6F1E6','#0D151E']}
]
function theme(){
 const isDark=dark(), pal=palettes.find(p=>p.id===db.palette)||palettes[0]
 document.documentElement.classList.toggle('dark',isDark)
 document.documentElement.dataset.palette=pal.id
 const meta=$('meta[name="theme-color"]')
 if(meta)meta.content=pal.tc[isDark?1:0]
 let b=$('#mode');if(b)b.innerHTML=icon(isDark?'sun':'moon')
 store.save()
}
sys.onchange=theme
function circadian(){
 const h=new Date(now()+3*hour).getUTCHours()
 if(h>=6&&h<12)return {greet:'Günaydın',tag:'Sabah Odağı',night:false}
 if(h>=12&&h<18)return {greet:'İyi çalışmalar',tag:'Gündüz Odağı',night:false}
 if(h>=18&&h<23)return {greet:'İyi akşamlar',tag:'Akşam Odağı',night:false}
 return {greet:'Gece odağına hoş geldin',tag:'Gece Tarifesi · ₺100',night:true}
}
function paintCapsule(){
 const el=$('#liveCapsule')
 if(!el)return
 const auth=!user||page==='intro'
 let cls='capsule',label='7/24',sig='auth',fn=null
 if(!auth){
  const readyOrd=user.orders.find(o=>phase(o)===2)
  const prepOrd=!readyOrd&&user.orders.find(o=>phase(o)<2)
  const cur=current()
  if(readyOrd){cls='capsule ready';label='Hazır · QR';sig='r:'+readyOrd.id;fn=()=>{order=readyOrd;readyOrderId=null;go('track')}}
  else if(prepOrd){cls='capsule prep';label='Hazırlanıyor';sig='p:'+prepOrd.id+':'+phase(prepOrd);fn=()=>{order=prepOrd;go('track')}}
  else if(user.until&&user.until>now()){const left=clock(user.until-now());cls='capsule focus';label='Odak · '+left;sig='f:'+left;fn=()=>go('timer')}
  else if(cur){const left=clock(Math.max(0,cur.end-now()));cls='capsule seat';label=cur.place+' · '+left;sig='s:'+cur.id+':'+left;fn=()=>go('session')}
  else{const c=circadian();cls=c.night?'capsule seat':'capsule';label=c.night?'Gece · ₺100':'7/24';sig=c.night?'night':'day';fn=()=>go('reserve')}
 }
 if(el.dataset.sig===sig)return
 el.dataset.sig=sig
 el.className=cls
 el.disabled=auth
 el.innerHTML='<em></em>'+esc(label)
 el.onclick=fn
}
function render(move=false){
 actions=[];let auth=!user||page==='intro'
 $('header').innerHTML=`<strong><img class="brand-mark" src="assets/logo_mark.png" alt="">ODAK 10,5</strong><button type=button id="liveCapsule" class="capsule" aria-label="Canlı durum"></button><div style="flex:1"></div><button type=button id=mode aria-label="Tema değiştir" data-i="${bind(()=>{let apply=()=>{db.theme=dark()?0:1;theme();if(page==='settings')render()};document.startViewTransition?document.startViewTransition(apply):apply()})}"></button>`+(auth?'':btn(icon('qr-code'),'ticket','qrbtn','QR'))
 theme()
 $('nav').hidden=auth
 $('nav').style.setProperty('--tab',tab)
 $('nav').innerHTML=auth?'':'<span class="nav-pill" aria-hidden="true"></span>'+each(names,(n,i)=>btn(icon(symbols[i])+n,tabs[i],tab===i?'active':''))
 let y=root.scrollTop
 root.classList.toggle('chat-mode',page==='chat')
 const showBack=!tabs.includes(page)&&!['login','signup','intro'].includes(page)
 root.innerHTML=(showBack?btn(icon('arrow-left')+' Geri',back,'back'):'')+screens[page]()
 if(page==='home'){const st=$('.strip');if(st)st.dataset.live=current()?.id||'';checkFloors()}
 paintReadyBanner()
 paintCafeCartBar()
 paintCapsule()
 root.scrollTop=move?0:y
 if(page==='chat'){const feed=$('.chat-feed');if(feed)feed.scrollTop=feed.scrollHeight;const inp=$('[name=msg]');if(inp&&!aiBusy)inp.focus({preventScroll:true})}
 if(move)root.animate([{opacity:.35,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:280,easing:'cubic-bezier(.16,1,.3,1)'})
 tick()
}
function formatTel(raw){
 const d=String(raw||'').replace(/\D/g,'').replace(/^(90|0)(?=5\d{9}$)/,'').slice(0,10)
 if(d.length<=3)return d
 if(d.length<=6)return d.slice(0,3)+' '+d.slice(3)
 if(d.length<=8)return d.slice(0,3)+' '+d.slice(3,6)+' '+d.slice(6)
 return d.slice(0,3)+' '+d.slice(3,6)+' '+d.slice(6,8)+' '+d.slice(8)
}
async function notifyLogin(u){
 if(!u||!u.email||u.email===demo||u.email.endsWith('.example'))return
 try{
  const res=await fetch('/local-api/login-notify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:u.email,name:u.name}),signal:AbortSignal.timeout(16000)})
  const data=await res.json().catch(()=>null)
  if(res.ok&&data?.ok&&!data.skipped)toast('Giriş güvenlik bildirimi e-postana gönderildi.','ok')
 }catch{}
}
function enter(u,sendLoginNotice=false){
 conversation=null;db.intro=true;store.login(u);reg=null;go('home');setTimeout(refresh,0)
 if(sendLoginNotice)notifyLogin(u)
}
const sample=()=>enter(store.sample(),false),mail=()=>field('E-posta','email','email','','required maxlength=100')
const identity=(u={})=>field('Ad Soyad','name','text',u.name,'required maxlength=55')+
 field('E-posta'+(u.email===demo?' · Kilitli':''),'email','email',u.email,`required maxlength=100 ${u.email===demo?'readonly title="Sunum hesabı e-postası değiştirilemez"':''}`)+
 field('Telefon · +90','tel','tel',formatTel(u.tel),'required inputmode=numeric maxlength=14 placeholder="5xx xxx xx xx"')
function valid(d){
 const rawTel=String(d.tel||'')
 if(/[a-zA-ZğüşıöçĞÜŞİÖÇ]/.test(rawTel))return toast('Telefon numarası yalnızca rakamlardan oluşmalıdır.','err')
 d.name=d.name.trim();d.email=d.email.toLowerCase();d.tel=rawTel.replace(/\D/g,'').replace(/^(90|0)(?=5\d{9}$)/,'')
 if(!/^\S+\s+\S+/.test(d.name)||!/^5\d{9}$/.test(d.tel))return toast('Ad soyad ve 5 ile başlayan 10 haneli telefon gir.','err')
 if(d.email!==user?.email&&(d.email===demo||store.find(d.email)))return toast('Bu e-posta zaten kayıtlı.','err')
 return true
}
const policy="<b>Veri sorumlusu ve kapsam</b>ODAK 10,5 · Bandırma işletmesi, uygulama üzerinden sunduğu hizmetler kapsamında kişisel verilerinizi işler. İletişim için <a href=\"mailto:odak3550@gmail.com\">odak3550@gmail.com</a> adresini kullanabilirsiniz.\n<b>Toplama yöntemi ve amaçlar</b>Formlar, doğrulama istekleri ve uygulamadaki tercihleriniz elektronik ortamda otomatik yollarla alınır. Adınız, telefonunuz, e-posta adresiniz, şifre özetiniz ve doğrulama bilgileriniz hesap oluşturma, giriş bildirimi ve güvenlik için kullanılır. Rezervasyon saati, alan, katılımcı bilgileri ve giriş kartı kayıtları yer ayırma, bildirim ve giriş kontrolü için işlenir. Profil fotoğrafı, çalışma notları, süreler ve tercihler cihazınızda kişiselleştirme sağlar. Kafe ve dolap ödeme ekranı sunum amaçlıdır; kart numarası veya CVV hiçbir yere kaydedilmez ve iletilmez.\n<b>Hukuki sebepler</b>Hesap, talep ettiğiniz hizmetler ve rezervasyon için 6698 sayılı Kanun’un 5/2-c maddesi kapsamında sözleşmenin kurulması veya ifası, hesap güvenliği için 5/2-f kapsamındaki meşru menfaat esas alınır. Hukuki yükümlülükler için 5/2-ç, hakların korunması için 5/2-e uygulanır.\n<b>Alıcılar ve aktarım</b>Rezervasyon bilgileri ODAK rezervasyon sistemi, yetkili işletme personeli ve barındırma sağlayıcısı tarafından işlenir. Doğrulama ve giriş bildirimi e-postaları için ad ve adres yapılandırılmış e-posta sağlayıcısına iletilir. Sohbeti kullanırsanız mesajlarınız yanıt üretmek için ODAK AI altyapısına iletilir. Sohbete kimlik, sağlık veya ödeme bilgisi yazmayın.\n<b>Saklama</b>Yerel hesap ve sohbet kayıtları tarayıcıda tutulur. Tek kullanımlık doğrulama kodu en fazla 5 dakika geçerlidir. Hesabı silmek sunucudaki aktif rezervasyonu iptal etmez.\n<b>Haklarınız ve başvuru</b>6698 sayılı Kanun’un 11. maddesi kapsamındaki taleplerinizi yukarıdaki e-posta adresine iletebilirsiniz. Başvurular en geç 30 gün içinde yanıtlanır.",detail=(s,t)=>`<details class="legal"><summary>${s}</summary><p>${t}</p></details>`
function maskEmail(value){
 const [id,domain]=value.split('@')
 return id[0]+'***@'+domain
}
async function otpCall(action,code){
 const res=await fetch('/local-api/otp/'+action,{method:'POST',headers:{'Content-Type':'application/json'},
 body:JSON.stringify({email:reg.email,name:reg.name,purpose:otp.purpose,code}),signal:AbortSignal.timeout(26000)})
 const data=await res.json()
 if(data.retryAfter)otp.until=Date.now()+data.retryAfter*1000
 if(!res.ok||!data.ok){
  otp.error=data.error==='MAIL_NOT_CONFIGURED'?'Gerçek e-posta gönderimi için klasördeki .env dosyasına Gmail Uygulama Şifresi (SMTP_PASS) veya Resend anahtarı ekle.':
   typeof data.error==='string'?data.error:'Doğrulama servisine ulaşılamadı.'
  return false
 }
 return true
}
function otpTimer(){
 const button=$('#resend')
 if(!button||!otp)return
 const seconds=Math.max(0,Math.ceil((otp.until-Date.now())/1000))
 button.disabled=!!seconds||otp.busy
 button.textContent=otp.busy?'Gönderiliyor…':seconds?'Tekrar Gönder · '+seconds+' sn':'Tekrar Gönder'
}
setInterval(otpTimer,500)
async function sendCode(){
 if(otp.busy||otp.until>Date.now())return
 otp.busy=true;otp.error='';render()
 try{
  if(await otpCall('send'))otp.sent=true
 }catch{otp.error='E-posta servisine ulaşılamadı. Bağlantını kontrol et.'}
 finally{otp.busy=false;render();otpTimer()}
}
async function startOtp(person,purpose){
 reg=person;otp={purpose,busy:false,sent:false,until:0,error:'',verified:false}
 go('otp')
 await sendCode()
}
async function verifyCode({code}){
 try{
  if(await otpCall('verify',code)){
   otp.verified=true;go('pass');return
  }
 }catch{otp.error='Doğrulama servisine ulaşılamadı. Tekrar dene.'}
 render();otpTimer()
}
function authField(label,name,type,value,ic,attrs='required',rightHtml=''){
 const isPass=type==='password'
 return `<div class="afield"><div class="field-head"><label>${label}</label>${rightHtml}</div><div class="in-wrap"><span class="in-ic">${icon(ic)}</span><input name="${name}" type="${type}" value="${esc(value)}" ${attrs}>${isPass?`<button type="button" class="eye-btn" data-eye="1" aria-label="Şifreyi göster veya gizle">${icon('eye')}</button>`:''}</div></div>`
}
function authSteps(active){
 const labels=['Bilgiler','Şifre']
 return '<div class="step-bar">'+each(labels,(l,i)=>`<div class="sb-item ${i<active?'done':i===active?'now':''}"><span>${i+1}</span><small>${l}</small></div>`)+'</div>'
}
function authStage(img,kicker,heading,bodyHtml,switchMode=null){
 const switcher=switchMode?`<div class="auth-switch">${btn('Giriş Yap','login',switchMode==='login'?'on':'')}${btn('Kayıt Ol','signup',switchMode==='signup'?'on':'')}</div>`:''
 return `<div class="auth-hero" style="background-image:linear-gradient(180deg,rgba(14,12,10,.26) 0%,rgba(14,12,10,.50) 48%,rgba(14,12,10,.90) 100%),url('${pic(img)}')">`+
  `<div class="auth-medallion"><img src="assets/logo_full.jpg" alt="Odak 10,5 Kütüphane ve Kafe"></div>`+
  `<div class="auth-hero-copy"><span class="hero-pill">${kicker}</span><h1>${heading}</h1></div></div>`+
  `<div class="auth-sheet">${switcher}${bodyHtml}</div>`
}
function pwRulesHtml(val=''){
 const checks=[['8+ karakter',val.length>=8],['Büyük harf',/\p{Lu}/u.test(val)],['Küçük harf',/\p{Ll}/u.test(val)],['Sayı',/\d/.test(val)],['Simge',/[^\p{L}\d\s]/u.test(val)]]
 return '<div class="pw-rules" id="pwRules">'+each(checks,([t,ok])=>`<span class="${ok?'met':''}">${t}</span>`)+'</div>'
}
function otpScreen(){
 const address=esc(maskEmail(reg.email))
 const body=authSteps(1)+
  (otp.sent?'<p class="auth-note">Doğrulama kodu <b>'+address+'</b> adresine gönderildi.</p>'+small('Kod 5 dakika geçerli. Spam/Gereksiz klasörünü de kontrol et.'):'<p class="auth-note">'+address+' adresine kod hazırlanıyor…</p>')+
  (otp.error?'<div class="alert-box" role="alert">'+esc(otp.error)+'</div>':'')+
  (otp.sent&&!otp.busy?form(field('6 haneli kod','code','text','','class="otp-input" required inputmode=numeric autocomplete=one-time-code pattern="[0-9]{6}" maxlength=6 placeholder="• • • • • •"'),'Doğrula ve Devam Et',verifyCode):'')+
  '<form data-submit="'+bind(sendCode)+'"><button id="resend" class="plain" '+(otp.busy||otp.until>Date.now()?'disabled':'')+'>'+(otp.busy?'Gönderiliyor…':'Tekrar Gönder')+'</button></form>'+
  btn('Giriş ekranına dön',()=>{otp=reg=null;go('login')},'plain')
 return authStage('quiet','ÜYELİK · DOĞRULAMA','E-postanı<br>onayla.',body)
}
function openKvkkModal(){
 const dialog=document.createElement('dialog')
 dialog.className='kvkk-modal'
 dialog.setAttribute('aria-label','KVKK Aydınlatma Metni')
 dialog.innerHTML='<div class="kvkk-head"><h3>KVKK Aydınlatma Metni</h3><button type="button" class="kvkk-x" aria-label="Kapat">×</button></div>'+
  '<div class="kvkk-prog"><i id="kvkkBar" style="width:'+(kvkkRead?'100':'0')+'%"></i></div>'+
  '<div class="kvkk-scroll"><div class="legal">'+policy.replaceAll('\n','<br>')+'</div><div class="kvkk-end">Metnin sonuna ulaştınız.</div></div>'+
  '<button type="button" class="cta kvkk-ok" disabled>Metnin sonuna kadar kaydırın (%0)</button>'
 document.body.append(dialog)
 const scroller=dialog.querySelector('.kvkk-scroll')
 const bar=dialog.querySelector('#kvkkBar')
 const okBtn=dialog.querySelector('.kvkk-ok')
 const closeBtn=dialog.querySelector('.kvkk-x')
 let reached=kvkkRead
 function checkScroll(){
  const max=Math.max(1,scroller.scrollHeight-scroller.clientHeight)
  const pct=reached?100:Math.min(100,Math.round((scroller.scrollTop/max)*100))
  const atBottom=scroller.scrollHeight>scroller.clientHeight+4&&(scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-16)
  if(atBottom||scroller.scrollHeight<=scroller.clientHeight+4)reached=true
  bar.style.width=(reached?100:pct)+'%'
  if(reached){okBtn.disabled=false;okBtn.textContent='Okudum, Onayla'}
  else{okBtn.disabled=true;okBtn.textContent='Metnin sonuna kadar kaydırın (%'+pct+')'}
 }
 scroller.addEventListener('scroll',checkScroll,{passive:true})
 closeBtn.onclick=()=>dialog.close()
 okBtn.onclick=()=>{
  if(!reached)return
  kvkkRead=true
  const badge=$('#kvkkBadge'),chk=$('#kvkkCheck'),rowEl=$('#kvkkRow'),hint=$('#kvkkHint')
  if(badge){badge.className='badge ok';badge.textContent='Okundu'}
  if(chk){chk.disabled=false;chk.checked=true}
  if(rowEl)rowEl.classList.remove('locked')
  if(hint)hint.textContent='Aydınlatma metnini okudum, kabul ediyorum.'
  dialog.close()
 }
 dialog.onclose=()=>dialog.remove()
 dialog.showModal()
 requestAnimationFrame(checkScroll)
}
const screens={
 intro(){
  let [p,h,s]=[['entrance','Odak noktanı bul.','Bandırma’da 7/24 açık modern çalışma alanı.'],['quiet','Sana uygun bir köşe.','2. katta sessiz masa ya da 1. katta grup odası seç.'],['cafe','Küçük bir mola.','Self-servis kafeden siparişini ver, bardan al.'],['ai','ODAK AI yanında.','Sorularını sor, tek tıkla rezervasyon planla.']][idx]
  return hero(p,`<div class="steps">${each(range(4),i=>`<b class="${idx===i?'lit':''}"></b>`)}</div>`,'large')+`<h1>${h}</h1><p>${s}</p>`+cta(idx===3?'Başla':'Devam et '+icon('arrow-right'),()=>{if(++idx===4){db.intro=true;go(user?'home':'login')}else render(true)})+(idx<3?btn(user?'Ana sayfaya dön':'Giriş yap',()=>{db.intro=true;go(user?'home':'login')},'plain'):'')+(!user?btn('Sunum Hesabıyla Gir',sample,'plain'):'')
 },
 login:()=>authStage('entrance','BANDIRMA · 7/24 ÇALIŞMA KAFESİ','Odak alanına<br>hoş geldin.',
  form(
   authField('E-posta','email','email','','mail','required maxlength=100 placeholder="ornek@mail.com" autocomplete=email')+
   authField('Şifre','pass','password','','lock-keyhole','required placeholder="••••••••" autocomplete=current-password',btn('Şifremi unuttum?','forgot','mini-link')),
   'Giriş Yap',
   async d=>{
    let email=d.email.toLowerCase(),u=store.find(email)
    if(email===demo&&!u?.pass&&d.pass==='Odak105!')return sample()
    if(!u?.pass||await digest(d.pass,u.pass.split(':')[0])!==u.pass)return toast('E-posta veya şifre yanlış.','err')
    enter(u,false)
   }
  )+
  '<div class="auth-divider"><span>veya hızlı keşfet</span></div>'+
  btn('<span class="demo-av">M</span><span class="demo-copy"><b>Sunum Hesabıyla Gir</b><small>Mehmet Baş · Tek tıkla tüm özellikleri dene</small></span>'+icon('arrow-right'),sample,'demo-card')+
  detail('KVKK Aydınlatma Metni',policy),
  'login'),
 signup:()=>authStage('quiet','ÜYELİK OLUŞTUR · 2 ADIM','Yerini ayırtmaya<br>hazır mısın?',
  authSteps(0)+
  form(
   authField('Ad Soyad','name','text','','user-round','required maxlength=55 placeholder="Adın Soyadın"')+
   authField('E-posta','email','email','','mail','required maxlength=100 placeholder="ornek@mail.com"')+
   authField('Telefon · +90','tel','tel','','phone','required inputmode=numeric maxlength=14 placeholder="5xx xxx xx xx"')+
   btn(`${icon('shield-check')}<span><b>KVKK Aydınlatma Metni</b><small>Onaylamak için aç ve sonuna kadar oku</small></span><span id="kvkkBadge" class="badge ${kvkkRead?'ok':'warn'}">${kvkkRead?'Okundu':'Okunmadı'}</span>`,openKvkkModal,'kvkk-trigger')+
   `<label id="kvkkRow" class="check-row${kvkkRead?'':' locked'}"><input id="kvkkCheck" type="checkbox" ${kvkkRead?'checked':'disabled'} required><span id="kvkkHint">${kvkkRead?'Aydınlatma metnini okudum, kabul ediyorum.':'Onaylamak için önce KVKK metnini sonuna kadar oku.'}</span></label>`,
   'Devam Et '+icon('arrow-right'),
   d=>{if(!kvkkRead)return toast('Önce KVKK Aydınlatma Metnini açıp sonuna kadar oku.','err');if(valid(d)){reg=d;otp={purpose:'signup',verified:true};go('pass')}}
  ),
  'signup'),
 forgot:()=>authStage('entrance','HESAP KURTARMA','Şifreni<br>yenile.',
  '<p class="auth-note">Kayıtlı e-posta adresini gir, yeni şifreni hemen belirleyelim.</p>'+
  form(authField('E-posta','email','email','','mail','required maxlength=100 placeholder="ornek@mail.com"'),'Devam Et '+icon('arrow-right'),d=>{
   const person=store.find(d.email.trim().toLowerCase())
   if(!person?.pass||person.email===demo)return toast('Bu cihazda kayıtlı hesap bulunamadı.','err')
   reg=person;otp={purpose:'reset',verified:true};go('pass')
  })),
 otp:()=>{if(reg){otp={purpose:otp?.purpose||'signup',verified:true};return screens.pass()}return screens.login()},
 pass:()=>authStage('quiet','SON ADIM · GÜVENLİK','Şifreni<br>oluştur.',
  (otp?.purpose==='reset'?'':authSteps(1))+
  form(
   authField('Yeni şifre','pass','password','','lock-keyhole','required placeholder="Güçlü bir şifre gir" autocomplete=new-password')+
   pwRulesHtml('')+
   authField('Şifre tekrarı','again','password','','shield-check','required placeholder="Şifreni tekrar gir" autocomplete=new-password'),
   'Hesabı Tamamla',
   async d=>{
    if(!otp?.verified||!reg)return go('login')
    let s=d.pass;if(s!==d.again||s.length<8||![/\p{Lu}/u,/\p{Ll}/u,/\d/,/[^\p{L}\d\s]/u].every(r=>r.test(s)))return toast('Şifre koşullarını ve tekrarı kontrol et.','err')
    let pass=await digest(s);const reset=otp.purpose==='reset';otp=null;if(reset)reg.pass=pass;else db.users.push(reg=account(reg.name,reg.email,reg.tel,pass));enter(reg,false);toast(reset?'Şifren yenilendi.':'Hesabın hazır.','ok')
   }
  )+btn('Vazgeç',()=>{otp=reg=null;go('login')},'plain'))
}

function loadImage(src){
 return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=src})
}
async function downloadTicketPng({code,title:tText,subtitle,imgSrc}){
 try{
  const c=document.createElement('canvas');c.width=720;c.height=960
  const ctx=c.getContext('2d')
  const grad=ctx.createLinearGradient(0,0,720,960)
  grad.addColorStop(0,'#122B46');grad.addColorStop(1,'#0A192B')
  ctx.fillStyle=grad;ctx.fillRect(0,0,720,960)
  ctx.fillStyle='#D95A1F';ctx.beginPath();ctx.arc(620,120,170,0,Math.PI*2);ctx.fill()
  ctx.fillStyle='#0C1E33d9';ctx.fillRect(0,0,720,960)
  ctx.textAlign='center';ctx.fillStyle='#F2A472';ctx.font='700 22px sans-serif'
  ctx.fillText('ODAK 10,5 · BANDIRMA',360,92)
  ctx.fillStyle='#ffffff';ctx.font='700 38px serif'
  ctx.fillText(String(tText||'Giriş Bileti').slice(0,28),360,158)
  ctx.fillStyle='#cbd5e1';ctx.font='600 22px sans-serif'
  ctx.fillText(String(subtitle||'7/24 Çalışma Alanı').slice(0,42),360,202)
  ctx.fillStyle='#ffffff'
  ctx.beginPath();ctx.roundRect(140,256,440,440,34);ctx.fill()
  let qrImg
  if(imgSrc){
   qrImg=await loadImage(imgSrc)
  }else{
   const q=qrcode(0,'M');q.addData(code);q.make()
   let svg=q.createSvgTag(6,24)
   if(!svg.includes('xmlns='))svg=svg.replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" ')
   const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'})
   const url=URL.createObjectURL(blob)
   try{qrImg=await loadImage(url)}finally{URL.revokeObjectURL(url)}
  }
  ctx.drawImage(qrImg,170,286,380,380)
  ctx.fillStyle='#ffffff';ctx.font='700 30px monospace'
  ctx.fillText(String(code),360,770)
  ctx.fillStyle='#94a3b8';ctx.font='600 20px sans-serif'
  ctx.fillText('Girişte veya self-servis barında göster',360,842)
  const linkEl=document.createElement('a')
  linkEl.download='ODAK_10_5_'+String(code).replace(/[^a-zA-Z0-9_-]/g,'')+'.png'
  linkEl.href=c.toDataURL('image/png')
  linkEl.click()
  toast('Bilet PNG olarak indirildi.','ok')
 }catch{toast('Bilet görseli oluşturulamadı.','err')}
}
function qr(code,metaTitle=''){
 let q=qrcode(0,'M');q.addData(code);q.make()
 return `<div class="phys-ticket cafe-ticket"><div class="pt-top"><span class="kicker">TESLİM FİŞİ</span><b>Giriş & Bahçe · Self-Servis Barı</b></div><div class="ticket-perf"></div><div class="pt-bot code">${q.createSvgTag(5,20)}<output>${code}</output><div class="qr-actions">`+
  btn(icon('copy')+' Kodu kopyala',async()=>{try{await navigator.clipboard.writeText(code);toast('Kod kopyalandı.','ok')}catch{let r=document.createRange();r.selectNodeContents($('output'));getSelection().removeAllRanges();getSelection().addRange(r);toast('Seçili kodu kopyalayabilirsin.')}})+
  btn(icon('download')+' Bileti İndir (PNG)',()=>downloadTicketPng({code,title:metaTitle||'Kafe Teslim Bileti',subtitle:'Giriş & Bahçe · Self-Servis Barı'}),'ghost')+
  '</div></div></div>'
}
function wifiCard(){
 const ssid='ODAK_10_5_Fiber',pass='Odak105Bandirma'
 const q=qrcode(0,'M');q.addData(`WIFI:T:WPA;S:${ssid};P:${pass};;`);q.make()
 return `<div class="wifi-card"><div class="row"><div class="wifi-title">${icon('wifi')}<div><b>${ssid}</b><small>1 Gbps · Misafir Wi-Fi</small></div></div>`+
  btn(icon('copy')+' Şifre',async()=>{try{await navigator.clipboard.writeText(pass);toast('Wi-Fi şifresi kopyalandı.','ok')}catch{toast('Şifre: '+pass)}},'ghost')+
  `</div><div class="wifi-pass"><small>Şifre</small><code>${pass}</code></div><details class="wifi-qr"><summary>Kamera ile bağlan (Wi-Fi QR)</summary><div class="code">${q.createSvgTag(4,16)}</div></details></div>`
}
function dish(i){
 return `<img class="dish-img" src="assets/cafe_${i}.jpg" alt="" loading="lazy">`
}

function syncVCard(){
 const n=$('#vcNum'),nm=$('#vcName'),ex=$('#vcExp')
 if(!n||!nm||!ex)return
 const raw=($('[name=cardno]')?.value||'').replace(/\D/g,'')
 n.textContent=raw.length>=16?raw.slice(0,4)+' •••• •••• '+raw.slice(12,16):(raw.replace(/(.{4})/g,'$1 ').trim()||'•••• •••• •••• ••••')
 nm.textContent=($('[name=holder]')?.value||user?.name||'MEHMET BAŞ').toLocaleUpperCase('tr')
 ex.textContent=$('[name=exp]')?.value||'AA/YY'
}
function fillDemoCard(){
 const n=$('[name=holder]'),c=$('[name=cardno]'),e=$('[name=exp]'),v=$('[name=cvv]')
 if(n)n.value=user?.name||'Mehmet Baş'
 if(c)c.value='4543 6000 1050 4242'
 if(e)e.value='08/29'
 if(v)v.value='105'
 syncVCard()
}
function checkoutView(){
 const locker=checkout.label.startsWith('D-')
 const bill='<div class="bill">'+row('<b>'+(locker?'2. Kat · Dolap Kiralama':'Kafe · Self-Servis')+'</b>'+icon(locker?'lock-keyhole':'coffee'))+
 '<div class="sum">'+checkout.label+'</div><div class="sum"><small>Toplam tutar</small><h1>'+money(checkout.price)+'</h1></div></div>'
 const tabsPay='<div class="pay-tabs">'+
  btn(icon('credit-card')+'Kart ile Öde',()=>{payMethod=0;render()},payMethod===0?'on':'')+
  btn(icon('banknote')+'Kasada Nakit',()=>{payMethod=1;render()},payMethod===1?'on':'')+
 '</div>'
 const vcard=payMethod===0?`<div class="vcard"><div class="row"><span>ODAK PAY · SUNUM</span><i class="vcard-chip" aria-hidden="true"></i></div><div id="vcNum" class="vc-num">•••• •••• •••• ••••</div><div class="vc-foot"><div><small>Kart Sahibi</small><b id="vcName">${esc((user?.name||'MEHMET BAŞ').toLocaleUpperCase('tr'))}</b></div><div><small>SKT</small><b id="vcExp">AA/YY</b></div></div></div>`:''
 const cardInputs=payMethod===0?
  vcard+
  row('<small>Kart Bilgileri</small>'+btn('Demo kartı doldur',fillDemoCard,'ghost'))+
  field('Kart Üzerindeki İsim','holder','text',user?.name||'','required maxlength=55 autocomplete=off')+
  field('Kart Numarası','cardno','text','','required inputmode=numeric maxlength=19 placeholder="0000 0000 0000 0000" autocomplete=off')+
  grid(field('Son Kullanma (AA/YY)','exp','text','','required inputmode=numeric maxlength=5 placeholder="08/29" autocomplete=off')+
  field('CVV','cvv','password','','required inputmode=numeric maxlength=4 placeholder="•••" autocomplete=off')):
  '<p>Sipariş veya dolap işlemin onaylanır; ödemeni Giriş & Bahçe kasasında nakit olarak tamamlayabilirsin.</p>'
 return title('Ödeme')+bill+card(tabsPay+form(cardInputs+
  '<div class="safe-note">'+icon('shield-check')+'<span>Sunum modu · Gerçek tahsilat yapılmaz, kart bilgisi kaydedilmez.</span></div>',
  'Ödemeyi Onayla · '+money(checkout.price),d=>{
   if(payMethod===0){
    const digits=(d.cardno||'').replace(/\D/g,'')
    const exp=(d.exp||'').trim()
    const cvv=(d.cvv||'').replace(/\D/g,'')
    if(!d.holder?.trim())return toast('Kart üzerindeki ismi gir.','err')
    if(digits.length<16)return toast('16 haneli kart numarası gir.','err')
    if(!/^(0[1-9]|1[0-2])\/\d{2}$/.test(exp))return toast('Son kullanma tarihini AA/YY biçiminde gir.','err')
    if(cvv.length<3)return toast('Geçerli CVV gir.','err')
    checkout.method='Kart (•••• '+digits.slice(-4)+')'
   }else{
    checkout.method='Kasada Nakit'
   }
   checkout.done()
  }))
}
function pay(label,price,done){checkout={label,price,done};go('payment')}
function finish(p){go(p,true);if(!tabs.includes(p))historyStack=[tabs[tab]]}
Object.assign(screens,{
 home(){
  let r=next(),c=circadian()
  return row(btn(avatar()+`<b>${c.greet}, ${esc(user.name.split(' ')[0])}</b>`,'profile','hello')+btn(icon('bell'),'messages','round','Bildirimler'))+
  hero('entrance',`<span class="hero-pill">ODAK 10,5 · ${c.tag.toLocaleUpperCase('tr')}</span><h2>Bugün nerede<br>çalışalım?</h2>`+btn(icon('arrow-up-right'),'reserve','float','Yer seç'),'cover')+
  btn(icon('qr-code')+'QR Giriş Bileti'+(r?' · '+esc(r.place):'')+icon('arrow-right'),'ticket','strip')+
  `<div class="bento-home">`+
   btn(`<span class="bh-ic">${icon('calendar-days')}</span><span class="bh-kicker">CANLI REZERVASYON</span><b>Yer Ayır</b><small>Tüm Katlar · 5 Alan</small>`,'reserve','bh-main')+
   `<div class="bh-right">`+
    btn(`<span class="bh-ic">${icon('sparkles')}</span><div><b>ODAK AI</b><small>Sesli & yazılı asistan</small></div>`,'ai','bh-ai')+
    `<div class="bh-pair">`+
     btn(`${icon('coffee')}<b>Kafe</b>`,'cafe','bh-sub')+
     btn(`${icon('lock-keyhole')}<b>Dolaplar</b>`,'locker','bh-sub')+
    `</div>`+
   `</div>`+
  `</div>`+
  floorSummary()
 },
 reserve:reservationForm,review,
 payment:checkoutView,
 receipt:()=>title('Rezervasyon durumu')+ticket(chosen)+cta('Kayıtlarım','reservations'),
 ticket:()=>title('QR giriş kartı')+ticket(next())+wifiCard()+link('Kayıtlarım','reservations'),
 reservations:()=>title('Rezervasyonlarım')+chips(['Aktif','Geçmiş','İptal'],filter,i=>{filter=i;render()})+(each(user.res.filter(r=>(r.status==='cancelled'?2:live(r)?0:1)===filter),ticket)||card('Bu bölümde kayıt bulunmuyor.'))+cta('Yeni rezervasyon','reserve'),
 session:()=>title('Aktif çalışma oturumu')+(current()?ticket(current())+'<h2 id="elapsed"></h2>':card('Açık çalışma oturumu yok.')+cta('Yer ayır','reserve'))
})

const menu=['Büyük Demleme Çay','Filtre Kahve','Americano','Latte','Cappuccino','Soğuk Kahve','Ev Yapımı Limonata','Tost / Sandviç','Tereyağlı Kruvasan','Brownie / Kurabiye'],cost=[45,90,100,120,120,135,95,145,110,95]
const menuSub=['Taze demleme','Günlük kavrum','Çift shot espresso','İpeksi süt köpüğü','Yoğun köpük & kakao','Buzlu espresso','Taze limon & nane','Ekşi mayalı sıcak','Günlük tereyağlı','Belçika çikolatalı']
const menuMeta=[['Rize Siyah','Porselen Dem','220 ml'],['Orta Kavrum','%100 Arabica','250 ml'],['Çift Shot','Sıcak Su','240 ml'],['Orta Kavrum','%100 Arabica','240 ml'],['Yoğun Espresso','İnce Kakao','180 ml'],['Soğuk Çekim','Buzlu','300 ml'],['Taze Limon','Taze Nane','300 ml'],['Ekşi Maya','Sıcak Izgara','5 dk'],['Tereyağlı','Günlük Fırın','Taze'],['Bitter Kakao','Günlük Fırın','Taze']]
const stage=['Sipariş Alındı','Hazırlanıyor','Teslime Hazır','Teslim Edildi'],phase=o=>Math.min(3,Math.floor((now()-o.time)/15000)),total=a=>a.reduce((v,x)=>v+x.price,0)
function playChime(){
 try{
  const Ctx=window.AudioContext||window.webkitAudioContext
  if(!Ctx)return
  const ctx=new Ctx(),t=ctx.currentTime
  ;[880,1174.66].forEach((freq,idxTone)=>{
   const osc=ctx.createOscillator(),gain=ctx.createGain()
   osc.type='sine';osc.frequency.value=freq
   gain.gain.setValueAtTime(0.0001,t+idxTone*0.14)
   gain.gain.exponentialRampToValueAtTime(0.09,t+idxTone*0.14+0.02)
   gain.gain.exponentialRampToValueAtTime(0.0001,t+idxTone*0.14+0.36)
   osc.connect(gain);gain.connect(ctx.destination)
   osc.start(t+idxTone*0.14);osc.stop(t+idxTone*0.14+0.38)
  })
  setTimeout(()=>ctx.close().catch(()=>{}),900)
 }catch{}
}
function paintReadyBanner(){
 const box=$('#readyBanner')
 if(!box)return
 if(!user||page==='intro'||!readyOrderId){box.hidden=true;box.innerHTML='';return}
 const ord=user.orders.find(o=>o.id===readyOrderId)
 if(!ord||phase(ord)!==2){readyOrderId=null;box.hidden=true;box.innerHTML='';return}
 if(page==='track'&&order?.id===readyOrderId){box.hidden=true;return}
 box.hidden=false
 box.innerHTML=`<div class="ready-card"><span class="ready-dot"></span><div class="ready-copy"><b>Siparişin hazır!</b><small>Giriş & Bahçe self-servis barından al</small></div><button type="button" class="ready-go" id="readyOpenBtn">QR Göster</button><button type="button" class="ready-x" id="readyCloseBtn" aria-label="Kapat">×</button></div>`
 const openBtn=$('#readyOpenBtn'),closeBtn=$('#readyCloseBtn')
 if(openBtn)openBtn.onclick=()=>{order=ord;readyOrderId=null;box.hidden=true;go('track')}
 if(closeBtn)closeBtn.onclick=()=>{readyOrderId=null;box.hidden=true}
}
function loyaltyCard(){
 const stamps=Math.min(5,user.stamps||0),rewards=user.rewards||0
 const dots=each(range(5),i=>`<span class="stamp ${i<stamps?'lit':''}">${icon('coffee')}</span>`)
 return `<div class="loyalty"><div class="row"><div><b>ODAK Sadakat Kartı</b><small>${rewards?'Sepetinde kullanabileceğin '+rewards+' hediye içecek var!':'Her 5 içecekte 1 hediye içecek · '+stamps+'/5 damga'}</small></div><span class="badge ${rewards?'ok':'free'}">${rewards?rewards+' Hediye':stamps+'/5'}</span></div><div class="stamps">${dots}</div></div>`
}
function rewardDiscount(){
 if(!useReward||!(user?.rewards>0))return 0
 const drinks=user.cart.filter(x=>x.id!=null&&x.id<7)
 if(!drinks.length)return 0
 return Math.min(...drinks.map(x=>x.unit||cost[x.id]))
}
function earnStamps(items,redeemed){
 const drinkQty=items.reduce((s,x)=>s+(x.id!=null&&x.id<7?(x.qty||1):0),0)
 if(redeemed&&user.rewards>0)user.rewards--
 const earnable=Math.max(0,drinkQty-(redeemed?1:0))
 if(earnable>0){
  const sum=(user.stamps||0)+earnable
  const gained=Math.floor(sum/5)
  user.stamps=sum%5
  if(gained>0){
   user.rewards=(user.rewards||0)+gained
   user.messages.unshift('Tebrikler! 5 kahve damgasını tamamladın, '+gained+' hediye içecek kazandın.')
   return gained
  }
 }
 return 0
}
function cartCount(){return user.cart.reduce((s,x)=>s+(x.qty||1),0)}
function showCelebration(heading,sub,done){
 const el=$('#celebrate')
 if(!el){done();return}
 el.innerHTML=`<div class="cel-card"><svg class="cel-svg" viewBox="0 0 64 64"><circle class="cel-circle" cx="32" cy="32" r="28"/><path class="cel-check" d="M20 33l8 8 16-17"/></svg><h3>${esc(heading)}</h3><small>${esc(sub)}</small></div>`
 el.hidden=false
 setTimeout(()=>{el.hidden=true;el.innerHTML='';done()},900)
}
function paintCafeCartBar(pop=false){
 const box=$('#cafeCartBar')
 if(!box)return
 const cnt=user?cartCount():0
 if(!user||page!=='cafe'||cnt<=0){box.hidden=true;box.innerHTML='';return}
 box.hidden=false
 box.innerHTML=`<button type="button" class="cart-float${pop?' pop':''}" id="cartFloatBtn">${icon('shopping-bag')}<span><b>${cnt} ürün</b> · ${money(total(user.cart))}</span><strong>Sepete Git ${icon('arrow-right')}</strong></button>`
 const b=$('#cartFloatBtn')
 if(b)b.onclick=()=>go('cart')
}
function baristaOpts(i){
 if(i===0)return ['Normal','Açık','Demli']
 if(i===1||i===2)return ['Sade','Sütlü','Yulaf Sütlü']
 if(i>=3&&i<=5)return ['Normal Süt','Laktozsuz','Yulaf Sütü']
 if(i===6)return ['Buzlu','Az Buzlu','Ekstra Naneli']
 return ['Isıtılmış','Oda Sıcaklığı']
}
function addCart(i,qty,note=''){
 const existing=user.cart.find(x=>x.id===i&&(x.note||'')===note)
 const label=(q)=>q+' × '+menu[i]+(note?' ('+note+')':'')
 if(existing){existing.qty+=qty;existing.price=existing.qty*cost[i];existing.name=label(existing.qty)}
 else user.cart.push({id:i,qty,note,unit:cost[i],name:label(qty),price:cost[i]*qty})
 store.save()
 paintCafeCartBar(true)
}
function stepCart(idxItem,delta){
 const item=user.cart[idxItem]
 if(!item)return
 const q=(item.qty||1)+delta
 if(q<=0)user.cart.splice(idxItem,1)
 else{
  item.qty=q
  const u=item.unit||(item.id!=null?cost[item.id]:Math.round(item.price/Math.max(1,item.qty-delta)))
  item.unit=u;item.price=u*q
  if(item.id!=null)item.name=q+' × '+menu[item.id]+(item.note?' ('+item.note+')':'')
 }
 store.save();render()
}
function usualCard(){
 let id=null
 for(const o of user.orders||[]){
  const it=(o.items||[]).find(x=>Number.isInteger(x.id)&&x.id>=0&&x.id<menu.length)
  if(it){id=it.id;break}
 }
 if(id===null&&user.email===demo)id=3
 if(id===null)return ''
 return `<div class="usual-card"><img src="assets/cafe_${id}.jpg" alt=""><div><small>Her zamankim</small><b>${esc(menu[id])}</b></div>`+
  btn('+ '+money(cost[id]),()=>{addCart(id,1);toast(menu[id]+' sepete eklendi.','ok');render()},'on')+`</div>`
}
function catalog(){
 let c=['Tümü','Sıcak','Soğuk','Yiyecek']
 return row(title('Kafe')+btn('Siparişlerim','orders','ghost'))+hero('cafe','Giriş & Bahçe · Self-Servis')+'<div class="roast-bar"><span class="kicker">BUGÜNÜN KAVRUMU</span><span>Etiyopya Yirgacheffe · Çiçeksi & narenciye</span></div>'+loyaltyCard()+usualCard()+`<input id=find placeholder="Menüde ara…" value="${esc(search)}">`+chips(c,filter,i=>{filter=i;render()})+'<div id=results>'+results()+'</div>'
}
function results(){
 const cards=each(menu,(s,i)=>{
  let group=(i<5?1:i<7?2:3)
  if(!low(s).includes(low(search))||filter&&filter!==group)return ''
  return `<div class="cafe-card"><div class="cc-media">`+
   btn(`<img src="assets/cafe_${i}.jpg" alt="${esc(s)}" loading="lazy">`,()=>{product=i;productQty=1;productOpt=0;go('product')},'cc-open',s+' '+money(cost[i]))+
   btn(icon('plus'),()=>{addCart(i,1);toast(s+' sepete eklendi.','ok');render()},'cc-add',s+' ekle')+
   `</div><div class="cc-body"><b>${s}</b><small>${menuSub[i]}</small><strong>${money(cost[i])}</strong></div></div>`
 })
 return cards?`<div class="cafe-grid">${cards}</div>`:card('Sonuç bulunamadı.')
}
document.oninput=e=>{
 if(e.target.id==='find'){search=e.target.value;$('#results').innerHTML=results()}
 if(e.target.name==='cardno'){
  const d=e.target.value.replace(/\D/g,'').slice(0,16)
  e.target.value=d.replace(/(.{4})/g,'$1 ').trim()
  syncVCard()
 }
 if(e.target.name==='exp'){
  const d=e.target.value.replace(/\D/g,'').slice(0,4)
  e.target.value=d.length>2?d.slice(0,2)+'/'+d.slice(2):d
  syncVCard()
 }
 if(e.target.name==='holder')syncVCard()
 if(e.target.name==='tel'){
  e.target.value=formatTel(e.target.value)
 }
 if(e.target.name==='confirm'){
  const b=$('#delBtn')
  if(b)b.disabled=!/^s[iıİI]l$/i.test(e.target.value.trim())
 }
 if(e.target.name==='pass'&&$('#pwRules')){
  const box=$('#pwRules')
  if(box)box.outerHTML=pwRulesHtml(e.target.value)
 }
}
let cabinet,order
function available(n){return !db.users.some(u=>u.locks[n]?.until>now())}
function rent(until,pin){
 let m=until.months,t=new Date(Math.max(now(),user.locks[cabinet]?.until||0)),d=t.getDate()
 t.setDate(1);t.setMonth(t.getMonth()+m);t.setDate(Math.min(d,new Date(t.getFullYear(),t.getMonth()+1,0).getDate()))
 pay(`D-${pad(cabinet)} · ${m} Aylık`,350*m,()=>{
  user.locks[cabinet]={until:+t,pin,method:checkout.method};store.save()
  pushCrmRecord(user,buildCrmLocker(user,'D-'+pad(cabinet),m,now(),+t,checkout.method))
  showCelebration('Dolabın hazır!','D-'+pad(cabinet)+' · '+m+' aylık kiralandı',()=>{finish('locker');toast('Dolap kiralama onaylandı.','ok')})
 })
}
Object.assign(screens,{
 cafe:catalog,
 product(){
  let i=product
  const opts=baristaOpts(i)
  const chosenOpt=opts[productOpt]||opts[0]
  return `<div class="hero product-hero" style="background-image:linear-gradient(180deg,rgba(14,12,10,.10) 0%,rgba(14,12,10,.86) 100%),url('assets/cafe_${i}.jpg')"><span class="hero-pill">${menuSub[i]}</span><h2>${menu[i]}</h2></div>`+card(
   row('<div><h3>'+menu[i]+'</h3>'+small('Birim fiyat: '+money(cost[i]))+'</div>'+
   '<div class="stepper">'+btn(icon('minus'),()=>{if(productQty>1){productQty--;render()}},'step-btn','Azalt')+'<b>'+productQty+'</b>'+btn(icon('plus'),()=>{if(productQty<30){productQty++;render()}},'step-btn','Artır')+'</div>')+
   '<div class="meta-pills">'+each(menuMeta[i],t=>`<span>${t}</span>`)+'</div>'+
   '<span class="kicker sec-kicker" style="margin-top:12px">BARİSTA TERCİHİ</span>'+chips(opts,productOpt,k=>{productOpt=k;render()})+
   cta('Sepete ekle · '+money(cost[i]*productQty),()=>{addCart(i,productQty,chosenOpt);go('cart');toast(menu[i]+' ('+chosenOpt+') sepete eklendi.','ok')})
  )
 },
 cart(){
  const rawTotal=total(user.cart)
  const hasDrink=user.cart.some(x=>x.id!=null&&x.id<7)
  if(!hasDrink||!(user.rewards>0))useReward=false
  const discount=rewardDiscount()
  const finalTotal=Math.max(0,rawTotal-discount)
  const completeOrder=method=>{
   const items=user.cart.map(x=>({...x}))
   if(discount>0)items.push({name:'ODAK Sadakat Hediyesi',price:-discount,qty:1})
   const gained=earnStamps(user.cart,discount>0)
   order={method,time:now(),id:uid(),crmId:crmShortId('ORD'),crmStatus:'queued',discount,items,notifiedReady:false}
   user.orders.unshift(order);user.cart=[];useReward=false;store.save()
   pushCrmRecord(user,buildCrmOrder(user,order))
   showCelebration(gained?'Tebrikler! 1 Hediye Kazandın':'Siparişin alındı!','Giriş & Bahçe barında hazırlanıyor',()=>{
    finish('track')
    toast(gained?'5 damga doldu, 1 hediye içecek kazandın!':'Siparişin hazırlanıyor.','ok')
   })
  }
  const rewardBox=(user.rewards>0&&hasDrink)?card(row('<div><b>Hediye İçecek ('+user.rewards+')</b>'+small(useReward?'İndirim uygulandı: −'+money(discount):'1 içeceği ücretsiz kullan')+'</div>'+btn(useReward?'Uygulandı':'Kullan',()=>{useReward=!useReward;render()},useReward?'on':'ghost'))):''
  const billSummary=each(user.cart,x=>row('<p>'+esc(x.name)+'</p><b>'+money(x.price)+'</b>'))+(discount>0?row('<p>ODAK Sadakat Hediyesi</p><b>−'+money(discount)+'</b>'):'')
  return title('Sepet')+small('Giriş & Bahçe · Self-Servis')+(each(user.cart,(x,i)=>card(row(
   '<div><b>'+esc(x.id!=null?menu[x.id]:x.name)+'</b>'+small((x.note?esc(x.note)+' · ':'')+money(x.price))+'</div>'+
   '<div class="stepper">'+btn(icon('minus'),()=>stepCart(i,-1),'step-btn','Azalt')+'<b>'+(x.qty||1)+'</b>'+btn(icon('plus'),()=>stepCart(i,1),'step-btn','Artır')+btn(icon('trash-2'),()=>{user.cart.splice(i,1);store.save();render()},'step-btn red','Çıkar')+'</div>'
  )))||card('Sepet şu an boş.'))+rewardBox+(user.cart.length?(finalTotal===0?cta('Hediye ile Siparişi Tamamla · ₺0',()=>completeOrder('ODAK Sadakat Hediyesi')):cta('Ödemeye Geç · '+money(finalTotal),()=>pay(billSummary,finalTotal,()=>completeOrder(checkout.method)))):'')+btn('Menüye dön','cafe','plain')
 },
 orders:()=>title('Siparişlerim')+(each(user.orders,o=>link(date(o.time)+' · '+money(total(o.items)),()=>{order=o;go('track')},'coffee',stage[phase(o)]+(o.method?' · '+o.method:'')))||card('Henüz sipariş bulunmuyor.')+cta('Kafe Menüsüne Git','cafe')),
 track:()=>title('Sipariş takibi')+row(small((order.crmId?order.crmId+' · ':'')+'Sunum · '+(order.method||'Yerel kayıt'))+'<span class="badge '+(order.crmStatus==='synced'?'ok':'muted')+'">'+(order.crmStatus==='synced'?'CRM Senkron':'CRM Şema Hazır')+'</span>')+card(each(order.items,x=>row('<p>'+esc(x.name)+'</p><b>'+money(x.price)+'</b>'))+'<div class="sum-line"><b>Toplam</b><b>'+money(total(order.items))+'</b></div>')+'<div id=status></div>'+btn('Siparişlerim','orders','ghost full-ghost'),
 locker:()=>title('2. Kat · Dolaplar')+hero('lockers','60 şifreli kişisel dolap · D-01–D-60')+each(Object.entries(user.locks),([n,x])=>x.until>now()?link('D-'+pad(n)+' · Süre uzat',()=>{cabinet=+n;rentPeriod=0;go('rent')},'lock-keyhole',(x.method||'')+' · '+date(x.until)+' '+new Date(x.until).getFullYear()):'')+chips(['Tümü (60)','Müsait'],filter,i=>{filter=i;render()})+'<div class="lock-legend"><span><i class="lg-free"></i>Müsait</span><span><i class="lg-mine"></i>Senin</span><span><i class="lg-busy"></i>Dolu</span></div><div class="locks">'+each(range(60),i=>{let n=i+1,mine=user.locks[n]?.until>now(),a=available(n);return filter&&!a?'':btn('D-'+pad(n),()=>{if(!a&&!mine)return toast('Bu dolap şu an dolu.','err');cabinet=n;rentPeriod=0;go('rent')},mine?'mine':a?'free-lock':'busy')})+'</div>',
 rent(){
  let old=user.locks[cabinet],renew=old?.until>now(),periods=[1,3,6]
  return title('Dolap D-'+pad(cabinet))+card(form(
   '<label>Kiralama süresi</label><div class="period-grid">'+each(periods,(m,idxP)=>btn('<b>'+m+' Ay</b><small>'+money(350*m)+'</small>',()=>{rentPeriod=idxP;render()},'period-card'+(rentPeriod===idxP?' on':'')))+'</div>'+
   (renew?'':field('PIN · 4 farklı rakam, ardışık olmasın','pin','password','','required maxlength=4 inputmode=numeric placeholder="••••"')),
   'Ödemeye geç · '+money(350*periods[rentPeriod]),
   async d=>{
    let p=d.pin
    if(!renew&&(!/^\d{4}$/.test(p)||new Set(p).size<4||['012345678901','109876543210'].some(s=>s.includes(p)||s.includes(p.slice(1))||s.includes(p.slice(0,3)))))return toast('Ardışık veya tekrarlı rakam kullanma.','err')
    rent({months:periods[rentPeriod]},renew?old.pin:await digest(p))
   }))
 }
})

let draftNote
const clock=ms=>pad(Math.floor(ms/60000))+':'+pad(Math.floor(ms/1000)%60)
function tick(){
 if(!user)return
 if(page==='home'&&$('.strip')&&$('.strip').dataset.live!==String(current()?.id||'')){render();return}
 if($('#elapsed'))$('#elapsed').textContent=current()?clock(now()-current().start):'Süre doldu'
 if($('#status')&&$('#status').dataset.step!=phase(order)){
  let k=phase(order);$('#status').dataset.step=k;$('#status').innerHTML=card(each(stage,(s,i)=>`<p class="${i<=k?'done':''}">${icon(i<=k?'circle-check':'circle')} ${s}</p>`)+(k===2?'Self-servis barında göster.'+qr('KAFE-'+order.id):''))
 }
 const newlyReady=user.orders.find(o=>phase(o)===2&&!o.notifiedReady)
 if(newlyReady){
  newlyReady.notifiedReady=true
  readyOrderId=newlyReady.id
  user.messages.unshift('Siparişin Giriş & Bahçe barında teslime hazır.')
  store.save()
  playChime()
  paintReadyBanner()
 }else if(readyOrderId){
  const activeReady=user.orders.find(o=>o.id===readyOrderId)
  if(!activeReady||phase(activeReady)!==2){readyOrderId=null;paintReadyBanner()}
 }
 if(user.until&&user.until<=now()){
  user.log.push([user.until,user.minutes]);user.until=null;user.left=null;user.messages.unshift('Odak süren tamamlandı.');store.save();if(page==='timer'||page==='stats')render();toast('Odak süren tamamlandı! Mola zamanı.','ok')
 }
 if($('#clock'))$('#clock').textContent=clock(user.until?user.until-now():user.left??(user.minutes||25)*60000)
 if($('#goalArc'))paintGoalRing()
 paintCapsule()
}
function todayFocusSeconds(){
 const startDay=Date.parse(today()+'T00:00:00+03:00')
 const completedMin=(user.log||[]).reduce((s,[ts,mins])=>s+(ts>=startDay&&ts<startDay+day?Number(mins)||0:0),0)
 let elapsedSec=0
 if(user.until||user.left){
  const totalMs=(user.minutes||25)*60000
  const remMs=user.until?Math.max(0,user.until-now()):user.left
  elapsedSec=Math.max(0,Math.min(totalMs,totalMs-remMs))/1000
 }
 const doneSec=completedMin*60+elapsedSec
 return {doneMin:Math.floor(doneSec/60),doneSec,goalMin:user.dailyGoal||90}
}
function paintGoalRing(){
 const arc=$('#goalArc'),pctEl=$('#goalPct'),lbl=$('#goalLabel')
 if(!arc||!pctEl||!lbl)return
 const {doneMin,doneSec,goalMin}=todayFocusSeconds()
 const C=2*Math.PI*52
 const ratio=Math.min(1,doneSec/(goalMin*60))
 arc.style.strokeDasharray=C.toFixed(2)
 arc.style.strokeDashoffset=(C*(1-ratio)).toFixed(2)
 pctEl.textContent='%'+Math.round(ratio*100)
 lbl.textContent=doneMin+' / '+goalMin+' dk'
}
async function createStudyPlan(d){
 planBusy=true;render()
 const topic=d.topic.trim(),days=Math.min(30,Math.max(1,+d.days||5)),min=Math.min(480,Math.max(15,+d.min||60))
 let body=''
 try{
  const cfg=await api('/api/health')
  if(cfg.ai){
   const r=await api('/api/ai-plan',{topic,days,minutes:min})
   body=r.reply||''
  }
 }catch{}
 if(!body){
  body=range(days).map(i=>`${i+1}. gün · ${Math.floor(min*.4)} dk ${i===0?'temel kavramlar':i===days-1?'genel tekrar':'eksik konu'}, ${Math.floor(min*.45)} dk ${i%2?'deneme':'soru çözümü'}, ${min-Math.floor(min*.4)-Math.floor(min*.45)} dk analiz.`).join('\n')
 }
 planBusy=false
 draftNote={id:uid(),title:topic+' · '+days+' Gün',body,time:now()}
 go('note')
}
function groupedLinks(items){
 return '<div class="inset-group">'+each(items,([s,p,i,sub=''])=>btn(`${icon(i)}<span>${s}${sub?small(sub):''}</span>${icon('chevron-right')}`,p,'g-row'))+'</div>'
}
function weeklyFocusMin(){
 let t=new Date();t.setHours(0,0,0,0);let monday=+t-((t.getDay()+6)%7)*day
 return (user.log||[]).reduce((s,[d,n])=>s+(d>=monday&&d<monday+7*day?Number(n)||0:0),0)
}
Object.assign(screens,{
 ai(){
  const {doneMin,goalMin}=todayFocusSeconds()
  const askQuick=q=>{go('chat');sendPrompt(q)}
  return `<div class="concierge">`+
   `<span class="kicker">ODAK CONCIERGE · ${esc((aiMode||'CANLI').toLocaleUpperCase('tr'))}</span>`+
   `<h2>Nasıl yardımcı olayım, ${esc(user.name.split(' ')[0])}?</h2>`+
   (listening?'<div class="voice-bar"><span class="v-wave"><i></i><i></i><i></i><i></i></span><span>Dinleniyor… bitince mikrofona tekrar bas</span></div>':'')+
   `<form class="composer concierge-bar" data-submit="${bind(d=>{const q=(d.msg||'').trim();if(!q)return;go('chat');sendPrompt(q)})}">`+
    `<input name="msg" type="text" placeholder="${transcribing?'Sesin yazıya dökülüyor…':listening?'Konuşabilirsin…':'Örn: 2. katta yer ayarla…'}" required maxlength="500" autocomplete="off">`+
    btn(icon('mic'),toggleVoice,'mic-btn'+(listening?' listening':''),listening?'Kaydı bitir ve metne dök':'Sesle yaz')+
    `<button class="send-btn" aria-label="Gönder">${icon('send')}</button>`+
   `</form>`+
   `<div class="starter-list">${each(['2. kat yer ayarla','Soğuk içecek öner','25 dk odak başlat'],q=>btn(q,()=>askQuick(q),'starter'))}</div>`+
   (user.dialog?.length?btn('Sohbete devam et ('+user.dialog.length+' mesaj) '+icon('arrow-right'),'chat','ghost full-ghost'):'')+
  `</div>`+
  `<span class="kicker sec-kicker">ODAK ARAÇLARI</span>`+
  grid(
   btn(`${icon('timer')}<div><b>Pomodoro</b><small>${doneMin} / ${goalMin} dk bugün</small></div>`,'timer','tool-tile')+
   btn(`${icon('calendar-days')}<div><b>Çalışma Planı</b><small>Kişisel program</small></div>`,'plan','tool-tile')
  )+
  groupedLinks([
   ['Çalışma İstatistikleri','stats','chart-column','Haftalık '+weeklyFocusMin()+' dk'],
   ['Aktif Çalışma Oturumu','session','clock',current()?current().place:'Açık oturum yok'],
   ['Notlarım','notes','notebook',user.notes.length?user.notes.length+' kayıt':'Kişisel notlar']
  ])
 },
 chat:chatScreen,
 plan:()=>title('AI Çalışma Planı')+card(planBusy?'<p>ODAK AI kişiselleştirilmiş çalışma planını hazırlıyor…</p>':form(field('Ders veya hedef','topic','text','','required maxlength=100 placeholder="Örn: YKS Matematik · Türev"')+grid(field('Gün sayısı','days','number',5,'required min=1 max=30')+field('Günlük dakika','min','number',60,'required min=15 max=480')),'Plan Oluştur',createStudyPlan)),
 note:()=>title('Plan Önizleme')+card('<h3>'+esc(draftNote.title)+'</h3><p class="answer">'+esc(draftNote.body)+'</p>')+cta('Notlarıma Kaydet',()=>{user.notes.unshift(draftNote);store.save();finish('notes');toast('Not kaydedildi.','ok')}),
 newNote:()=>title('Yeni Not')+card(form(field('Başlık','title','text','','required maxlength=80 placeholder="Örn: Fizik formülleri"')+'<label>Notun<textarea name="body" rows="5" required maxlength="1500" placeholder="Kısa notunu buraya yaz…"></textarea></label>','Kaydet',d=>{
  user.notes.unshift({id:uid(),title:d.title.trim(),body:d.body.trim(),time:now()});store.save();finish('notes');toast('Not eklendi.','ok')
 })),
 notes:()=>row(title('Notlarım')+btn(icon('plus')+' Yeni Not','newNote','on'))+(each(user.notes,(n,i)=>card(row('<div><h3>'+esc(n.title||'Not')+'</h3>'+(n.time?small(date(n.time)):'')+'</div>'+btn(icon('trash-2'),()=>{if(confirm('Bu not silinsin mi?')){user.notes.splice(i,1);store.save();render()}},'step-btn red','Sil'))+'<p class="answer">'+esc(n.body||'')+'</p>'))||card('Kayıtlı not yok. Yeni not ekleyebilir veya çalışma planı kaydedebilirsin.')),
 timer(){
  const goal=user.dailyGoal||90
  const {doneMin}=todayFocusSeconds()
  const C=(2*Math.PI*52).toFixed(2)
  return title('Pomodoro')+
   card('<div class="goal-box"><svg class="goal-ring" viewBox="0 0 124 124"><circle class="goal-track" cx="62" cy="62" r="52"/><circle id="goalArc" class="goal-arc" cx="62" cy="62" r="52" stroke-dasharray="'+C+'" stroke-dashoffset="'+C+'"/></svg><div class="goal-copy"><small>Bugünkü Odak Hedefi</small><h3 id="goalPct">%0</h3><b id="goalLabel">'+doneMin+' / '+goal+' dk</b></div></div>'+
   '<div class="chips">'+each([60,90,120,180],m=>btn(m+' dk',()=>{user.dailyGoal=m;store.save();render()},goal===m?'on':''))+'</div>')+
   card(`<h1 id=clock></h1>`+(user.until?cta('Duraklat',()=>{user.left=user.until-now();user.until=null;render()}):form(field('Odak süresi · dakika','min','number',user.minutes||25,'required min=1 max=120'),user.left?'Devam et':'Başlat',d=>{user.until=now()+(user.minutes===+d.min&&user.left||d.min*60000);user.minutes=+d.min;render()}))+btn('Sıfırla',()=>{user.left=user.until=null;render()},'plain'))
 },
 stats(){
  let t=new Date();t.setHours(0,0,0,0);let monday=+t-((t.getDay()+6)%7)*day
  let a=range(7).map(i=>user.log.reduce((m,[d,n])=>m+(Math.floor((d-monday)/day)===i?n:0),0))
  return title('Çalışma İstatistikleri')+card(`<h3>Bu hafta · ${a.reduce((a,b)=>a+b)} dk</h3><div class="chart">${each(['Pzt','Sal','Çar','Per','Cum','Cmt','Paz'],(s,i)=>`<div>${a[i]}<b style="height:${3+125*a[i]/Math.max(1,...a)}px"></b>${s}</div>`)}</div>`)+small('Tamamlanan Pomodoro ve oturum süreleri')+cta('Pomodoro','timer')
 }
})

function upload(file){
 if(!file)return
 let u=user,img=new Image(),url=URL.createObjectURL(file)
 img.onload=()=>{
  URL.revokeObjectURL(url);if(user!==u)return
  let c=document.createElement('canvas'),n=Math.min(img.width,img.height);c.width=c.height=512
  c.getContext('2d').drawImage(img,(img.width-n)/2,(img.height-n)/2,n,n,0,0,512,512)
  u.photo=c.toDataURL('image/jpeg',.82);store.save();render()
 }
 img.onerror=()=>{URL.revokeObjectURL(url);toast('Bu fotoğraf açılamadı.','err')};img.src=url
}
function logout(){attempt=conversation=null;readyOrderId=null;useReward=false;actions=[];user=null;order=checkout=chosen=edit=draftNote=reg=null;store.login(null);go('login')}
Object.assign(screens,{
 profile(){
  const stamps=user.rewards?user.rewards+' Hediye':(user.stamps||0)+'/5'
  const recCount=(user.res?.length||0)+(user.orders?.length||0)
  return `<div class="portrait">${avatar()}${btn(icon('pencil'),()=>$('#file').click(),'round','Fotoğraf ekle')}<input hidden id=file type=file accept="image/*" onchange="upload(this.files[0])"></div><center>${title(esc(user.name))}${small(esc(user.email))}${user.photo?btn('Fotoğrafı kaldır',()=>{user.photo='';store.save();render()},'plain'):''}</center>`+
   `<div class="stat-strip"><div><b>${weeklyFocusMin()} dk</b><small>Bu hafta</small></div><div><b>${stamps}</b><small>Sadakat</small></div><div><b>${recCount}</b><small>Kayıt</small></div></div>`+
   loyaltyCard()+
   `<span class="kicker sec-kicker">AKTİVİTELERİM</span>`+
   groupedLinks([['Rezervasyonlarım','reservations','calendar-days'],['Siparişlerim','orders','coffee'],['Dolaplarım','locker','lock-keyhole'],['Bildirimler','messages','bell']])+
   `<span class="kicker sec-kicker">HESAP</span>`+
   groupedLinks([['Profili düzenle','edit','pencil'],['Hesap Ayarları','settings','settings']])+
   btn('Çıkış Yap',logout,'plain')
 },
 edit:()=>title('Profili düzenle')+card('<div class="ink-form">'+form(identity(user),'Kaydet',d=>{if(!valid(d))return;Object.assign(user,d);store.login(user);go('profile');toast('Profil güncellendi.','ok')})+'</div>'),
 messages:()=>title('Bildirimler')+each(user.orders,o=>link(stage[phase(o)],()=>{order=o;go('track')},'coffee',date(o.time)))+(each(user.messages,s=>card(esc(s)))||card('Yeni bildirimin yok.')),
 settings:()=>{
  const box=user.crmOutbox||[],synced=box.filter(r=>r.crmStatus==='synced').length,queued=box.length-synced
  return title('Hesap Ayarları')+'<span class="kicker sec-kicker">GÖRÜNÜM</span>'+chips(['Gündüz Odak','Gece Odak','Sistem'],db.theme,i=>{db.theme=i;theme();render()})+'<span class="kicker sec-kicker">RENK PALETİ</span><div class="pal-grid">'+each(palettes,p=>btn(`<span class="pal-dots">${each(p.sw,c=>`<i style="background:${c}"></i>`)}</span><span class="pal-copy"><b>${p.name}</b><small>${p.sub}</small></span>${(db.palette||'imza')===p.id?icon('circle-check'):''}`,()=>{db.palette=p.id;theme();render()},'pal-card'+((db.palette||'imza')===p.id?' on':'')))+'</div>'+'<span class="kicker sec-kicker">CRM ENTEGRASYON</span>'+card(row('<span>Rezervasyonlar</span><span class="badge ok">Canlı Bağlı</span>')+row('<span>Kafe & Dolap</span><span class="badge '+(queued?'warn':'ok')+'">'+(box.length?box.length+' kayıt · '+(queued?queued+' kuyrukta':'senkron'):'Şema hazır')+'</span>')+row(btn(icon('refresh-cw')+' Senkronize Et',async()=>{const r=await flushCrmOutbox(user);render();toast(r.queued?r.queued+' kayıt CRM ucu açılınca aktarılacak.':'Tüm kayıtlar CRM ile senkron.',r.queued?'':'ok')},'ghost')+btn(icon('download')+' CRM JSON',()=>{if(!box.length)return toast('Henüz aktarılacak sipariş veya dolap kaydı yok.');exportCrmOutbox(user);toast('CRM uyumlu JSON dosyası indirildi.','ok')},'ghost')))+'<span class="kicker sec-kicker">UYGULAMA & GÜVENLİK</span>'+groupedLinks([['Şifre Değiştir','changePass','key-round'],['Sunum Verilerini Sıfırla',()=>{if(store.find(demo)?.res.some(live))return toast('Önce aktif rezervasyonlarını kontrol et.','err');if(confirm('Sunum hesabını sıfırlayıp bu hesaba geçmek istiyor musun?')){conversation=attempt=null;readyOrderId=null;useReward=false;store.reset();go('home')}},'refresh-cw']])+card(detail('KVKK',policy)+detail('Destek','Sorun yaşarsan Giriş & Bahçe danışmasına başvur.')+'<h3>SSS</h3>'+each([['Ne zaman açık?','Haftanın her günü 24 saat (Bandırma).'],['Hangi katlarda rezervasyon var?','Giriş & Bahçe (Bahçe 15 kişi, Kafe alanı 30 kişi), 1. Kat (Toplantı odaları 4 oda, Grup masaları 30 yer) ve 2. Kat (Sessiz çalışma alanı 40 masa) için canlı rezervasyon yapılır.'],['Kaç saat rezervasyon yapabilirim?','En az 30 dakika, en fazla 4 saat.'],['Dolaplar nerede?','2. katta 60 adet PIN şifreli dolap (D-01–D-60) bulunur.']],a=>detail(...a)))+btn('Çıkış Yap',logout,'plain')+btn('Hesabımı Kalıcı Sil','delete','danger')
 },
 changePass:()=>title('Şifre Değiştir')+(user.email===demo||!user.pass?card('<p>Sunum hesabının şifresi değiştirilemez. Kendi hesabınla kayıt olarak şifre belirleyebilirsin.</p>'):card('<div class="ink-form">'+form(field('Mevcut şifre','old','password')+field('Yeni şifre (en az 8 karakter, büyük-küçük harf, sayı ve simge)','pass','password')+field('Yeni şifre tekrarı','again','password'),'Şifreyi Güncelle',async d=>{
  if(await digest(d.old,user.pass.split(':')[0])!==user.pass)return toast('Mevcut şifre yanlış.','err')
  let s=d.pass
  if(s!==d.again||s.length<8||![/\p{Lu}/u,/\p{Ll}/u,/\d/,/[^\p{L}\d\s]/u].every(r=>r.test(s)))return toast('Yeni şifre koşullarını ve tekrarı kontrol et.','err')
  user.pass=await digest(s);store.save();go('settings');toast('Şifren güncellendi.','ok')
 })+'</div>')),
 delete:()=>title('Hesabımı Kalıcı Sil')+card(`<form data-submit="${bind(d=>{if(!/^s[iıİI]l$/i.test(d.confirm.trim()))return toast('SİL yazarak onayla.','err');if(user.res.some(live))return toast('Önce aktif rezervasyonlarını iptal et.','err');store.remove();logout();toast('Hesabın silindi.')})}">${field('Fotoğrafın ve tüm yerel hesap kayıtların silinir. Onay için SİL yaz.','confirm','text','','required placeholder="SİL" autocomplete=off')}<button id="delBtn" class="cta" disabled>Hesabımı Kalıcı Sil</button></form>`)
})
if(location.protocol!=='file:'&&'serviceWorker' in navigator&&isSecureContext){
 if(!document.querySelector('link[rel="manifest"]')){let l=document.createElement('link');l.rel='manifest';l.href='manifest.json';document.head.append(l)}
 navigator.serviceWorker.register('./sw.js')
}
api('/api/health').then(()=>{aiMode='Canlı Asistan';if(page==='ai'||page==='chat')render()}).catch(()=>{})
render(true);setInterval(tick,500);setInterval(refresh,12000);refresh()
setInterval(()=>{
 if(page!=='reserve'||!level||!plan)return
 const input=$('[name=date]'),times=$('.timeField span')
 if(!input||!times)return
 input.min=today()
 if(plan.time&&Number.isFinite(instant(plan))&&instant(plan)<now()){plan.time='';times.textContent='Saat seç'}
},1000)
