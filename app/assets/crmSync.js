const CRM_CAFE_IDS=['PRD-KAF-04','PRD-KAF-01','PRD-KAF-02','PRD-KAF-03','PRD-KAF-03','PRD-KAF-05','PRD-KAF-08','PRD-KAF-06','PRD-KAF-09','PRD-KAF-07']
const CRM_LOCKER_ID='PRD-ALN-03'
const CRM_STORAGE_KEY='odak_crm_v1'
const crmIso=(ms=now())=>new Date(ms+3*hour).toISOString().slice(0,19)+'+03:00'
const crmPhone=tel=>{
 const d=String(tel||'').replace(/\D/g,'').replace(/^(0090|90|0)/,'')
 return d.length===10?d:''
}
const crmShortId=prefix=>prefix+'-A'+uid().replace(/[^A-Za-z0-9]/g,'').slice(-8).toUpperCase()

function crmCustomerOf(u,atIso){
 const id=u.crmCustomerId||(u.crmCustomerId=crmShortId('CUS').replace('CUS-','CUS-W'))
 return {
  customerId:id,
  fullName:String(u.name||'ODAK Müşterisi').trim(),
  phone:crmPhone(u.tel)||'5550101050',
  email:String(u.email||'').trim().toLowerCase(),
  channel:'Web',
  status:'active',
  createdAt:atIso
 }
}

function buildCrmOrder(u,ord){
 const createdAt=crmIso(ord.time||now())
 const orderId=ord.crmId||(ord.crmId=crmShortId('ORD'))
 const idempotencyKey='APP-'+orderId
 const customer=crmCustomerOf(u,createdAt)
 let remDiscount=Math.max(0,Math.round((Number(ord.discount)||0)*100))
 const orderItems=[]
 for(const x of ord.items||[]){
  if(x.id==null||x.id<0||x.id>=CRM_CAFE_IDS.length)continue
  const qty=Math.max(1,Math.round(Number(x.qty)||1))
  const unitPriceKurus=Math.round((Number(x.unit)||cost[x.id]||0)*100)
  const lineGross=qty*unitPriceKurus
  let discountKurus=0
  if(remDiscount>0&&x.id<7){
   discountKurus=Math.min(lineGross,remDiscount)
   remDiscount-=discountKurus
  }
  orderItems.push({
   orderItemId:crmShortId('OIT'),
   orderId,
   productId:CRM_CAFE_IDS[x.id],
   quantity:qty,
   unitPriceKurus,
   discountKurus,
   note:x.note||''
  })
 }
 return {
  type:'order',
  id:orderId,
  idempotencyKey,
  createdAt,
  method:ord.method||'',
  customer,
  order:{
   orderId,
   customerId:customer.customerId,
   status:'completed',
   channel:'Web',
   createdAt,
   refunds:[],
   idempotencyKey
  },
  orderItems
 }
}

function buildCrmLocker(u,lockerNo,months,startMs,endMs,method){
 const createdAt=crmIso(startMs||now())
 const endsAt=crmIso(endMs||((startMs||now())+30*day))
 const orderId=crmShortId('ORD')
 const assignmentId=crmShortId('LCK')
 const idempotencyKey='APP-'+assignmentId
 const customer=crmCustomerOf(u,createdAt)
 const qty=Math.max(1,Math.round(Number(months)||1))
 const order={
  orderId,
  customerId:customer.customerId,
  status:'completed',
  channel:'Web',
  createdAt,
  refunds:[],
  idempotencyKey
 }
 const orderItems=[{
  orderItemId:crmShortId('OIT'),
  orderId,
  productId:CRM_LOCKER_ID,
  quantity:qty,
  unitPriceKurus:35000,
  discountKurus:0
 }]
 const lockerAssignment={
  assignmentId,
  customerId:customer.customerId,
  orderId,
  lockerNo,
  startsAt:createdAt,
  endsAt,
  status:'active'
 }
 return {
  type:'locker',
  id:assignmentId,
  idempotencyKey,
  createdAt,
  method:method||'',
  customer,
  order,
  orderItems,
  lockerAssignment
 }
}

