'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {initial,cost,plan,assess,forecast,record,report,net,prepare}=require('./engine')
const line=(id,p,cycle=1)=>({id,p,cycle,ready:1,value:0,turn:0,change:0,maint:0})
const order=(p,n,due)=>({id:'S001',p,n,due,market:'本地',total:100,term:0})
test('三条手工线跨季生产，旧在途到货仍支付 50',()=>{
 let s=initial(false);s.t=3;s.lines=[1,2,3].map(i=>line('L'+i,'P2',2));s.orders=[order('P2',3,7)]
 s.lots=[{p:'R3',n:1,due:5,value:10}];s.stock.R2=1
 let a=plan(s);assert.equal(a.jobs.length,3);assert.deepEqual(a.buy.map(l=>l.buy).sort(),[3,3,4,4])
 assert.equal(forecast(s,a)[2].steps.filter(l=>l.label.includes('到货')).reduce((n,l)=>n+l.value,0),-50)
})
test('P5 需要自制 P2，子件失败后回滚',()=>{
 let s=initial(false);s.lines=[line('A','P5')];s.orders=[order('P5',1,2)];s.stock.R2=3;s.stock.R4=2;s.stock.R3=2
 let a=plan(s);assert.equal(a.miss[0].short,1);assert.equal(a.jobs.length+a.used.length+a.buy.length,0)
 s.orders[0].due=3;a=plan(s);assert.deepEqual(a.jobs.map(j=>j.start),[2,1]);assert.equal(cost(s,'P5'),60)
})
test('缺料逾期，不能移到当季订购',()=>{
 let s=initial(false);s.lines=[line('a','P2')];s.orders=[order('P2',1,3)]
 let a=plan(s);assert.equal(a.buy.length,0);assert.match(a.miss[0].reason,/R3/)
})
test('产能冲突不得判为可接',()=>{
 let s=initial(false);s.stock.P2=1;s.orders=[order('P2',1,2)]
 assert.ok(assess(s,{...s.orders[0],id:'second'}).why)
})
test('预测五件 P3 与正式订单抵扣、不重复采购',()=>{
 let s=initial(false);s.t=3;s.lines=[line('A','P3')];s.orders=[order('P3',1,6)]
 let o=prepare(s,[{p:'P3',n:5,t:5}]).out
 assert.equal(o.reduce((z,x)=>z+x.value,0),120)
 s.orders=[];o=prepare(s,[{p:'P3',n:5,t:5}]).out;assert.deepEqual(o.map(x=>x.buy),[4,3,3]);assert.equal(o.reduce((z,x)=>z+x.value,0),150)
 s.lots=o;assert.deepEqual(prepare(s,[{p:'P3',n:3,t:5}]).out,[])
})
test('先开工后回款，保持正现金需补 11',()=>{
 let s=initial(false);s.cash=70;s.lots=[{p:'R1',value:50,n:5,due:1}];s.ar=[{value:40,due:1}];s.rule.admin=0
 let a=plan(s);a.jobs=[1,2,3].map(i=>({start:1,line:i,p:'P1'}))
 let f=forecast(s,a)[0];assert.equal(f.min,-10);assert.equal(f.cash,30);assert.equal(s.rule.buffer-f.min,11)
})
test('赊销后回款与贴现不重复确认收入',()=>{
 let s=initial(false);s.stock.P2=1;s.equity=net(s)
 s.stock.P2--;s.ar.push({value:80,due:2});record(s,'交货',0,{direct:30,rev:80})
 assert.equal(report(s).profit,50);s.ar.pop();record(s,'贴现',72,{finance:8})
 assert.equal(report(s).revenue,80);assert.equal(net(s),s.equity+report(s).profit)
})
test('禁止递归配方',()=>{let s=initial();s.rule.bom.P2=['P5'];assert.throws(()=>cost(s,'P2'))})

