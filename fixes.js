// Покупки: оплаченные, но ещё не внесённые продукты учитываются отдельно от запасов.
const roundQty=n=>Math.max(0,Math.round((Number(n)||0)*100)/100);
function upgradedShopItems(){return demandItems().map(i=>{
 const v=s.shopping[i.key]||{},required=roundQty(v.override??i.q),stock=stockFor(i.key),boughtQty=roundQty(v.boughtQty??(v.done?required-stock:0)),receivedQty=Math.min(boughtQty,roundQty(v.receivedQty)),pendingQty=roundQty(boughtQty-receivedQty),outstanding=roundQty(required-stock-pendingQty);
 return {...i,...v,required,autoRequired:i.q,stock,boughtQty,receivedQty,pendingQty,outstanding,q:boughtQty+outstanding,home:stock>=required&&boughtQty===0,done:outstanding===0,actual:v.actual===''||v.actual===undefined||v.actual===null?null:Number(v.actual)};
}).filter(i=>!i.deleted)}
function markPurchased(k,yes){const i=shopItems().find(x=>x.key===k);if(!i)return;const v=s.shopping[k]||{};s.shopping[k]={...v,home:false,done:yes,receivedQty:i.receivedQty,boughtQty:yes?i.boughtQty+i.outstanding:i.receivedQty};if(!yes&&i.receivedQty)toast('Внесённый в холодильник остаток не изменён.')}
function stockReceive(k,reconcile=false){
 const i=shopItems().find(x=>x.key===k);if(!i||!i.pendingQty)return;
 const old=s.pantry[k];if(reconcile&&!old){toast('Сначала укажите остаток дома');return}
 if(!reconcile&&old?.expiry&&stockFor(k)===0&&old.q>0){toast('Сначала обновите просроченный остаток');fridgeEdit(k);return}
 const q=reconcile?Math.min(i.pendingQty,stockFor(k)):i.pendingQty;
 if(!q)return;
 if(!reconcile)s.pantry[k]={name:i.name,u:i.u,cat:i.cat,q:roundQty(stockFor(k)+q),expiry:'',note:old?.note||''};
 s.shopping[k]={...s.shopping[k],receivedQty:roundQty(i.receivedQty+q)};
 persist();render();toast(reconcile?'Покупка сверена с остатком':'Покупка внесена в холодильник');
}
function forecast(i){return (i.actual===null?i.boughtQty*(Number(i.price)||0):i.actual)+i.outstanding*(Number(i.price)||0)}
function currentPeriod(date=new Date()){if(date.getMonth()===11&&date.getDate()===30)return '30';if(date.getMonth()===11&&date.getDate()===31)return '31';if(date.getFullYear()>=2027)return 'all';return 'prep'}
todayFilter=currentPeriod();
function todayTasks(){return s.tasks.filter(t=>(!t.dish||find(t.dish)?.enabled)&&(todayFilter==='all'||todayFilter==='prep'&&t.period===0||todayFilter==='30'&&t.period===1||todayFilter==='31'&&t.period>=2)).sort((a,b)=>absolute(a)-absolute(b))}
const TASK_STEPS={t2:[0,1],t3:[0,2],t4:[2,3],t5:[0,2],t7:[0,2],t8:[3,4],t9:[3,3],t10:[0,3]};
let kitchenScope=null;
function taskCook(id){const t=s.tasks.find(t=>t.id===id),d=t&&find(t.dish);if(!d||!d.steps.length)return;const original=baseDishes.find(x=>x.id===d.id);const r=TASK_STEPS[id]&&original?.steps.length===d.steps.length?TASK_STEPS[id]:[0,d.steps.length-1];kitchenScope={id,start:r[0],end:Math.min(r[1],d.steps.length-1)};const next=d.steps.findIndex((_,j)=>j>=kitchenScope.start&&j<=kitchenScope.end&&!d.stepChecks[j]);kitchen(d,next<0?kitchenScope.start:next,true)}
function activeTimer(name){return s.timers.find(t=>String(t.name).trim().toLowerCase()===String(name).trim().toLowerCase()&&remaining(t)>0)}
function startUniqueTimer(name,duration){const old=activeTimer(name);if(old){if(!old.end)old.end=Date.now()+remaining(old)*1000;persist();toast('Этот таймер уже запущен: '+name);return old}const t={id:uid(),name,duration,left:duration,end:Date.now()+duration*1000};s.timers.push(t);persist();toast('Таймер запущен: '+name);return t}
function servingFor(id){const d=find(id),offset=d?.cat==='Горячее'?30:d?.cat==='Десерт'?90:0;return s.servingTimes?.[id]||clock(Math.min(1439,minute(s.serving)+offset))}
function servingSettings(){show('Время подачи блюд','<div class="fields">'+field('time','Начало застолья',s.serving,'time','required')+planned().map(d=>field('serve_'+d.id,d.name,servingFor(d.id),'time','required')).join('')+'</div><p class="muted">Укажите время 31 декабря. После сохранения пересчитайте умный план; закреплённые задачи останутся на месте.</p>',f=>{s.serving=f.get('time');s.servingTimes={...s.servingTimes};for(const d of planned())s.servingTimes[d.id]=f.get('serve_'+d.id);return true})}
// Интервалы активной работы, а не блокировка повара на всё время ожидания.
const PHASES={t2:{cook:[[0,15],[40,45]]},t3:{cook:[[0,45]],hob:[[0,16],[18,45]]},t4:{cook:[[0,25]],mixer:[[5,15]]},t5:{cook:[[0,30]],hob:[[5,25]]},t8:{cook:[[0,3],[8,15]],oven:[[0,8]]},t9:{cook:[[0,3],[27,30]],oven:[[0,30]]},t10:{cook:[[0,20]],hob:[[0,8]]}};
const BASE_DURATION={t2:45,t3:45,t4:25,t5:30,t6:30,t7:15,t8:15,t9:30,t10:20};
function taskWindows(t){const base=BASE_DURATION[t.id],duration=Number(t.duration)||1,start=absolute(t);return (t.resources||[]).flatMap(r=>{const spans=!t.manual&&PHASES[t.id]?.[r]||[[0,base||duration]];return spans.map(([a,b])=>({r,start:start+Math.floor(a*duration/(base||duration)),end:start+Math.ceil(b*duration/(base||duration)),title:t.title,id:t.id,period:t.period}))})}
function windowConflicts(windows){let issues=[];for(const [r,cap] of Object.entries(s.tech)){const list=windows.filter(w=>w.r===r),points=[...new Set(list.flatMap(w=>[w.start,w.end]))].sort((a,b)=>a-b);for(const p of points){const overlap=list.filter(w=>w.start<=p&&w.end>p);if(overlap.length>cap){issues.push(RES[r]+' · '+taskDate(overlap[0].period)+' '+clock(p)+' — '+overlap.map(w=>w.title).join(', '));break}}}return issues}
function conflicts(tasks){const active=tasks.filter(t=>t.period>=1&&!t.done&&(!t.dish||find(t.dish)?.enabled));let issues=windowConflicts(active.flatMap(taskWindows));for(const [before,after,gap] of [['t5','t9',0],['t3','t8',0],['t2','t4',0]]){const a=active.find(t=>t.id===before),b=active.find(t=>t.id===after);if(a&&b&&absolute(a)+Number(a.duration)+gap>absolute(b))issues.push(a.title+' должен завершиться до задачи «'+b.title+'».')}for(const t of active){if(['t7','t8','t9','t10','t4'].includes(t.id)){let limit=1440+minute(servingFor(t.dish))-(t.id==='t4'?120:0);if(absolute(t)+Number(t.duration)>limit)issues.push(t.title+' — не успевает к подаче'+(t.id==='t4'?' с охлаждением':'')+'.')}}return issues}
function smartSchedule(){const keep=s.tasks.filter(t=>!/^t[2-9]$|^t10$/.test(t.id)||t.done||t.manual),bookings=keep.filter(t=>t.period>=1&&!t.done&&(!t.dish||find(t.dish)?.enabled)).flatMap(taskWindows),result=[],issues=[];
 const serve=id=>1440+minute(servingFor(id)),startParty=1440+minute(s.serving);
 const templates=[
 ['t8','roast','Поджарить багет и собрать брускетты',15,serve('roast'),serve('roast')-45],
 ['t10','salad','Приготовить салат',20,serve('salad'),serve('salad')-60],
 ['t9','julienne','Запечь жульен в большой форме',30,serve('julienne'),serve('julienne')-45],
 ['t7','caprese','Собрать мини-капрезе',15,serve('caprese')-15,serve('caprese')-120],
 ['t6','','Сервировать стол',30,startParty-30,1440],
 ['t5','julienne','Подготовить начинку для жульена',30,serve('julienne')-45,1440],
 ['t4','banoffee','Собрать десерт и убрать в холодильник',25,serve('banoffee')-120,1440],
 ['t3','roast','Обжарить говядину и приготовить лук',45,serve('roast')-30,1440],
 ['t2','banoffee','Приготовить основу и нанести варёную сгущёнку',45,1260,600]];
 for(let [id,dish,title,base,limit,min] of templates){if((dish&&!find(dish)?.enabled)||keep.some(t=>t.id===id))continue;if(id==='t3'){const assembly=[...keep,...result].find(t=>t.id==='t8'&&!t.done);if(assembly)limit=Math.min(limit,absolute(assembly)-15)}if(id==='t5'){const bake=[...keep,...result].find(t=>t.id==='t9'&&!t.done);if(bake)limit=Math.min(limit,absolute(bake))}let duration=id==='t9'?Math.ceil((25+Math.max(0,portions(find(dish))-4)*1.25)/5)*5:Math.ceil(base*(1+(dish?Math.max(0,portions(find(dish))/4-1):0)*.45)/5)*5;let task=null;for(let start=Math.floor((limit-duration)/5)*5;start>=Math.max(id==='t2'||id==='t3'?0:1440,min);start-=5){const period=start<1440?1:start<2160?2:start>=startParty-60?5:start>=startParty-180?4:3;const candidate={id,dish,title,duration,time:clock(start),period,priority:['t8','t9','t10'].includes(id)?'Высокий':'Средний',note:baseTasks.find(t=>t.id===id)?.note||'',done:false,resources:resourceDefaults(id),generated:true};const windows=taskWindows(candidate);if(!windowConflicts([...bookings.filter(b=>windows.some(w=>w.r===b.r&&w.start<b.end&&w.end>b.start)),...windows]).length){task=candidate;bookings.push(...windows);break}}if(task)result.push(task);else issues.push(title+' — не помещается в доступное время или техника занята.')}
 return {keep,result,issues:[...new Set([...issues,...conflicts([...keep,...result])])]}
}
function kitchenTimeline(){const tasks=s.tasks.filter(t=>t.period>=2&&!t.done&&(!t.dish||find(t.dish)?.enabled)),windows=tasks.flatMap(taskWindows);if(!windows.length)return '';const start=Math.floor(Math.min(...windows.map(w=>w.start))/60)*60,end=Math.ceil(Math.max(...windows.map(w=>w.end))/60)*60,span=Math.max(60,end-start);
 return '<section class="panel kitchen-timeline"><h2>Загрузка кухни · 31 декабря</h2><p class="muted">Полосы показывают занятость конкретного ресурса, а не полную длительность задачи.</p><div class="timeline-scroll"><div class="timeline-grid"><div></div><div class="timeline-axis">'+Array.from({length:Math.floor(span/60)+1},(_,i)=>'<span style="left:'+(i*60/span*100)+'%">'+clock(start+i*60)+'</span>').join('')+'</div>'+Object.entries(RES).map(([r,n])=>'<strong>'+esc(n)+' · '+s.tech[r]+'</strong><div class="timeline-track">'+windows.filter(w=>w.r===r).map((w,j)=>'<button type="button" class="timeline-bar" style="left:'+((w.start-start)/span*100)+'%;width:'+((w.end-w.start)/span*100)+'%;top:'+((j%3)*15+3)+'px" data-act="editTask:'+esc(w.id)+'" title="'+esc(w.title+' · '+clock(w.start)+'–'+clock(w.end))+'" aria-label="'+esc(w.title+' '+clock(w.start))+'"></button>').join('')+'</div>').join('')+'</div></div></section>'
}