function mergeIntoLocalCrm(entry){
 try{
  const raw=localStorage.getItem(CRM_STORAGE_KEY)
  if(!raw)return false
  const backup=JSON.parse(raw)
  if(backup?.format!=='odak-crm-backup'||![1,2].includes(backup.version)||!backup.data||!Array.isArray(backup.data.Orders))return false
  const d=backup.data
  if(!Array.isArray(d.Customers)||!Array.isArray(d.OrderItems)||!Array.isArray(d.AuditLogs))return false
  if(d.Orders.some(o=>o.idempotencyKey===entry.idempotencyKey))return true
  const email=String(entry.customer.email||'').trim().toLowerCase()
  const phone=crmPhone(entry.customer.phone)
  let cust=d.Customers.find(c=>(email&&String(c.email||'').trim().toLowerCase()===email)||(phone&&crmPhone(c.phone)===phone))
  if(!cust){
   cust={...entry.customer}
   d.Customers.push(cust)
  }
  const order={...entry.order,customerId:cust.customerId}
  d.Orders.push(order)
  for(const it of entry.orderItems||[]){
   const {note,...strictItem}=it
   d.OrderItems.push(strictItem)
  }
  if(entry.lockerAssignment&&Array.isArray(d.LockerAssignments)&&!d.LockerAssignments.some(l=>l.assignmentId===entry.lockerAssignment.assignmentId)){
   d.LockerAssignments.push({...entry.lockerAssignment,customerId:cust.customerId})
  }
  d.AuditLogs.push({
   logId:crmShortId('LOG'),
   actor:'Web',
   action:'create',
   entity:entry.type==='locker'?'LockerAssignments':'Orders',
   entityId:entry.id,
   at:entry.createdAt,
   idempotencyKey:entry.idempotencyKey
  })
  backup.exportedAt=new Date().toISOString()
  localStorage.setItem(CRM_STORAGE_KEY,JSON.stringify(backup))
  return true
 }catch{
  return false
 }
}

function markOrderCrmStatus(u,id,status){
 const ord=(u.orders||[]).find(o=>o.crmId===id)
 if(ord)ord.crmStatus=status
}

async function sendCrmEntry(entry){
 const endpoint=entry.type==='locker'?'/api/lockers':'/api/orders'
 try{
  const res=await fetch(endpoint,{
   method:'POST',
   headers:{'Content-Type':'application/json','Idempotency-Key':entry.idempotencyKey},
   body:JSON.stringify(entry),
   signal:AbortSignal.timeout(8000)
  })
  if(res.ok&&res.status!==202){
   const data=await res.json().catch(()=>null)
   if(data?.ok!==false)return true
  }
 }catch{}
 return false
}

async function pushCrmRecord(u,entry){
 if(!u||!entry)return false
 const box=(u.crmOutbox??=[])
 const rec={...entry,crmStatus:'queued'}
 box.unshift(rec)
 if(box.length>100)box.length=100
 if(mergeIntoLocalCrm(entry)){
  rec.crmStatus='synced'
  markOrderCrmStatus(u,entry.id,'synced')
 }
 store.save()
 if(rec.crmStatus==='synced')return true
 const ok=await sendCrmEntry(entry)
 if(ok){
  rec.crmStatus='synced'
  markOrderCrmStatus(u,entry.id,'synced')
  store.save()
  if(page==='track'||page==='settings')render()
  return true
 }
 return false
}

async function flushCrmOutbox(u){
 const box=u?.crmOutbox||[]
 let synced=0,queued=0
 for(const rec of box){
  if(rec.crmStatus==='synced'){synced++;continue}
  const ok=mergeIntoLocalCrm(rec)||(await sendCrmEntry(rec))
  if(ok){
   rec.crmStatus='synced'
   markOrderCrmStatus(u,rec.id,'synced')
   synced++
  }else{
   queued++
  }
 }
 store.save()
 return {synced,queued}
}

function exportCrmOutbox(u){
 const box=u?.crmOutbox||[]
 const custMap=new Map(),Orders=[],OrderItems=[],LockerAssignments=[]
 for(const rec of box){
  if(rec.customer&&!custMap.has(rec.customer.customerId))custMap.set(rec.customer.customerId,rec.customer)
  if(rec.order)Orders.push(rec.order)
  for(const it of rec.orderItems||[]){
   const {note,...strictItem}=it
   OrderItems.push(strictItem)
  }
  if(rec.lockerAssignment)LockerAssignments.push(rec.lockerAssignment)
 }
 const payload={
  format:'odak-app-crm-export',
  schemaVersion:1,
  exportedAt:crmIso(),
  tables:{
   Customers:[...custMap.values()],
   Orders,
   OrderItems,
   LockerAssignments
  }
 }
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'})
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob)
 a.download='ODAK_10_5_CRM_Aktarim.json'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),1500)
}

window.ODAK_CRM_BRIDGE={CRM_CAFE_IDS,CRM_LOCKER_ID,buildCrmOrder,buildCrmLocker,flushCrmOutbox,exportCrmOutbox}