const vm=require('node:vm'),fs=require('node:fs')
function ui(db=new Map()){
 const nodes={}
 const ctx=vm.createContext({console,scrollTo(){},setTimeout(){},clearTimeout(){},localStorage:{getItem:k=>db.get(k)||null,setItem:(k,v)=>db.set(k,v)},document:{addEventListener(){},querySelector:k=>nodes[k]??={style:{},classList:{add(){},remove(){}},close(){this.open=false},showModal(){this.open=true},querySelectorAll(){return []}}}})
 ctx.location={protocol:'file:'}
 const run=script=>vm.runInContext(script,ctx)
 for(const name of ['engine.js','app.js'])run(fs.readFileSync(__dirname+'/'+name,'utf8'))
 return {ctx,nodes,db,run,view:()=>nodes['#view'].innerHTML}
}
test('初次打开没有业务数据、金额和预设待办，教程自动展开',()=>{
 const {run,view,db}=ui()
 assert.equal(run('s.cash+s.equity+s.orders.length+s.lines.length+s.lots.length+s.loans.length+s.ar.length+s.custom.length+sum(Object.values(s.stock))'),0)
 assert.equal(run('s.name'),'')
 assert.equal(db.size,0)
 assert.match(view(),/新建企业/)
 assert.match(view(),/从一份空白账本开始/)
 assert.doesNotMatch(view(),/S231_03|688|预计最低余额|管理费|演示企业/)
 run('newCompany()')
 assert.doesNotMatch(run('dlg.innerHTML'),/value="(666|6|第20组)"/)
})
test('教程进度刷新后继续，跳过或完成后可重新打开',()=>{
 let db=new Map(),first=ui(db)
 first.run('selectLesson(3)')
 let resumed=ui(db)
 assert.match(resumed.view(),/从交货季倒推/)
 resumed.run('leaveGuide(false)')
 let skipped=ui(db)
 assert.doesNotMatch(skipped.view(),/从一份空白账本开始/)
 skipped.run('openGuide()')
 assert.match(skipped.view(),/从一份空白账本开始/)
 skipped.run('leaveGuide(true)')
 assert.match(ui(db).view(),/打开教程/)
 assert.equal(db.has('hengce_v1'),false)
})
test('旧版演示进度保留，但首次打开不会自动装载',()=>{
 const demo=initial(true);demo.cash=234
 const db=new Map([['hengce_v1',JSON.stringify(demo)]])
 const app=ui(db)
 assert.equal(app.run('s.cash'),0)
 assert.match(app.view(),/继续示例/)
 app.run('switchWorkspace(demoKey)')
 assert.equal(app.run('s.cash'),234)
 app.run('switchWorkspace(mainKey)')
 assert.equal(app.run('s.cash'),0)
})
test('切换示例及撤销均不会修改原企业或其撤销记录',()=>{
 let real=initial();real.name='正式企业';real.cash=123;real.equity=123
 const saved=JSON.stringify(real),db=new Map([['hengce_v1',saved],['hengce_v1undo',saved]])
 const {run}=ui(db)
 assert.equal(run('s.cash'),123)
 run("switchWorkspace(demoKey);confirmBox=(name,html,fn)=>fn();receive();undo();switchWorkspace(mainKey)")
 assert.equal(run('s.cash'),123)
 assert.equal(db.get('hengce_v1'),saved);assert.equal(db.get('hengce_v1undo'),saved)
 assert.equal(JSON.parse(db.get('hengce_v1_practice')).cash,688)
})
test('试算表在主动填入示例前无预置数据',()=>{
 const {run,view}=ui()
 run("switchWorkspace(demoKey);go('factory','组合试算')")
 assert.match(view(),/填入示例/);assert.doesNotMatch(view(),/value="2,3,3,2"|value="55"/)
 run("go('chart','竞标报价')")
 assert.match(view(),/填入示例/);assert.doesNotMatch(view(),/80 3 1/)
 run("go('chart','广告预算')");assert.doesNotMatch(view(),/value="45"/)
})
test('页面渲染及示例入库、撤销、季度结转',()=>{
 const {run,db}=ui()
 run("switchWorkspace(demoKey);for(let k in pages)go(k);go('order','可交速查');go('factory','组合试算');go('box','跨年备料');go('cash','长期投资');go('chart','竞标报价');go('book','现金流量');go('home');confirmBox=(name,html,fn)=>fn();receive()")
 const saved=()=>JSON.parse(db.get('hengce_v1_practice'))
 assert.equal(saved().cash,658);assert.equal(saved().stock.R3,7)
 run('undo()');assert.equal(saved().cash,688)
 run("receive();collect();fee('admin');advance()");assert.equal(saved().t,8);assert.equal(saved().cash,783)
 assert.equal(db.has('hengce_v1'),false)
})