function initializePlan(){if(s.planV4)return;s.planV4=true;if(s.tasks.length===baseTasks.length&&s.tasks.every(t=>!t.done&&!t.manual&&!t.generated&&baseTasks.some(b=>b.id===t.id&&b.time===t.time&&b.duration===t.duration))){const p=smartSchedule();if(!p.issues.length)s.tasks=[...p.keep,...p.result]}persist()}
function kitchenTimer(d,j){const name=d.name+' · шаг '+(j+1),t=activeTimer(name);return t?'<div class="panel kitchen-running"><strong>'+esc(t.name)+'</strong><span class="gold" data-timer="'+esc(t.id)+'">'+formatTimer(remaining(t))+'</span>'+btn(t.end?'Пауза':'Продолжить','kitTimerToggle:'+t.id,'ghost',t.end?'pause':'play')+'</div>':btn('Таймер '+d.steps[j][1]+' мин','stepTimer:'+d.id+':'+j,'ghost','timer')}

// Обновляем только прежние стандартные формулировки; пользовательские правки сохраняются.
function migrateBanoffee(){const d=find("banoffee");let changed=false;const updates={"Хрустящая основа из печенья, карамель, бананы, взбитые сливки и шоколад.": "Хрустящая основа из печенья, готовая варёная сгущёнка, бананы, взбитые сливки и шоколад.", "Охладите основу в холодильнике 30 минут. Распределите варёную сгущёнку ровным слоем.": "Охладите основу в холодильнике 30 минут. Откройте банку готовой варёной сгущёнки и распределите её ровным слоем. Варить сгущёнку не нужно.", "Нарежьте бананы кружочками и уложите на карамель.": "Нарежьте бананы кружочками и уложите на слой варёной сгущёнки.", "Основу с карамелью можно подготовить 30 декабря.": "Основу с готовой варёной сгущёнкой можно подготовить 30 декабря.", "Приготовить основу и карамель": "Приготовить основу и нанести варёную сгущёнку"};const replace=value=>{if(typeof value!=="string")return value;for(const [old,next] of Object.entries(updates)){if(value.includes(old)){value=value.replace(old,next);changed=true}}return value};if(d){d.desc=replace(d.desc);d.ahead=replace(d.ahead);for(const step of d.steps||[])step[0]=replace(step[0]);}for(const t of s.tasks)if(t.id==="t2"&&t.dish==="banoffee")t.title=replace(t.title);if(changed)persist()}

