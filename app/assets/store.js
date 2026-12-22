const key='odak105-v1', now=()=>Date.now()+offset, hour=3600000, day=24*hour, uid=()=>crypto.getRandomValues(new Uint32Array(2)).join('-')
const demo='sunum@odak105.example'
function account(name,email,tel,pass){
 let sample=email===demo, t=now()
 return {name,email,tel,pass,photo:'',cart:[],orders:[],crmOutbox:[],notes:[],dialog:[],stamps:sample?3:0,rewards:0,dailyGoal:90,messages:['ODAK 10,5’e hoş geldin. Kafe siparişlerini Giriş & Bahçe barından alabilirsin.'],locks:{},log:sample?[...[48,72,36,96,55,80].map((m,i)=>[t-(6-i)*day,m]),[t-3600000,35]]:[],res:[]}
}
const store={
 load(){return JSON.parse(localStorage.getItem(key)||'null')||{theme:0,palette:'imza',users:[],intro:false}},
 save(){try{localStorage.setItem(key,JSON.stringify(db))}catch{alert('Cihazda kayıt alanı yetersiz. Son değişiklik saklanamadı.');throw Error('storage')}},
 find(email){return db.users.find(u=>u.email===email)},
 login(u){user=u;db.active=u?.email;this.save()},
 reset(){db.users=db.users.filter(u=>u.email!==demo);this.login(this.sample())},
 sample(){if(!this.find(demo))db.users.push(account('Mehmet Baş',demo,'5550101050',''));return this.find(demo)},
 remove(){db.users=db.users.filter(u=>u!==user);this.login(null)}
}
let db=store.load(),user=store.find(db.active)
if(!['imza','botanik','kutuphane'].includes(db.palette))db.palette='imza'
delete db.eventBase
for(const u of db.users){
 delete u.books
 delete u.list
 delete u.events
 delete u.chat
 if(u.email===demo&&u.name==='Deniz Yılmaz')u.name='Mehmet Baş'
 u.dialog=Array.isArray(u.dialog)?u.dialog:[]
 u.crmOutbox=Array.isArray(u.crmOutbox)?u.crmOutbox:[]
 if(typeof u.stamps!=='number')u.stamps=u.email===demo?3:0
 if(typeof u.rewards!=='number')u.rewards=0
 if(typeof u.dailyGoal!=='number'||u.dailyGoal<15)u.dailyGoal=90
 u.notes=(u.notes||[]).map(n=>typeof n==='string'?{id:uid(),title:'Çalışma Planı',body:n.replace(/<[^>]+>/g,'\n').replace(/\n+/g,'\n').trim(),time:now()}:n)
 u.messages=(u.messages||[]).filter(m=>!/(?: · Kitabı ZK .*alabilirsin\.| iade bildirimi alındı\.|Katılım (?:onaylandı|iptal edildi)\.)$/.test(m))
 u.res=(u.res||[]).filter(r=>r.status)
}
async function digest(s,salt=uid()){
 let b=x=>new TextEncoder().encode(x), k=await crypto.subtle.importKey('raw',b(s),'PBKDF2',false,['deriveBits'])
 return salt+':'+btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:120000,salt:b(salt)},k,256))))
}