const {credit,dues,loanContract,discountRate,debtCalendar,financing,financingImpact,leverage}=require('./engine')
function treasury(cash=100){
 const s=initial();s.name='训练企业';s.equity=s.cash=cash;s.rule.admin=0
 return s
}
test('长贷只在周年付息，末年还本，借入当季不付息',()=>{
 const s=treasury(500)
 s.loans.push(loanContract(s,'长贷',100,3),loanContract(s,'短贷',80))
 const cal=debtCalendar(s).filter(q=>q.payments.length)
 assert.deepEqual(cal.map(q=>[q.t,q.principal,q.interest,q.after]),[[5,80,14,406],[9,0,10,396],[13,100,10,286]])
 s.t=5;s.loans[0].last=5
 assert.equal(dues(s).length,1)
 assert.equal(forecast(s)[0].cash,416)
 assert.deepEqual(debtCalendar(s).filter(q=>q.payments.length).map(q=>q.interest),[4,10,10])
})
test('授信按上年权益，负债含当年计税及上期待缴，未达最低额不可贷',()=>{
 const s=treasury(100);s.retained=10;s.taxDue=5
 s.loans.push(loanContract(s,'长贷',125,2),loanContract(s,'短贷',200))
 record(s,'销售',100,{rev:100})
 let c=credit(s)
 assert.equal(c.limit,330);assert.equal(c.free,5);assert.equal(c.liabilities,355)
 assert.equal(c.equity,net(s)-report(s).tax)
 s.rule.minLoan=6;assert.equal(credit(s).available,0)
 s.retained=-200;assert.equal(credit(s).limit,0)
 assert.equal(credit(treasury(0)).ratio,null)
})
test('税款和本息在到期应收之前，余额为零也要预警，后借款无法挽救',()=>{
 const s=treasury(110);s.taxDue=5;s.ar=[{due:1,value:200}]
 s.loans=[{kind:'短贷',value:100,interest:5,due:1}]
 const q=debtCalendar(s)[0]
 assert.deepEqual([q.after,q.gap,q.row.cash],[0,1,200])
 assert.equal(q.reason,'短贷还本付息')
 const r=financing(s)
 assert.ok(r.blocked);assert.equal(r.choices.best,undefined)
})
test('两档贴现按剩余季度并向上取整，原到期日不重复收款',()=>{
 const s=treasury(10);s.ar=[{value:100,due:5}];s.done=['loanClosed']
 assert.deepEqual([1,2,3,4,5,6].map(due=>discountRate(s,{due})),[null,10,10,12.5,12.5,null])
 const a=plan(s),r=financing(s,a,{spend:50}),o=r.choices.best
 assert.equal(o.principal,0);assert.equal(o.face,47);assert.equal(o.fee,6);assert.equal(o.net,41)
 assert.equal(financingImpact(s,a,o,r.spend).close,54)
 s.ar[0].due=2
 assert.equal(financing(s,a,{spend:50}).choices.best.face,46)
 s.lots=[{due:2,p:'R1',n:3,value:30}]
 const early=financing(s,a,{spend:50}).choices.best
 assert.equal(early.face,79);assert.equal(financingImpact(s,a,early,50).min,1)
 s.lots.push({due:3,p:'R1',n:3,value:30})
 assert.equal(financing(s,a,{spend:50}).choices.best,undefined)
})
test('有额度时择低费用方案，无额度时组合，窗口及最小借款额生效',()=>{
 const s=treasury(10);s.ar=[{value:60,due:5}];const a=plan(s)
 const raw=JSON.stringify(s)
 const r=financing(s,a,{spend:60})
 assert.equal(r.gap,51);assert.equal(r.choices['短贷'],undefined)
 assert.equal(r.choices.best.kind,'短贷');assert.equal(r.choices.best.cost,5)
 assert.equal(r.choices.least.principal,0)
 assert.equal(financingImpact(s,a,r.choices.best,r.spend).first,5)
 assert.equal(r.choices.safe.principal,0)
 assert.ok(financingImpact(s,a,r.choices.safe,r.spend).min>=1)
 assert.equal(JSON.stringify(s),raw)
 s.rule.minLoan=20
 const u=financing(s,a,{spend:12})
 assert.equal(u.choices['短贷'].principal,20)
 assert.equal(u.choices['长贷'].cost,2)
 s.t=2;assert.equal(financing(s,a,{spend:12}).choices['长贷'],undefined)
 s.done=['loanClosed'];assert.equal(financing(s,a,{spend:12}).choices['短贷'],undefined)
})
test('短期缺口已覆盖仍显示次年还款风险，跨终局合同不丢失',()=>{
 const s=treasury(100),a=plan(s)
 const r=financing(s,a,{spend:160}),o=r.choices['短贷']
 assert.equal(r.gap,61);assert.equal(financingImpact(s,a,o,r.spend).first,5)
 s.end=4
 const result=financingImpact(s,a,o,r.spend)
 assert.equal(result.post,64);assert.equal(result.inGame,0);assert.equal(result.first,undefined)
 s.loans=[o.loan];const row=debtCalendar(s).at(-1)
 assert.equal(row.t,5);assert.equal(row.principal+row.interest,64);assert.equal(row.after,null)
})
test('投资与满贷借款不增加权益，赛外生效无加分，无法还款的方案被排除',()=>{
 const s=treasury(100);s.end=4
 const v={spend:150,e:1000,pt:0,fine:0,loss:30,plus:12,ready:4,kind:'短贷'}
 let rows=leverage(s,plan(s),v)
 assert.equal(rows[1].reason,'Y1 Q1 跌破下限')
 assert.equal(rows[2].n,51);assert.equal(rows[3].idle,249)
 assert.equal(rows[2].score,rows[3].score);assert.equal(rows[2].equity,970)
 v.ready=9;s.end=8;rows=leverage(s,plan(s),v)
 assert.equal(rows[3].reason,'Y2 Q1 跌破下限')
 assert.equal(rows[3].points,0);assert.equal(rows[3].equity,955)
})
test('窗口开关、结转、应付年息处理与报表使用相同本金',()=>{
 const s=treasury(500);s.t=5;s.loans=[{kind:'长贷',due:9,value:100,interest:10}]
 s.equity=net(s);s.done=['admin']
 const db=new Map([['hengce_v1',JSON.stringify(s)]])
 const {run,view}=ui(db)
 run("confirmBox=(title,body,fn)=>fn();go('debt')")
 assert.match(view(),/支付年息/)
 assert.throws(()=>run('loan()'),/本季到期/)
 run('advance()');assert.equal(run('s.t'),5)
 run('repay(0)');assert.equal(run('s.cash'),490)
 assert.equal(run('report(s).finance'),10)
 assert.throws(()=>run('repay(0)'),/无待付/)
 run("setWindow('loanClosed')");assert.throws(()=>run('loan()'),/已关闭/)
 run("go('book','资产负债')");assert.match(view(),/资产负债平衡/);assert.match(view(),/长期贷款/)
 run('advance()');assert.equal(run('s.t'),6);assert.equal(run('credit(s).available'),1100)
})
test('期初贷款截图文本核对不重复入账，放款增加现金但不增加利润',()=>{
 const s=treasury(500),db=new Map([['hengce_v1',JSON.stringify(s)]])
 const {run,nodes}=ui(db)
 run("go('debt');importer();batch.text='短贷 100 5 5';addText();previewBatch(batch)")
 assert.match(nodes['dialog'].innerHTML,/确认导入 1 项/)
 run('act.at(-2)()')
 assert.equal(run('s.cash'),500);assert.equal(run('s.equity'),400)
 run("importer();batch.text='短贷 100 5 5';addText()")
 assert.match(nodes['#review'].innerHTML,/相同记录/)
 run("modal=(t,body,action,fn)=>fn({term:'长贷 · 3 年',v:100});confirmBox=(t,b,fn)=>fn();loan()")
 assert.equal(run('s.loans[1].due'),13);assert.equal(run('s.cash'),600);assert.equal(run('report(s).profit'),0)
 assert.equal(run('net(s)'),400)
})
test('债务全页可用，试算与预览不写入正式存档，旧版字段有兼容默认值',()=>{
 const s=treasury(100);s.ar=[{due:5,value:80}];delete s.rule.discountFar;delete s.rule.maxYears;delete s.rule.minLoan
 const saved=JSON.stringify(s),db=new Map([['hengce_v1',saved]]),{run,view}=ui(db)
 for(const tab of ['债务概览','还款日历','融资比较','满贷与得分']){
  run("go('debt','"+tab+"')")
  assert.doesNotMatch(view(),/NaN|undefined|Infinity/)
 }
 assert.match(run('fundingResult({spend:150})'),/净现金缺口 51/)
 assert.match(run("scoreResult({e:100,pt:0,fine:0,spend:0,loss:0,plus:0,ready:4,kind:'短贷'})"),/额度用满/)
 assert.equal(db.get('hengce_v1'),saved);assert.equal(db.size,1)
})

