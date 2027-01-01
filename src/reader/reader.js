'use strict';
const byId=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const from=params.get('from');
const origin=/^(copy|app)\/([a-z0-9-]+)$/.exec(from);
const course=origin && LeporoCourses.slug(origin[2])?origin[2]:null;
const copy=origin?.[1]==='copy'?course:null;
let lessons=byId('content')?JSON.parse(byId('content').textContent):LEPORO_LIBRARY.lessons;
if(from?.startsWith('copy/')){
 try{lessons=LeporoCourses.readCopy(copy).lessons}catch{lessons={}}
}
const selected=params.get('lesson');
const slug=selected??(lessons.fractions?'fractions':Object.keys(lessons)[0]);
const available=LeporoCourses.slug(slug)&&Object.hasOwn(lessons,slug);
const {steps,held,title}=available?lessons[slug]:{steps:[],title:'Lesson unavailable'};
document.title=title+' · Leporo';
byId('paused-title').textContent=title;
if(selected!==null){
 const link=document.querySelector('#pause a'),back=params.get('return');
 if(course&&!copy&&available&&back==='graph'){
  link.href='app.html?graph&concept='+slug;
  link.lastChild.textContent=' Back to graph';
 }else if(course&&(back==='today'||back==='reviews')){
  link.href=back==='today'?'app.html':'app.html?reviews';
  link.lastChild.textContent=back==='today'?' Back to Today':' Back to reviews';
 }else if(course){
  link.href='app.html?'+(copy?'copy':'course')+'='+course;
  link.lastChild.textContent=' Back to course';
 }else if(available && ['home','focus','reuse'].includes(from)){
  link.href=from==='home'?'index.html':'index.html#'+from;
 }else{
  const place=/^(courses|units)\/[a-z0-9-]+$/.test(from)?from:'lessons';
  link.href='community.html#'+place+(available && !place.startsWith('units')?'/'+slug:'');
  link.lastChild.textContent=' Back to Community';
 }
}
const page=byId('steps'),bar=byId('track');
const sessionKey=available?LeporoCourses.progressKey(slug,copy):null;
const make=(tag,cls='',content='')=>{
 const el=document.createElement(tag);el.className=cls;el.textContent=content;return el;
};
const fresh=()=>({at:0,answers:{},open:false,choice:null,check:false});
const list=()=>state.check?[held]:steps;
let state=fresh(),canSave=available;
if(available){
 try{state=LeporoCourses.progress(lessons[slug],slug,copy)??state}catch(e){canSave=e instanceof SyntaxError}
 const due=state.check && state.at===1 && (!state.reviewAt || state.reviewAt<=Date.now());
 const ready=!state.check && state.at===steps.length;
 if(course && ((params.has('review')&&due)||(params.has('check')&&ready))){
  state={...fresh(),check:true,intervalDays:state.intervalDays};
  save();
 }
}
function save(){
 if(!canSave)return;
 state.updatedAt=Date.now();
 try{localStorage.setItem(sessionKey,JSON.stringify(state))}catch{canSave=false}
}
function rich(el,text){
 for(const bit of text.split(/(\*\*[^*]+\*\*|\b\d+\/\d+\b)/)){
  if(bit.startsWith('**'))el.append(make('strong','',bit.slice(2,-2)));
  else if(/^\d+\/\d+$/.test(bit)){
   const f=make('span','frac');f.setAttribute('role','math');f.setAttribute('aria-label',bit.replace('/',' over '));
   const [n,d]=bit.split('/');f.append(make('span','',n),make('span','slash','/'),make('span','',d));el.append(f);
  }else el.append(bit);
 }
 return el;
}
function paragraphs(parent,lines){
 for(const line of lines){
  if(line==='@stamps'||line==='@projection')parent.append(byId(line.slice(1)).content.cloneNode(true));
  else parent.append(rich(make('p'),line));
 }
}
function progress(){
 const seq=list(),n=seq.length;
 bar.setAttribute('aria-valuemax',n);
 bar.setAttribute('aria-valuenow',Math.min(n,state.at+1));
 bar.setAttribute('aria-valuetext',state.at===n?'Complete':('Step '+(state.at+1)+' of '+n));
 bar.replaceChildren(...seq.map((s,k)=>make('i',k<state.at?(s.type==='question'&&s.answer!==state.answers[k]?'miss':'done'):k===state.at?'now':'')));
}
function command(card,label,hint,fn){
 const row=make('div','actions'),b=make('button','action',label);row.append(b,make('span','guide',hint));card.append(row);
 b.onclick=fn;return b;
}
function showReasoning(text,button){
 text.scrollIntoView({block:'nearest'});
 if(button.getBoundingClientRect().bottom<=innerHeight)button.focus({preventScroll:true});
 else{text.tabIndex=-1;text.focus({preventScroll:true})}
}
function reveal(el,where='start'){
 el.focus({preventScroll:true});
 el.scrollIntoView({block:where,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
function recordStep(){
 const key='leporo.activity.v1',now=new Date();
 const day=[now.getFullYear(),now.getMonth()+1,now.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
 let days;
 try{days=JSON.parse(localStorage.getItem(key))}catch(e){if(!(e instanceof SyntaxError))return}
 if(!days||typeof days!=='object'||Array.isArray(days))days={};
 for(const [date,count] of Object.entries(days)){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isSafeInteger(count)||count<0)delete days[date];
 }
 days[day]=(days[day]||0)+1;
 try{localStorage.setItem(key,JSON.stringify(days))}catch{ /* Lesson progress has priority. */ }
}
function advance(event){
 if(byId('reader').hidden||!page.lastElementChild.contains(event.currentTarget))return;
 page.lastElementChild.querySelector('.actions')?.remove();
 if(state.check){
  const recalled=state.answers[0]===held.answer;
  state.intervalDays=recalled?Math.min(30,(state.intervalDays||1)*2):1;
  state.reviewAt=Date.now()+state.intervalDays*86400000;
 }
 state.at++;state.open=false;state.choice=null;save();
 if(canSave)recordStep();
 progress();add(state.at);
 reveal(page.lastElementChild);
}
function feedback(card,s,chosen){
 const correct=chosen===s.answer;
 card.querySelectorAll('.option').forEach((b,k)=>{
  b.disabled=true;b.setAttribute('aria-pressed',String(k===chosen));
  if(k===s.answer||k===chosen){
   b.classList.add(k===s.answer?'right':'wrong');
   b.append(make('b','',k===s.answer?'✓':'×'));
  }
 });
 const fb=card.querySelector('.feedback');
 fb.append(make('div','verdict '+(correct?'right':'wrong'),correct?'Correct':'Not quite. The answer is '+s.options[s.answer]+'.'));
 paragraphs(fb,s.solution);
}
function ask(card,s,i,active){
 const choices=make('div','answers'),fb=make('div','feedback prose');
 choices.setAttribute('role','group');choices.setAttribute('aria-label','Answer choices');fb.setAttribute('aria-live','polite');
 card.append(choices,fb);
 let go;
 s.options.forEach((value,k)=>{
  const b=make('button','option');b.append(make('span','number',String(k+1)),rich(make('span'),value));
  b.setAttribute('aria-pressed',String(active&&state.choice===k));
  b.onclick=()=>{
   if(!active||state.open||state.at!==i)return;
   state.choice=k;save();go.disabled=false;
   [...choices.children].forEach((o,j)=>o.setAttribute('aria-pressed',String(j===k)));
  };
  choices.append(b);
 });
 if(!active||state.open){feedback(card,s,state.answers[i]);if(active)command(card,'Continue','Enter',advance);return}
 go=command(card,'Check answer','1–4 to select, Enter to check',()=>{
   if(state.open||state.choice===null)return;
   state.answers[i]=state.choice;state.open=true;save();feedback(card,s,state.choice);
   go.textContent='Continue';go.nextElementSibling.textContent='Enter';go.onclick=advance;
   showReasoning(fb,go);
 });
 go.disabled=state.choice===null;
}
const digits=n=>make('span','digits',String(n));
function finish(card){
 const count=list().filter(s=>s.type==='question').length;
 const correct=list().filter((s,i)=>s.type==='question'&&state.answers[i]===s.answer).length;
 const score=make('p','prose');score.append(digits(correct),' of ',digits(count),' correct.');
 card.append(make('h2','',state.check?'Independent check complete':'Lesson complete'),score);
 if(!state.check)card.append(make('p','note','A separate question is ready when you want to test yourself with a new example.'));
 if(state.check && state.reviewAt && canSave){
  const date=new Date(state.reviewAt).toLocaleDateString('en',{weekday:'long',month:'short',day:'numeric'});
  card.append(make('p','note','Next review on '+date+'.'));
 }
 if(!canSave)card.append(make('p','note','Progress is only available in this tab.'));
 command(card,state.check?'Study again':'Open independent check','Enter',()=>{
  state={...fresh(),check:!state.check};save();render();window.scrollTo(0,0);page.firstElementChild.focus({preventScroll:true});
 });
 card.append(document.querySelector('#pause a').cloneNode(true));
}
function add(i){
 const s=list()[i],card=make('section');card.tabIndex=-1;page.append(card);
 if(!s){finish(card);return}
 const active=i===state.at;
 const head=make('h2','',s.type==='question'?'Question':s.type==='example'?'Example':s.title);
 head.id='step-'+i;card.setAttribute('aria-labelledby',head.id);card.append(head);
 const prose=make('div','prose');paragraphs(prose,s.body);card.append(prose);
 if(s.table){
  const table=make('table');
  s.table.forEach((r,j)=>{const tr=make('tr');r.forEach(cell=>{const el=rich(make(j===0?'th':'td'),cell);if(!j)el.scope='col';tr.append(el)});table.append(tr)});
  prose.append(table);
 }
 if(s.method){const ol=make('ol');s.method.forEach(line=>ol.append(rich(make('li'),line)));prose.append(ol)}
 if(s.type==='question'){ask(card,s,i,active);return}
 if(s.type==='example'){
  const solution=make('div','prose solution');solution.setAttribute('aria-live','polite');card.append(solution);
  if(!active||state.open)paragraphs(solution,s.solution);
  else{
   solution.hidden=true;
   const show=command(card,'Show solution','Enter',()=>{
     solution.hidden=false;paragraphs(solution,s.solution);state.open=true;save();
     show.textContent='Continue';show.onclick=advance;
     showReasoning(solution,show);
   });
   return;
  }
 }
 if(active)command(card,'Continue','Enter',advance);
}
function render(){
 byId('title').textContent=state.check?'Independent check':title;
 page.replaceChildren();progress();
 for(let i=0;i<=state.at;i++)add(i);
 if(state.check&&state.at===1&&course)page.firstElementChild.scrollIntoView({block:'start'});
 else if(state.at>0)page.lastElementChild.scrollIntoView({block:'start'});
}
byId('exit').onclick=()=>{
 save();byId('reader').hidden=true;byId('pause').hidden=false;
 const position=byId('position'),total=list().length;
 position.textContent=state.check?'Independent check. ':'';
 if(state.at===total)position.append('Complete. ');
 else position.append('Step ',digits(state.at+1),' of ',digits(total),'. ');
 position.append(canSave?'Progress saved in this browser.':'Progress kept in this tab.');
 byId('resume').focus();
};
byId('resume').onclick=()=>{byId('reader').hidden=false;byId('pause').hidden=true;reveal(page.lastElementChild)};
byId('reset').onclick=()=>{state=fresh();save();render();byId('resume').click();window.scrollTo(0,0)};
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing||e.repeat||byId('reader').hidden)return;
 if(e.key==='Escape'){byId('exit').click();return}
 const current=page.lastElementChild;
 if(/^[1-4]$/.test(e.key)){const b=current.querySelectorAll('.option')[Number(e.key)-1];if(b&&!b.disabled){b.focus({preventScroll:true});b.scrollIntoView({block:'nearest'});b.click()}return}
 if(e.key!=='Enter'||e.target===byId('exit')||e.target.closest('a'))return;
 if(e.target.matches('.option')&&e.target.getAttribute('aria-pressed')!=='true')return;
 e.preventDefault();current.querySelector('.action')?.click();
});
if(available)render();
else{
 byId('reader').hidden=true;
 byId('pause').hidden=false;
 byId('position').textContent='Choose a lesson from the current library.';
 document.querySelector('#pause .actions').hidden=true;
}