// Новая базовая партия десерта: не менее восьми порций, без повторного удвоения.
function migrateBanoffeeBatch(){const d=find('banoffee');if(!d||d.batchV2)return;const previous=portions(d);if(d.base===4){d.ingredients=d.ingredients.map(i=>({...i,q:i.q*2}));d.base=8;}d.servings=Math.min(100,Math.max(8,previous*2));if(d.steps?.[0]?.[0]?.includes('диаметром около 18 см')){d.steps=d.steps.map(st=>[...st]);d.steps[0][0]=d.steps[0][0].replace('диаметром около 18 см','диаметром 25–26 см');if(d.steps[0][1]===10)d.steps[0][1]=15;}if(d.steps?.[1]?.[0])d.steps[1][0]=d.steps[1][0].replace('Откройте банку готовой варёной сгущёнки','Возьмите готовую варёную сгущёнку');if(d.steps?.[2]?.[0]?.includes('до мягких пиков.')&&d.steps[2][1]===10)d.steps[2][1]=15;if(d.active===25)d.active=30;d.batchV2=true;persist()}


// Миграция старых рецептов и стандартного плана: общая форма вместо кокотниц.
function migrateJulienneForm(){
 const d=find('julienne');if(!d||d.largeFormV1)return;
 const standard=baseDishes.find(x=>x.id==='julienne');
 if(d.desc==='Нежное куриное филе и шампиньоны в сливочном соусе под золотистой сырной корочкой.')d.desc=standard.desc;
 if(d.total===45)d.total=70;
 if(d.steps?.[3]?.[0]?.includes('Распределите по кокотницам')){d.steps=d.steps.map(st=>[...st]);d.steps[3]=[...standard.steps[3]];}
 if(d.equipment?.includes('кокотниц'))d.equipment=standard.equipment;
 if(d.serve?.includes('порционных жаропрочных формочках'))d.serve=standard.serve;
 d.largeFormV1=true;
 const task=s.tasks.find(t=>t.id==='t9'&&t.dish==='julienne');
 if(task&&!task.done&&!task.manual&&task.title==='Запечь жульен'){
   const proposal=smartSchedule();
   if(!proposal.issues.length)s.tasks=[...proposal.keep,...proposal.result];
   else {task.title='Запечь жульен в большой форме';task.duration=Math.max(30,Number(task.duration)||0);task.note=baseTasks.find(t=>t.id==='t9').note;}
 }
 persist();
}