const {buildsDue,assets,settleBuilds}=require('./engine')
function constructionState(){
 const s=treasury(180)
 s.stock.R1=2
 s.lots=[{value:50,n:5,p:'R2',due:1}]
 s.lines=['L1','L2','L3'].map(id=>({...line(id,'P1'),built:1,value:20,nextBuild:1,installments:[20],score:4}))
 s.orders=[order('P1',2,2)]
 s.equity=net(s)
 return s
}
test('报告案例从 180 到 130、90、70，延期不扣款，资金与资产闭合',()=>{
 const s=constructionState(),db=new Map([['hengce_v1',JSON.stringify(s)]])
 const {run,view}=ui(db)
 run("confirmBox=(t,b,fn)=>fn();receive();go('factory','在建生产线')")
 assert.equal(run('s.cash'),130);assert.match(view(),/勾选本季续建/)
 assert.throws(()=>run('startJob(a.jobs[0])'),/未就绪/)
 run("commit('本季续建',x=>settleBuilds(x,['L1','L2']))")
 assert.equal(run('s.cash'),90);assert.equal(run('s.lines[2].ready'),2)
 assert.equal(run('assets(s).设备净值'),80);assert.equal(run('assets(s).在建工程'),20)
 assert.equal(run('flow[0].cash'),70);assert.equal(run('flow[1].steps[0].value'),-20)
 run("startJob(a.jobs[0]);startJob(a.jobs[0])")
 assert.equal(run('s.cash'),70);assert.equal(run('net(s)'),s.equity)
 assert.equal(run('report(s).profit'),0)
 run("fee('admin');advance()")
 assert.equal(run('s.t'),2);assert.equal(run('buildsDue(s).length'),1)
})
test('分期付款影响贷款需求，现金不足时整批不入账，暂停不提前确认产能',()=>{
 const s=constructionState();s.cash=90
 assert.equal(financing(s).gap,41)
 s.cash=40
 const raw=JSON.stringify(s)
 assert.throws(()=>settleBuilds(s,['L1','L2']),/现金低于/)
 assert.equal(JSON.stringify(s),raw)
 settleBuilds(s,[])
 assert.equal(s.cash,40);assert.equal(plan(s).miss[0].short,2)
 assert.equal(assets(s).在建工程,60);assert.equal(buildsDue(s).length,0)
 assert.throws(()=>settleBuilds(s,[]),/清单已变更/)
})
test('分期新建只扣首付，未确认续建不能结转，暂停后重排',()=>{
 const db=new Map([['hengce_v1',JSON.stringify(treasury(180))]])
 const {run}=ui(db)
 run("const buildInput={id:'L1',type:'自动线',p:'P1',cycle:1,change:0,turn:0,score:10,dep:10,residual:10,maint:10,value:60,install:3,schedule:'20，20，20'};const oldModal=modal;modal=(t,b,a,fn)=>fn({...buildInput});lineForm();modal=oldModal;confirmBox=(t,b,fn)=>fn()")
 assert.equal(run('s.cash'),160);assert.equal(run('s.lines[0].value'),20)
 assert.equal(run('flow[2].cash'),120);assert.equal(run('s.lines[0].ready'),4)
 run("fee('admin');advance();fee('admin');advance()")
 assert.equal(run('s.t'),2);assert.match(run('dlg.innerHTML'),/续建或顺延/)
 run("commit('暂停',x=>settleBuilds(x,[]));advance()")
 assert.equal(run('s.lines[0].built'),5);assert.equal(run('s.t'),3)
 assert.equal(run('s.cash'),160)
 assert.throws(()=>run("setInstallments({...buildInput,ready:5,schedule:'10,10'},false)"),/全额投资/)
})
test('转产中的已建设备仍计维护费与设备价值',()=>{
 const s=treasury();s.t=4
 s.lines=[{...line('A','P1'),built:1,ready:5,maint:5,value:70}]
 assert.equal(assets(s).设备净值,70);assert.equal(forecast(s)[0].cash,95)
})


