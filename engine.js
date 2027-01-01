'use strict'
const P=['P1','P2','P3','P4','P5'], R=['R1','R2','R3','R4'], items=[...R,...P]
const sum=(a,f=x=>x)=>a.reduce((s,x)=>s+f(x),0), seq=(n,t=1)=>Array.from({length:n},(_,i)=>t+i)
const qt=t=>'Y'+Math.ceil(t/4)+' Q'+((t-1)%4+1)
const dict=(keys,f)=>Object.fromEntries(keys.map((k,i)=>[k,f(k,i)]))
const clone=x=>JSON.parse(JSON.stringify(x))
function initial(demo=false){
 let s={version:1,name:demo?'第20组 · 演示企业':'',demo,t:demo?7:1,end:24,cash:demo?688:0,
 stock:dict(items,(_,i)=>demo?[4,5,4,2,0,1,0,0,0][i]:0),lots:[],lines:[],orders:[],pool:[],loans:[],ar:[],ledger:[],done:[],custom:[],history:[],log:[],budget:[],reserve:[],invest:[],forecast:[],prefs:{},equity:0,retained:0,taxDue:0,
 rule:{lead:{R1:1,R2:1,R3:2,R4:2},price:{R1:10,R2:10,R3:10,R4:10},bom:{P1:['R1'],P2:['R2','R3'],P3:['R1','R3','R4'],P4:['P1','R1','R3'],P5:['P2','R2','R4']},fee:10,admin:10,rent:0,rate:5,long:10,tax:25,limit:3,buffer:1,extra:2,urgent:3,discount:10,discountFar:12.5,maxYears:3,minLoan:1,fine:30,slots:8,markets:'本地 区域 国内',iso:'ISO9000',license:'P1 P2 P3 P4 P5',ad:'15,45,75,105',bidFee:15,revision:1}}
 if(demo){
 s.lines=['P2','P3','P2','P3','P5','P1'].map((p,i)=>({id:'L0'+(i+1),type:i===4?'柔性线':i===5?'手工线':'自动线',p,ready:4,cycle:i===5?2:1,change:i>=4?0:1,turn:i>=4?0:20,value:80,dep:10,maint:8,score:i===4?12:8}))
 s.orders=[['S231_03','P2',3,8,252,0],['S235_06','P3',2,8,186,1],['S241_12','P5',1,8,160,2],['S242_08','P1',1,9,65,0]].map(([id,p,n,due,total,term],i)=>({id,p,n,due,total,term,market:['本地','区域','国内','本地'][i],iso:'无'}))
 s.lots=[{p:'R3',n:3,due:7,value:30},{p:'R2',n:4,due:8,value:40}]
 s.ar=[{due:7,value:135},{due:9,value:205}]
 s.loans=[{kind:'短贷',due:9,value:240,interest:12}]
 s.custom=['核对季初库存与在途原料','确认本季研发投入']
 s.done=['custom0']
 }
 s.equity=net(s);return s
}
function cost(s,p,path=[]){
 if(R.includes(p))return s.rule.price[p]
 if(!P.includes(p)||path.includes(p))throw Error('配方无效或包含循环引用')
 return s.rule.fee+sum(s.rule.bom[p],x=>cost(s,x,[...path,p]))
}
function builtBy(l,t){return (l.built??l.ready)<=t&&!l.installments?.length}
function assets(s){return {现金:s.cash,应收款:sum(s.ar,a=>a.value),原材料:sum(R,p=>s.stock[p]*cost(s,p)),产成品:sum(P,p=>s.stock[p]*cost(s,p)),在制品:sum(s.lines,l=>l.job?.value||0),设备净值:sum(s.lines.filter(l=>builtBy(l,s.t)),l=>l.value),在建工程:sum(s.lines.filter(l=>!builtBy(l,s.t)),l=>l.value),自有厂房:sum(s.invest,x=>x.asset||0)}}
function buildsDue(s){
 return s.lines.filter(l=>l.installments?.length&&l.nextBuild===s.t)
}
function settleBuilds(s,ids){
 const due=buildsDue(s),chosen=new Set(ids)
 if(!due.length||ids.some(id=>!due.some(l=>l.id===id)))throw Error('本季续建清单已变更，请重新核对')
 const amount=sum(due,l=>chosen.has(l.id)?l.installments[0]:0)
 if(amount&&s.cash-amount<s.rule.buffer)throw Error('续建后现金低于下限，请减少勾选或先安排资金')
 for(const l of due){
  if(chosen.has(l.id)){
   const paid=l.installments.shift()
   l.value+=paid
   record(s,'续建产线 · '+l.id,-paid,{construction:paid})
  }else{
   l.built++;l.ready++
  }
  l.nextBuild++
 }
 if(s.done.includes('report'))s.done=s.done.filter(k=>k!=='report')
 return amount
}
function debt(s){return sum(s.loans,x=>x.value)+s.taxDue}
function net(s){return sum(Object.values(assets(s)))-debt(s)}
function report(s){
 let l=s.ledger.filter(x=>Math.ceil(x.t/4)===Math.ceil(s.t/4)),tot=k=>sum(l,x=>x[k]||0)
 let revenue=tot('rev'),direct=tot('direct'),expense=tot('expense'),finance=tot('finance'),depreciation=tot('dep'),profit=revenue-direct-expense-finance-depreciation,tax=Math.round(Math.max(0,profit+Math.min(0,s.retained))*s.rule.tax/100)
 return {revenue,direct,expense,finance,depreciation,profit,tax,income:profit-tax,l}
}
function record(s,label,delta,data={}){
 s.cash+=delta
 s.ledger.push({t:s.t,label,delta,balance:s.cash,...data})
}
function eligible(s,o){
 let r=s.rule
 if(!r.markets.split(/\s+/).includes(o.market))return '市场未开拓'
 if(o.iso&&o.iso!=='无'&&!r.iso.split(/\s+/).includes(o.iso))return '认证不足'
 if(!r.license.split(/\s+/).includes(o.p))return '缺生产许可'
 return ''
}
// Tasks use half-open intervals. Each attempt reserves output, materials and machine slots together.
function plan(s,orders=s.orders){
 const r=s.rule,t=s.t
 let a={lots:items.map(p=>({p,n:s.stock[p],due:t})).concat(clone(s.lots),s.lines.filter(l=>l.job).map(l=>({p:l.job.p,n:1,due:l.job.due}))),jobs:[],buy:[],used:[],miss:[],ship:[]}
 let reason='',attempts=0
 function take(p,due,id){
 if(++attempts>1500){reason='排程搜索上限';return false}
 // Backward scheduling visits later starts first. Only jobs inside the lead
 // time must lock existing material now. They use the latest eligible lot
 // so a job starting earlier can still claim an earlier delivery.
 const raw=R.includes(p)
 if(raw&&due-r.lead[p]>=t){
  a.buy.push({p,buy:due-r.lead[p],due,id})
  return true
 }
 let lot=a.lots.filter(x=>x.p===p&&x.n>0&&x.due<=due).sort((x,y)=>raw?y.due-x.due:x.due-y.due)[0]
 if(lot){lot.n--;a.used.push({p,due,id,arrival:lot.due});return true}
 if(raw){
  const buy=due-r.lead[p]
  reason=p+' 缺料，最晚 '+(buy<1?'开局前':qt(buy))+' 订购'
  return false
 }
 if(!r.license.split(/\s+/).includes(p)){reason=p+' 尚无许可';return false}
 let candidates=[]
 for(let l of s.lines){
 let first=Math.max(l.ready,l.job?.due||t,t)
 for(let start=due-l.cycle;start>=first;start--){
 let end=start+l.cycle, jobs=a.jobs.filter(j=>j.line===l.id).sort((x,y)=>x.start-y.start)
 let prev=jobs.filter(j=>j.start<start).at(-1),next=jobs.find(j=>j.start>=start)
 let turn=(prev?.p||l.p)!==p
 if(start-(turn?l.change:0)<(prev?.end||first)||next&&end+(next.p===p?0:l.change)>next.start)continue
 candidates.push({line:l.id,start,end,p,id,turn,change:l.change,fee:l.turn})
 }
 }
 if(!candidates.length)reason=p+' 无可用产线时段'
 let firstReason=''
 for(let j of candidates.sort((x,y)=>y.start-x.start||Number(x.turn)-Number(y.turn))){
 if(attempts>1500)break
 let saved=clone(a);a.jobs.push(j)
 if(r.bom[p].every(k=>take(k,j.start,id)))return true
 firstReason ||= reason; a=saved
 }
 if(firstReason)reason=firstReason; return false
 }
 for(let o of [...orders].sort((x,y)=>x.due-y.due)){
 let count=0
 for(let i=0;i<o.n;i++){
 attempts=0;reason='交期已过'
 if(o.due<t||!take(o.p,o.due,o.id))break
 count++
 }
 if(count<o.n)a.miss.push({...o,short:o.n-count,reason})
 else a.ship.push(o)
 }
 // Net the remaining requirements in start order, once per successful plan.
 // A failed attempt has already rolled back its provisional purchase rows.
 const supply=a.lots.filter(x=>R.includes(x.p)&&x.n>0).sort((x,y)=>x.due-y.due)
 a.buy=a.buy.sort((x,y)=>x.due-y.due).filter(({p,due,id})=>{
  const lot=supply.find(x=>x.p===p&&x.n>0&&x.due<=due)
  if(!lot)return true
  lot.n--;a.used.push({p,due,id,arrival:lot.due})
  return false
 })
 for(let l of s.lines){
 let prev=l.p
 for(let j of a.jobs.filter(j=>j.line===l.id).sort((x,y)=>x.start-y.start)){
 j.turn=prev!==j.p;j.from=j.start-(j.turn?l.change:0);prev=j.p
 }
 }
 return a
}
function moves(s,a,t){
 let r=s.rule,annual=t%4===0,steps=[]
 function put(label,value,extra={}){if(value)steps.push({label,value,...extra})}
 if(t===s.t)put('缴纳所得税',-s.taxDue)
 for(const q of dues(s,t))put(q.kind+(q.final?'还本付息':'付息'),-q.total,{loan:q.i})
 for(let l of s.lots.filter(x=>x.due===t))put(l.p+' 到货 × '+l.n,-l.value)
 put('计划到货',-sum(a.buy.filter(x=>x.due===t),x=>r.price[x.p]))
 for(const l of s.lines)put(l.id+' 续建',-(l.installments?.[t-l.nextBuild]||0))
 for(let j of a.jobs){
 if(j.from===t&&j.turn)put(j.line+' 转产',-j.fee)
 if(j.start===t)put(j.line+' 开工 '+j.p,-r.fee)
 }
 put('应收到账',sum(s.ar.filter(x=>x.due===t||t===s.t&&x.due<t),x=>x.value),{collection:true})
 for(let x of a.ship)if(x.due+x.term===t)put(x.id+' 回款',x.total)
 if(!s.done.includes('admin')||t!==s.t)put('管理费',-r.admin)
 if(annual&&(!s.done.includes('year')||t!==s.t))put('维修与租金',-sum(s.lines.filter(x=>(x.built??x.ready)<=t),x=>x.maint)-r.rent)
 return steps
}
function forecast(s,a=plan(s),n=4){
 let cash=s.cash
 return seq(Math.min(s.end-s.t+1,n),s.t).map(t=>{
 let min=cash,steps=moves(s,a,t),start=cash
 for(let x of steps){x.balance=cash+=x.value;min=Math.min(min,cash)}
 return {t,cash,min,start,steps}
 })
}
function assess(s,o,base=plan(s)){
 const a=plan(s,[...s.orders,o]),f=forecast(s,a,Math.max(4,o.due-s.t+1))
 const diff=sum(a.jobs,j=>j.turn?j.fee:0)-sum(base.jobs,j=>j.turn?j.fee:0)
 let bad=a.miss.find(x=>x.id===o.id)||a.miss.find(x=>x.short>(base.miss.find(y=>y.id===x.id)?.short||0))
 return {why:eligible(s,o)||(bad?bad.id+' '+bad.reason:Math.min(...f.map(x=>x.min))<s.rule.buffer?'资金不足':''),gain:o.total-cost(s,o.p)*o.n-diff-(o.extra||0)}
}
function prepare(s,targets,ratio=1){
 let a=plan(s),stock=clone(s.stock),out=[],planned=[]
 let by=t=>a.jobs.filter(j=>j.start===t)
 for(let t=s.t;t<=Math.max(s.t,...targets.map(x=>x.t));t++){
 for(let x of s.lots)if(x.due===t)stock[x.p]+=x.n
 for(let x of a.buy)if(x.due===t)stock[x.p]++
 let req=dict(R,()=>0)
 function explode(p,n){if(R.includes(p))req[p]+=n;else s.rule.bom[p].forEach(k=>explode(k,n))}
 for(let j of by(t))for(let p of s.rule.bom[j.p])if(R.includes(p))stock[p]--
 for(let x of targets.filter(x=>x.t===t)){
 let n=Math.ceil(Math.max(0,x.n-by(t).filter(j=>j.p===x.p).length)*ratio)
 if(n)planned.push({p:x.p,n,t})
 explode(x.p,n)
 }
 for(let p of R){
 let reserved=a.used.filter(x=>x.p===p&&x.due>t&&x.arrival<=t).length
 let n=Math.max(0,req[p]+(targets.some(x=>x.t===t)?s.rule.safety||0:0)-Math.max(0,stock[p]-reserved))
 if(n)out.push({p,n,due:t,buy:t-s.rule.lead[p],value:n*s.rule.price[p]})
 stock[p]+=n-req[p]
 }
 }
 return {out,planned}
}
// Contract amounts are in 万元. A long loan has one interest payment per anniversary.
function dues(s,t=s.t){
 const rows=[]
 s.loans.forEach((l,i)=>{
  const final=l.due===t||(t===s.t&&l.due<t)
  if(!final&&(l.kind!=='长贷'||l.due<t||(l.due-t)%4||l.last>=t||!l.interest))return
  const principal=final?l.value:0
  rows.push({i,kind:l.kind,principal,interest:l.interest,total:principal+l.interest,final})
 })
 // At year opening, annual long-loan service precedes the short-loan debit.
 return rows.sort((a,b)=>Number(a.kind==='短贷')-Number(b.kind==='短贷'))
}
function credit(s){
 const base=s.equity+s.retained,limit=Math.max(0,Math.floor(base*s.rule.limit))
 const principal=kind=>sum(s.loans.filter(l=>l.kind===kind),l=>l.value)
 const short=principal('短贷'),long=principal('长贷'),used=long+short
 const now=dues(s),paidFirst=s.taxDue+sum(now,x=>x.total)
 const shortDue=sum(now.filter(q=>q.kind==='短贷'),q=>q.total)
 const prior=paidFirst-shortDue,started=s.done.includes('quarterStarted')
 const canBorrow=!prior&&!s.done.includes('loanClosed')
 const longOpen=canBorrow&&s.t%4===1&&!started&&!s.done.includes('longClosed')
 const shortOpen=canBorrow&&!shortDue
 const discountOpen=!prior&&(!shortDue||!started&&!s.done.includes('earlyDiscountClosed'))
 const earlyGap=shortDue?Math.max(0,Math.ceil(paidFirst+s.rule.buffer-s.cash)):0
 const liabilities=debt(s)+report(s).tax,total=sum(Object.values(assets(s)))
 const free=Math.max(0,limit-used),min=s.rule.minLoan??1
 return {base,limit,short,long,used,now,paidFirst,liabilities,total,free,min,
  prior,shortDue,earlyGap,shortOpen,longOpen,discountOpen,started,
  ratio:total?100*liabilities/total:null,equity:total-liabilities,
  available:free>=min&&(shortOpen||longOpen)?free:0}
}
function loanContract(s,kind,value,years=1){
 const long=kind==='长贷',rate=long?s.rule.long:s.rule.rate
 return {kind,value,due:s.t+4*(long?years:1),interest:Math.round(value*rate/100),last:s.t,issued:s.t,rate}
}
function discountRate(s,l){
 const n=l.due-s.t
 return n<1||n>4?null:n<=2?s.rule.discount:(s.rule.discountFar??12.5)
}
// Funds that can actually arrive before the short-loan debit. No prospective
// release of principal, new short loan or collection is counted here.
function openingFunding(s,c=credit(s)){
 const gap=c.earlyGap,limit=c.longOpen?c.available:0
 const bills=c.discountOpen?s.ar.map((l,i)=>({i,n:l.due-s.t,rate:discountRate(s,l),value:Math.floor(l.value)}))
  .filter(b=>b.rate!==null&&b.value>0&&b.rate<100):[]
 const net=(v,rate)=>v-Math.ceil(v*rate/100)
 const total=sum(bills,b=>net(b.value,b.rate))
 const principal=gap&&limit>=gap?Math.max(c.min,gap):0
 let invoice=null
 if(gap)for(const b of bills){
  if(net(b.value,b.rate)<gap)continue
  let lo=1,hi=b.value
  while(lo<hi){
   const mid=Math.floor((lo+hi)/2)
   if(net(mid,b.rate)>=gap)hi=mid
   else lo=mid+1
  }
  if(!invoice||lo<invoice.face)invoice={i:b.i,face:lo,net:net(lo,b.rate),rate:b.rate}
 }
 return {gap,limit,bills,principal,invoice,total,remaining:Math.max(0,gap-limit-total)}
}
function debtCalendar(s,a=plan(s)){
 const end=s.loans.reduce((m,l)=>Math.max(m,l.due),s.end)
 const f=forecast(s,a,s.end-s.t+1)
 return seq(end-s.t+1,s.t).map((t,i)=>{
  const payments=dues(s,t),principal=sum(payments,l=>l.principal),interest=sum(payments,l=>l.interest)
  const row=f[i],after=row?row.start-(i===0?s.taxDue:0)-principal-interest:null
  const gap=row?Math.max(0,s.rule.buffer-row.min):null
  const stop=row?.steps.find(x=>x.balance<s.rule.buffer)
  const reason=gap?(row.start<s.rule.buffer?'期初结转':stop?.label||'季内付款'):''
  return {t,principal,interest,payments,after,gap,reason,row}
 })
}
function financing(s,a=plan(s),{spend=0,years=1,reserve=s.rule.buffer}={}){
 // Assess today's funding over the next four quarters, until just before new debt service begins.
 const c=credit(s),full=forecast(s,a,s.end-s.t+1),flows=full.slice(0,4),horizon=flows.at(-1).t
 const opening=openingFunding(s,c)
 const blocked=c.prior>0||opening.remaining>0
 const needs=Array(flows.length+1).fill(-Infinity)
 for(const f of flows){
  let i=Math.max(0,f.t-s.t-1)
  const mark=balance=>{needs[i]=Math.max(needs[i],reserve+spend-balance)}
  mark(f.start)
  for(const step of f.steps){
   if(step.collection)i=f.t-s.t
   mark(step.balance)
  }
 }
 const gap=Math.max(0,Math.ceil(Math.max(...needs))),choices={}
 const bills=opening.bills
 function keep(key,opt){
  let old=choices[key]
  if(old){
   const diff=key==='least'?opt.principal-old.principal||opt.cost-old.cost:opt.cost-old.cost||opt.principal-old.principal
   if(diff>0||(!diff&&opt.face>=old.face))return
  }
  choices[key]=opt
 }
 const kinds=[...(c.shortOpen?['短贷']:[]),...(c.longOpen?['长贷']:[])]
 // Only a four-quarter invoice can still be outstanding on the first repayment date.
 // Check the pre-collection low separately, then reduce future receipts by its face.
 const future=full.slice(4).map(f=>{
  let pre=f.start,post=Infinity,received=false
  for(const step of f.steps){
   if(step.collection)received=true
   if(received)post=Math.min(post,step.balance)
   else pre=Math.min(pre,step.balance)
  }
  return {t:f.t,pre,post}
 })
 function survives(opt){
  const l=opt.loan,last=sum(opt.parts,b=>s.ar[b.i].due===s.t+4?b.value:0)
  return future.every(f=>{
   const service=l?Math.floor((Math.min(f.t,l.due)-s.t)/4)*l.interest+(f.t>=l.due?l.value:0):0
   const adjustment=opt.principal-spend-opt.fee-service
   return Math.min(f.pre+(f.t===s.t+4?last:0),f.post)+adjustment>=reserve
  })
 }
 function offer(needed,face,fee,parts){
  const principal=needed>0?Math.max(c.min,Math.ceil(needed)):0
  if(principal>c.available||blocked)return
  for(const kind of principal?kinds:['']){
   const loan=principal?loanContract(s,kind,principal,years):null
   const cost=fee+(loan?loan.interest*(kind==='短贷'?1:years):0)
   const opt={kind,principal,loan,cost,fee,parts,face,net:face-fee+principal}
   if(principal&&!face)keep(kind,opt)
   if(!principal&&face)keep('贴现',opt)
   if(principal&&face)keep('组合',opt)
   keep('best',opt);keep('least',opt)
   if(survives(opt))keep('safe',opt)
  }
 }
 offer(gap,0,0,[])
 if(gap&&!blocked&&bills.length){
  // Compare invoice prefixes in two orders. A discounted receipt stops helping at its original collection step.
  const latest=(x,y)=>y.n-x.n||x.rate-y.rate||y.value-x.value
  for(const order of [[...bills].sort(latest),[...bills].sort((x,y)=>x.rate-y.rate||latest(x,y))]){
   let gaps=needs.slice(),face=0,fee=0,parts=[]
   for(const b of order){
    const before=Math.max(...gaps.slice(0,b.n)),after=Math.max(...gaps.slice(b.n))
    const scan=v=>{
     if(v<=0||v>b.value)return
     const charge=Math.ceil(v*b.rate/100)
     if(charge>=v)return
     const need=Math.max(before-v,after)+charge
     offer(need,face+v,fee+charge,[...parts,{i:b.i,value:v,fee:charge,rate:b.rate}])
    }
    const step=Math.max(1,Math.ceil(b.value/1200))
    for(let v=1;v<=b.value;v+=step)scan(v)
    // Keep exact capacity, fee and timing boundaries for very large invoices too.
    for(const edge of [b.value,before-after,...[0,c.min,c.available].map(m=>(before-m)/(1-b.rate/100))]){
     if(Number.isFinite(edge))for(let d=-1;d<=1;d++)scan(Math.ceil(edge)+d)
    }
    const charge=Math.ceil(b.value*b.rate/100)
    if(charge>=b.value)continue
    face+=b.value;fee+=charge
    parts.push({i:b.i,value:b.value,fee:charge,rate:b.rate})
    gaps=gaps.map((g,j)=>g+charge-(j<b.n?b.value:0))
   }
  }
 }
 return {c,spend,years,reserve,horizon,blocked,gap,choices,bills,opening}
}
function financingImpact(s,a,opt,spend=0,reserve=s.rule.buffer){
 const x=clone(s)
 x.cash+=opt.net-spend
 if(opt.loan)x.loans.push(opt.loan)
 for(const p of opt.parts)x.ar[p.i].value-=p.value
 const f=forecast(x,a,x.end-x.t+1)
 const min=Math.min(...f.map(q=>q.min)),first=f.find(q=>q.min<reserve)
 const inGame=opt.loan?Math.floor((Math.min(s.end,opt.loan.due)-s.t)/4)*opt.loan.interest:0
 return {min,first:first?.t,close:f.at(-1).cash,inGame:inGame+opt.fee,post:opt.loan&&opt.loan.due>s.end?opt.principal+opt.cost-opt.fee-inGame:0}
}
function leverage(s,a,v){
 const {spend,e,pt,fine,loss,plus,ready,years,kind}=v
 const {gap,c,blocked}=financing(s,a,{spend,years})
 const need=gap?Math.max(gap,c.min):0
 const added=ready<=s.end?plus:0,base=e*(1+pt/100)-fine
 return [['维持现状',0,0],['自有资金',0,spend],['按需贷款',need,spend],['额度用满',c.available,spend]].map(([label,n,out],i)=>{
  const loan=n?loanContract(s,kind,n,years):null
  const opt={loan,principal:n,net:n,fee:0,parts:[],cost:loan?loan.interest*(kind==='短贷'?1:years):0}
  const effect=financingImpact(s,a,opt,out)
  const equity=e-(i?loss:0)-effect.inGame,points=pt+(i?added:0),score=equity*(1+points/100)-fine
  const reason=c.prior?'待结清税款或长贷':blocked?'季初扣款不足':n>c.available||i===3&&!n?'额度或窗口受限':n&&kind==='长贷'&&!c.longOpen?'长贷窗口已关':n&&kind==='短贷'&&!c.shortOpen?'待归还旧短贷':effect.first?qt(effect.first)+' 跌破下限':equity<0?'期末负权益':a.miss.length?'订单待解决':''
  return {...effect,label,n,loan,interest:opt.cost,equity,points,score,change:score-base,reason,idle:Math.max(0,n-need)}
 })
}

const ERP={assets,buildsDue,settleBuilds,credit,dues,loanContract,discountRate,openingFunding,debtCalendar,financing,financingImpact,leverage,initial,cost,plan,assess,prepare,forecast,report,record,net}
if(typeof module!=='undefined')module.exports=ERP