// Двойная партия жульена, без повторного удвоения пользовательских данных.
function migrateJulienneBatch(){
 const d=find('julienne');if(!d||d.julienneBatchV2)return;
 const standard=baseDishes.find(x=>x.id==='julienne');
 if(d.base===4){d.ingredients=d.ingredients.map(i=>({...i,q:i.q*2}));d.base=8;}
 d.servings=8;
 if(d.active===25)d.active=40;
 if(d.total===45||d.total===55)d.total=70;
 if(d.equipment?.includes('кокотниц')||d.equipment?.includes('20 × 25 см на 4 порции'))d.equipment=standard.equipment;
 if(d.steps?.length===4){
  const legacy=['Нарежьте курицу, грибы и лук небольшими кусочками. Разогрейте духовку до 190 °C.','На половине масла обжарьте лук и шампиньоны до испарения жидкости, переложите в миску.','На оставшемся масле обжарьте курицу до готовности (74 °C внутри). Верните грибы, вмешайте муку, влейте сливки и варите до загустения. Посолите и поперчите.'];
  d.steps=d.steps.map((st,j)=>j<3&&st[0]===legacy[j]?[...standard.steps[j]]:j===3&&(st[0].includes('Распределите по кокотницам')||st[0].includes('20–25 минут'))?[...standard.steps[j]]:st);
 }
 d.julienneBatchV2=true;
 const plan=smartSchedule();
 if(!plan.issues.length)s.tasks=[...plan.keep,...plan.result];
 else for(const task of s.tasks)if(task.dish==='julienne'&&!task.done&&!task.manual){if(task.id==='t5')task.duration=Math.max(45,Number(task.duration)||0);if(task.id==='t9'){task.duration=Math.max(30,Number(task.duration)||0);task.note=baseTasks.find(t=>t.id==='t9').note;}}
 persist();
}