// 1.3 regressions. Synthetic datasets keep the shareable package free of classroom records.
test('倒排缺料修复：先用本季 R1，下季用可及时订到的批次',()=>{
 const s=treasury();s.lines=[line('P','P1')];s.orders=[order('P1',2,3)]
 s.lots=[{p:'R1',n:1,value:10,due:1}]
 const source=JSON.stringify(s),a=plan(s)
 assert.equal(a.miss.length,0)
 assert.deepEqual(a.used.map(l=>[l.p,l.arrival,l.due]),[['R1',1,1]])
 assert.deepEqual(a.buy.map(l=>[l.p,l.buy,l.due]),[['R1',1,2]])
 assert.deepEqual(forecast(s,a,2).map(f=>f.cash),[80,60])
 assert.equal(JSON.stringify(s),source)
 s.lots.push({p:'R1',n:1,value:10,due:2})
 assert.equal(plan(s).buy.length,0)
})
test('提前两季的物料不挪用后到批次，确实缺料仍然报警',()=>{
 const s=treasury();s.lines=[line('A','P2')];s.orders=[order('P2',3,4)]
 s.stock.R2=1;s.stock.R3=1;s.lots=[{p:'R3',n:1,due:2,value:10}]
 const a=plan(s)
 assert.equal(a.jobs.length,3);assert.equal(a.miss.length,0)
 assert.deepEqual(a.used.filter(l=>l.p==='R3').map(l=>[l.arrival,l.due]).sort(),[[1,1],[2,2]])
 assert.deepEqual(a.buy.filter(l=>l.p==='R3').map(l=>[l.buy,l.due]),[[1,3]])
 s.stock.R3=0
 const b=plan(s)
 assert.equal(b.miss[0].short,1);assert.match(b.miss[0].reason,/R3/)
 assert.ok(b.used.every(u=>u.arrival<=u.due))
 assert.equal(b.used.length+b.buy.length,2*b.jobs.length)
})
test('新增订单、备料预测和现金预测对同一批库存只抵扣一次',()=>{
 const s=treasury(500);s.lines=[line('A','P1')];s.stock.R1=1;s.orders=[order('P1',1,3)]
 assert.equal(assess(s,{...order('P1',1,3),id:'B'}).why,'')
 s.orders.push({...order('P1',1,3),id:'B'})
 const a=plan(s)
 assert.equal(a.buy.length,1);assert.equal(a.used.length,1)
 assert.deepEqual(prepare(s,[{t:2,p:'P1',n:1}]).out,[])
 assert.equal(forecast(s,a,2)[1].cash,470)
})
function seasonOpening(){
 const s=treasury(52)
 s.t=5;s.end=8;s.equity=150;s.loans=[{kind:'短贷',due:5,value:100,interest:5}]
 s.ar=[{due:6,value:203}]
 return s
}
test('年初还贷前仅用长贷或贴现，测算采用净额，贴息向上取整',()=>{
 const s=seasonOpening(),a=plan(s),v=financing(s,a)
 assert.equal(v.blocked,false);assert.equal(v.opening.gap,54)
 assert.equal(v.opening.principal,54);assert.equal(v.opening.invoice.face,60)
 assert.equal(v.opening.invoice.net,54)
 assert.equal(v.choices['短贷'],undefined)
 assert.equal(v.choices['长贷'].principal,54)
 assert.equal(financingImpact(s,a,v.choices['长贷']).min,1)
 assert.equal(financingImpact(s,a,v.choices['贴现']).min,1)
 assert.equal(credit(s).available,350)
 s.t=6;s.loans[0].due=6;s.ar[0].due=7
 const b=financing(s)
 assert.ok(!b.choices['长贷']&&!b.choices['短贷']);assert.equal(b.choices.best.face,60)
 s.done=['earlyDiscountClosed']
 assert.equal(financing(s).blocked,true);assert.equal(financing(s).opening.remaining,54)
})
test('还款前混合补款，金额不足或过窗不可借未来额度',()=>{
 const s=seasonOpening()
 s.equity=40;s.ar[0].value=40
 const v=financing(s)
 assert.equal(v.opening.gap,54);assert.equal(v.opening.limit,20);assert.equal(v.opening.principal,0)
 assert.equal(v.opening.invoice,null);assert.equal(v.choices.best.kind,'长贷')
 assert.ok(v.choices.best.principal<=20&&v.choices.best.net>=54)
 s.done=['longClosed']
 const blocked=financing(s)
 assert.equal(blocked.blocked,true);assert.equal(blocked.opening.remaining,18)
 assert.equal(blocked.choices.best,undefined)
})
test('还款后才释放本金，自动关闭年初长贷，撤销恢复窗口',()=>{
 const s=seasonOpening(),db=new Map([['hengce_v1',JSON.stringify(s)]])
 const {run,view}=ui(db)
 run("go('debt','融资比较')")
 assert.match(view(),/预填贴现/);assert.match(view(),/预填长贷/)
 run('loan()');assert.doesNotMatch(run('dlg.innerHTML'),/短贷 · 1 年/)
 run("modal=(t,b,k,fn)=>fn({term:'长贷 · 1 年',v:54});loan()")
 assert.equal(run('s.cash'),106);assert.equal(run('credit(s).available'),296)
 assert.equal(run('report(s).finance'),0)
 run('repay(0)');assert.equal(run('s.cash'),1);assert.equal(run('credit(s).available'),396)
 assert.equal(run('credit(s).longOpen'),false);assert.equal(run('credit(s).shortOpen'),true)
 assert.throws(()=>run('loan()'),/不可办理/)
 run('undo()');assert.equal(run('credit(s).longOpen'),true)
 assert.equal(run('credit(s).shortOpen'),false)
})
test('贴现后再还贷，原到期日扣除贴现面额，财务费用只计一次',()=>{
 const {run}=ui(new Map([['hengce_v1',JSON.stringify(seasonOpening())]]))
 run("confirmBox=(t,b,fn)=>fn();setWindow('earlyDiscountClosed')")
 assert.throws(()=>run('discount(0)'),/窗口已关闭/)
 run("setWindow('earlyDiscountClosed');modal=(t,b,k,fn)=>fn({v:60,rate:10});discount(0);repay(0)")
 assert.equal(run('s.cash'),1);assert.equal(run('s.ar[0].value'),143)
 assert.equal(run('report(s).finance'),11);assert.equal(run('flow[1].cash'),144)
 assert.equal(run('credit(s).available'),450)
})
test('长贷和税款在短贷之前，禁止未完成年初扣款就放款',()=>{
 const s=seasonOpening();s.taxDue=1;s.loans.push({kind:'长贷',value:40,interest:4,due:9})
 assert.equal(dues(s)[0].kind,'长贷')
 const {run}=ui(new Map([['hengce_v1',JSON.stringify(s)]]))
 run("confirmBox=(t,b,fn)=>fn()")
 assert.throws(()=>run('loan()'),/到期税款/)
 assert.throws(()=>run('repay(0)'),/长贷/)
 run('payTax();repay(1)')
 assert.equal(run('credit(s).longOpen'),true);assert.equal(run('credit(s).earlyGap'),59)
 assert.equal(run('dues(s).length'),1)
})

// Import tests use synthetic rows only.
function intake(t=1){
 const x=initial();x.name='验收';x.t=t;x.cash=x.equity=500
 const h=ui(new Map([['hengce_v1',JSON.stringify(x)]]))
 return {...h,read:(text,mode='自动')=>{h.ctx.text=text;h.ctx.mode=mode;return h.run('assessImport(s,parseImport(text,mode))')}}
}
test('智能导入 · 混合批次先预览后入账，可跨操作恢复',()=>{
 const {run,read,db}=intake()
 const text='现金 350\nR1 8\n在途 R3 2 +2\n应收 A1 50 Y1Q3\n短贷 100 3 5\nS101_01 本地 P2 2 180 Q4 1 无'
 const r=read(text);assert.equal(r.issue,'');assert.equal(r.changes,6);assert.equal(run('s.cash'),500)
 run('importer();batch.text=text;addText();previewBatch(batch);act.at(-2)()')
 assert.equal(run('s.cash'),350);assert.equal(run('s.ar[0].due'),3);assert.equal(run('s.lots[0].value'),20)
 assert.equal(run('s.pool.length'),1);assert.equal(read(text).changes,0)
 run("commit('修改',x=>x.cash=320);confirmBox=(t,b,fn)=>fn();restoreBatch()")
 assert.equal(run('s.cash'),500);assert.equal(run('s.pool.length+s.ar.length+s.lots.length+s.loans.length'),0)
 assert.equal(db.has('hengce_v1_practice'),false)
})
test('智能导入 · 跨年日期、乱序列头、已接订单和历史单',()=>{
 const {read}=intake(4)
 const r=read('已接订单\n市场 订单号 产品 总价 数量 交期 账期 ISO 状态\n本地 S123_02 P1 88 1 第2年第1季度 0 无 已接\n本地 S123_03 P1 88 1 Y1Q1 0 无 已交货')
 assert.equal(r.blocked,false);assert.equal(r.next.orders.length,1);assert.equal(r.next.orders[0].due,5)
 assert.equal(read('S123_01 本地 P1 1 88 Q2 0 无').blocked,true)
 assert.equal(read('S123 01 本地 P1 1 88 进行中 2 1 0 无').next.pool[0].id,'S123_01')
})
test('智能导入 · 纠错、重复、金额冲突和财务平衡阻断',()=>{
 const {read}=intake()
 const r=read('Rl 3\nS101_02 本地 PZ 2 88 3 1 无')
 assert.equal(r.checks[0].suggest[0],'R1');assert.equal(r.checks[1].suggest[2],'P2');assert.ok(r.blocked)
 assert.equal(read('现金 60\n现金 60').changes,1)
 for(const t of ['现金 60\n现金 61','资产合计 80\n负债合计 10\n所有者权益 60','P2 P1\nP1 P2','短贷 0 2 1','现金 <img>','在途 R9 1 2','应收 A1 1 2\n应收 A1 2 2'])assert.ok(read(t).blocked,t)
})
test('智能导入 · 流水后余额与应收只比对，现金不重复入账',()=>{
 const {read,run}=intake()
 run("record(s,'管理费',-10)")
 const r=read('现金 80\nR1 6\n短贷 100 2 5\n应收 A1 100 4\n在途 R3 2 3\n广告 本地 P1 15')
 assert.equal(r.changes,0);assert.equal(r.next.cash,490);assert.match(r.checks[0].msg,/-410/);assert.equal(r.next.loans.length,0)
})
test('智能导入 · 先识别在制、后补产线和原料价格',()=>{
 const {read}=intake()
 const r=read('在制 L01 P2 2\nL01 自动线 P2 1 1 100 1 20 20 10 30 8\n原料规则 R2 12 1\n在途 R2 3 +1')
 assert.equal(r.issue,'');assert.equal(r.next.lines[0].job.value,32);assert.equal(r.next.lots[0].value,36)
})
test('智能导入 · 多窗口冲突、未完成识别必须阻止写入',()=>{
 const {run,db}=intake()
 run("importer();batch.text='现金 70';addText();batch.sources[0].status='识别中'")
 assert.throws(()=>run('previewBatch(batch)'),/等待/)
 db.set('hengce_v1','{}');assert.throws(()=>run('saveBatch(batch)'),/变化/)
})
test('智能导入 · 抢单池升级到正式订单不重复，已交货不回流',()=>{
 const {run,read}=intake()
 const t='S101_02 本地 P1 1 80 Y1Q2 1 无'
 read(t);run('s=assessImport(s,parseImport(text)).next')
 const r=read('已接订单 '+t);assert.equal(r.next.pool.length,0);assert.equal(r.next.orders.length,1)
 run("s.pool=[];record(s,'交货 S101_02',0)")
 assert.equal(read(t).changes,0)
})
function mockImageImport(ctx){
 ctx.location.protocol='http:'
 ctx.createImageBitmap=async()=>({height:30,width:100,close(){}})
 ctx.document.createElement=()=>({getContext:()=>({drawImage(){},fillRect(){}}),toDataURL:()=>'',toBlob:cb=>cb({size:100})})
}
test('智能导入 · 识别校对界面后跳过，不污染同批的原图',async()=>{
 const {run,ctx,nodes}=intake()
 mockImageImport(ctx)
 const sequence=['科目 金额\n当前现金 500\n首页财务 待核 点击建议修正 或手动修改 排除此行',
  '原文 科目 金额\n待分类 冲突 请选类型或排除 排除此行\n清空本批 重新核对 预览变化',
  '系统时间 第1年1季度\n财务信息\n当前现金:370W 应收账款:OW\n长贷总额:0W 短贷总额:0W']
 ctx.fetch=async()=>({ok:true,text:async()=>sequence.shift()})
 run("importer();const file={name:'测试.png',type:'image/png',size:100};queueImages([file,file])")
 await run('recognition')
 assert.match(nodes['#sources'].innerHTML,/已跳过 ERP 校对页/)
 assert.equal(run('allRows().length'),0)
 assert.throws(()=>run('previewBatch(batch)'),/沙盘原图/)
 run('queueImages([file])');await run('recognition')
 assert.equal(run('allRows().length'),4)
 assert.equal(run('s.cash'),500)
 run('previewBatch(batch);saveBatch(batch)')
 assert.equal(run('s.cash'),370)
})
test('智能导入 · 纯科目金额表和裁剪后的财务栏缺少季度时只核对',()=>{
 const {read}=intake()
 for(const text of ['科目 金额\n当前现金 370\n短贷总额 0','当前现金:370W 应收账款:OW\n长贷总额:0W']){
  const r=read(text)
  assert.equal(r.blocked,false);assert.equal(r.changes,0);assert.equal(r.next.cash,500)
  assert.equal(r.checks[0].row.cells[1],'370')
 }
 assert.equal(read('现金 100\n现金 200').blocked,true)
})
test('智能导入 · 图片队列串行，失败隔离、已移除项不回写',async()=>{
 const {run,ctx}=intake()
 let calls=0,max=0,n=0
 mockImageImport(ctx)
 ctx.fetch=async()=>{
  max=Math.max(max,++calls);await new Promise(ok=>setImmediate(ok));calls--;n++
  if(n===2)throw Error('OCR 测试失败')
  return {ok:true,text:async()=>n===1?'S321 01 本地 P2 2 180 4 0 无':'现金 100'}
 }
 run("importer();const image={name:'订单.png',type:'image/png',size:100};queueImages([image,image]);queueImages([image,image]);batch.sources.pop()")
 await run('recognition')
 assert.equal(max,1);assert.equal(n,3)
 assert.equal(run('allRows()[0].cells[0]'),'S321_01')
 assert.match(run('batch.sources[1].error'),/失败/)
 assert.throws(()=>run('previewBatch(batch)'),/移除/)
 run('batch.sources.splice(1,1);previewBatch(batch);saveBatch(batch)')
 assert.equal(run('s.pool.length'),1);assert.equal(run('s.cash'),100)
})
test('智能导入 · 多列财务快照和带年度的订单表',()=>{
 const {read}=intake(4)
 let r=read('资产总计 1,200 负债合计 700\n现金 500 所有者权益 500')
 assert.equal(r.blocked,false);assert.equal(r.checks.length,4)
 r=read('编号 市场 产品 数量 总价 年度 交期 账期 ISO\nABC 本地 P2 2 120 2 1 0 无')
 assert.equal(r.next.pool[0].due,5)
})
test('智能导入 · 纠正错字后方可保存，操作不改变原文',()=>{
 const {run}=intake()
 run("importer();batch.text='Rl 4';addText()")
 assert.throws(()=>run('previewBatch(batch)'),/异常/)
 run("$('#review').oninput({target:{dataset:{idx:'0',col:'0'},value:'R1'}});previewBatch(batch)")
 assert.equal(run('allRows()[0].raw'),'Rl 4')
 run('saveBatch(batch)');assert.equal(run('s.stock.R1'),4)
})
test('首页财务 · 两列金额、系统时间和独立零值自动纠正',()=>{
 const {read,run,nodes}=intake()
 const r=read('系统时间：第1年1季度\n空地 财务信息\n当前现金：720W 应收账款：OW\n长贷总额:100W 短贷总额:0W\n维护费℃W 广告费：12W\nR4 8\n操作区')
 assert.equal(r.checks.length,6);assert.equal(r.blocked,false)
 assert.equal(r.checks.map(x=>x.row.cells[1]).join(','),'720,0,100,0,0,12')
 run('importer();batch.text=text;addText()')
 assert.match(nodes['#review'].innerHTML,/自动纠正 2 个零值/)
 assert.doesNotMatch(nodes['#review'].innerHTML,/改为 0|value="O"/)
 run('previewBatch(batch);saveBatch(batch)')
 assert.equal(run('s.cash'),720)
 assert.equal(run('s.ar.length+s.loans.length+s.ledger.length+s.stock.R4'),0)
})
test('首页财务 · 仅纠正独立金额，不补缺失值、不改混合字符和 ISO 科目',()=>{
 const {read}=intake()
 const line='系统时间 第1年1季度\n财务信息\n当前现金:650W 长贷总额:０Ｗ\nISO认证:'
 for(const token of ['OW','oW','ＯＷ','O 万元','℃W','0W']){
  const r=read(line+token)
  assert.equal(r.blocked,false)
  assert.equal(r.checks.at(-1).row.cells.join('/'),'ISO认证/0')
  assert.equal(r.next.cash,650)
 }
 for(const token of ['1OW','O5W','O','W','OW9','OW?',''])assert.equal(read(line+token).blocked,true,token)
})
test('首页财务 · 不覆盖错季、无季度或已有流水的现金',()=>{
 const {read,run}=intake(2)
 const body='财务信息\n当前现金:1,230W 长贷总额:0W'
 assert.ok(read('系统时间 第1年1季度\n'+body).blocked)
 assert.equal(read(body).changes,0)
 const same='系统时间 第1年第2季度\n'+body
 assert.equal(read(same).next.cash,1230)
 run("record(s,'管理费',-20,{expense:20})")
 const r=read(same+'\n管理费:20W')
 assert.equal(r.next.cash,480);assert.match(r.checks[2].msg,/差额 0/)
 assert.ok(read(same.replace('1,230','1O')).blocked)
})
test('首页财务 · 残缺或不规范单位不写入，不遮盖其他订单表格',()=>{
 const {read}=intake()
 assert.ok(read('系统时间 第1年1季度\n财务信息\n当前现金:1.2W 长贷总额:10W').blocked)
 const r=read('财务信息\n当前现金:100W 短贷总额:0W\nS101_01 本地 P1 1 120 3 0 无')
 assert.equal(r.next.pool.length,1)
})