// Обновление стандартного ростбифа: 500 г мяса, остальные продукты прежние.
function migrateRoastMeat(){
 const d=find('roast');if(!d||d.roastMeatV2)return;
 const standard=baseDishes.find(x=>x.id==='roast'),oldName='Говядина (цельный кусок)',newName='Говядина (2 куска)',oldKey=keyFor(oldName,'г'),newKey=keyFor(newName,'г');
 const idx=d.ingredients.findIndex(i=>i.name===oldName);
 if(idx>=0){
  const old=d.ingredients[idx];d.ingredients=d.ingredients.map((i,j)=>j===idx?{...i,name:newName,q:500*d.base/4}:i);
  if(d.replacements?.[idx]?.original===oldName)d.replacements[idx].original=newName;
  if(s.shopping[oldKey]&&!s.shopping[newKey]){const v={...s.shopping[oldKey]};if(v.override===old.q*portions(d)/d.base)delete v.override;s.shopping[newKey]=v;delete s.shopping[oldKey];}
  if(s.pantry[oldKey]&&!s.pantry[newKey]){s.pantry[newKey]={...s.pantry[oldKey],name:newName};delete s.pantry[oldKey];}
 }
 if(d.steps?.[0]?.[0]?.includes('Промокните мясо, посолите'))d.steps=d.steps.map((st,j)=>j===0?[...standard.steps[0]]:st);
 if(d.steps?.[1]?.[0]?.includes('Переложите мясо в духовку и доведите до 63 °C'))d.steps=d.steps.map((st,j)=>j===1?[...standard.steps[1]]:st);
 if(d.serve==='Разложите по два ломтика на человека. Добавьте свежемолотый перец.')d.serve=standard.serve;
 const t=s.tasks.find(t=>t.id==='t3'&&t.dish==='roast');if(t&&t.note==='Охладить мясо и хранить в холодильнике.')t.note=baseTasks.find(x=>x.id==='t3').note;
 d.roastMeatV2=true;persist();
}


// Адаптация под реальные два плоских куска; уже пройденные этапы сохраняются.
function migrateRoastPan(){
 const d=find('roast');if(!d||d.roastPanV3)return;
 const standard=baseDishes.find(x=>x.id==='roast');
 if(d.steps?.[0]?.[0]?.includes('Разогрейте духовку до 180 °C'))d.steps=d.steps.map((st,j)=>j===0?[...standard.steps[0]]:st);
 if(d.steps?.[1]?.[0]?.includes('Переложите оба куска в духовку')||d.steps?.[1]?.[0]?.includes('Переложите мясо в духовку'))d.steps=d.steps.map((st,j)=>j===1?[...standard.steps[1]]:st);
 if(d.active===30)d.active=35;if(d.total===65)d.total=50;
 if(d.equipment==='Термометр, сковорода, духовка, нож, противень')d.equipment=standard.equipment;
 if(d.ahead==='Ростбиф и лук можно приготовить заранее и охладить; хлеб поджарить перед подачей.')d.ahead=standard.ahead;
 const t=s.tasks.find(t=>t.id==='t3'&&t.dish==='roast');
 if(t&&!t.done){
   t.title='Обжарить говядину и приготовить лук';t.resources=resourceDefaults('t3');t.note=baseTasks.find(x=>x.id==='t3').note;
   if(!t.manual){
     t.duration=45;t.period=3;
     const assembly=s.tasks.find(x=>x.id==='t8'&&!x.done),limit=Math.min(1440+minute(servingFor('roast'))-30,assembly?absolute(assembly)-15:Infinity);
     const booked=s.tasks.filter(x=>x.id!=='t3'&&!x.done&&x.period>=1&&(!x.dish||find(x.dish)?.enabled)).flatMap(taskWindows);
     let selected=null;
     for(let start=Math.floor((limit-45)/5)*5;start>=1440;start-=5){const v={...t,time:clock(start),period:start<2160?2:3};const windows=taskWindows(v);if(!windowConflicts([...booked.filter(b=>windows.some(w=>w.r===b.r&&w.start<b.end&&w.end>b.start)),...windows]).length){selected=v;break}}
     if(selected)Object.assign(t,selected);else t.time=clock(Math.max(1440,limit-45));
   }
 }
 d.roastPanV3=true;persist();
}