test('平台三表 · 十项费用顺序和亏损贯通两表',()=>{
 const {run,view}=intake(4)
 run("record(s,'管理费',-40,{expense:40});go('book')")
 assert.equal(run('feeFields.join()'),'管理费,广告费,维护费,损失,转产费,租金,市场开拓费,产品研发费,ISO认证费,信息费')
 assert.equal(run('profitFields.join()'),'销售收入,直接成本,毛利,综合费用,折旧前利润,折旧,支付利息前利润,财务费用,税前利润,所得税,年度净利润')
 const {v,diff}=run('calculateSheets(statementBase(s))')
 assert.equal(v.合计,40);assert.equal(v.综合费用,40);assert.equal(v.毛利,0)
 for(const k of ['折旧前利润','支付利息前利润','税前利润','年度净利润','年度净利'])assert.equal(v[k],-40)
 assert.equal(v.所得税,0);assert.equal(v.资产,460);assert.equal(diff,0)
 assert.match(view(),/综合费用表/);assert.match(view(),/打印三表/)
 assert.equal(run("sheetRows(calculateSheets(statementBase(s)).v,2).map(r=>r[0]+'|'+r[2]).join()"),'资产|负债和所有者权益,流动资产|负债,现金|长期贷款,应收款|短期贷款,在制品|特别贷款,产成品|所得税,原料|,流动资产合计|负债合计,固定资产|所有者权益,厂房|股东资本,机器设备|利润留存,在建工程|年度净利,固定资产合计|所有者权益合计,资产|负债和所有者权益')
})
test('平台三表 · 年度费用按真实扣款拆分并合并同义科目',()=>{
 const {run}=intake(8)
 run("s.rule.rent=8;s.lines=[{id:'L',value:70,p:'P1',cycle:1,ready:1,turn:0,change:0,dep:10,maint:15}];s.equity=net(s);confirmBox=(t,b,f)=>f();fee('year');s.rule.rent=9")
 run("for(const label of ['广告费','急采 R1','订单损失 A','认证费','ISO认证','研发费','产品研发','转产费','市场开拓','信息费','管理费'])record(s,label,-2,{expense:2})")
 const {v,diff}=run('calculateSheets(statementBase(s))')
 assert.equal(v.合计,45);assert.equal(v.维护费,15);assert.equal(v.租金,8);assert.equal(v.折旧,10)
 assert.equal(v.产品研发费,4);assert.equal(v.ISO认证费,4);assert.equal(v.损失,4)
 assert.equal(v.机器设备,60);assert.equal(diff,0)
})
test('平台三表 · 销售、利息、折旧、前期亏损抵税及应交税',()=>{
 const {run}=intake(4)
 run("s.retained=-10;s.equity=510;record(s,'交货 A',100,{rev:100});record(s,'短贷还本付息',-10,{finance:10})")
 const {v,issues}=run('calculateSheets(statementBase(s))')
 assert.equal(v.税前利润,90);assert.equal(v.所得税,20);assert.equal(v.应交所得税,20)
 assert.equal(v.年度净利,70);assert.equal(v.所有者权益合计,570);assert.equal(v.资产,590);assert.equal(issues.length,0)
})
test('平台三表 · 可暂存调整、刷新恢复，改动账本不会沿用旧金额',()=>{
 const {run,db}=intake(4)
 run("go('book');activeDraft().edit.广告费=40;storeSheets()")
 const h=ui(db)
 assert.equal(h.run("activeDraft().edit.广告费"),40)
 assert.equal(h.run("s.cash"),500);assert.equal(h.run("s.ledger.length"),0)
 h.run("s.done=['admin','year']")
 assert.throws(()=>h.run('storeSheets(true)'),/差额/)
 h.run("commit('调整',x=>record(x,'管理费',-2,{expense:2}))")
 assert.equal(h.run("activeDraft().stale"),true);assert.equal(h.run('activeDraft().edit.广告费'),undefined)
})
test('平台三表 · 年报核对后结转保留特别贷款重分类及当年净利',()=>{
 const {run,view}=intake(4)
 run("s.loans.push({kind:'短贷',value:100,interest:5,due:6});s.equity=400;s.done=['admin','year'];record(s,'管理费',-10,{expense:10});go('book','资产负债表');confirmBox=(t,b,f)=>f()")
 run('activeDraft().edit.特别贷款=20')
 assert.throws(()=>run('storeSheets(true)'),/贷款总额/)
 run("activeDraft().edit.短期贷款=80;storeSheets(true);advance();go('book','历年报表')")
 assert.equal(run('s.t'),5);assert.equal(run('s.retained'),-10);assert.equal(run('s.history[0].annual.特别贷款'),20)
 assert.equal(run('s.history[0].annual.年度净利'),-10);assert.equal(run('s.loans[0].value'),100)
 assert.match(view(),/年末快照/);assert.match(run('sheetCSV(s.history[0].annual)'),/资产,期末,负债和所有者权益,期末/)
})
test('平台三表 · 手填费用即时联动，不平衡不能作为完成凭据',()=>{
 const {run,ctx,view}=intake(4)
 ctx.document.querySelectorAll=()=>[]
 run("go('book');syncSheetInput({dataset:{book:'管理费'},value:'40',removeAttribute(){}});go('book','利润表')")
 assert.match(view(),/年度净利润 -40W/)
 assert.match(view(),/资产负债差额 40W/)
 assert.throws(()=>run("calculateSheets(statementBase(s),{维护费:-1})"),/金额无效/)
})
