'use strict';
const byId=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const from=params.get('from');
const origin=/^(copy|app)\/([a-z0-9-]+)$/.exec(from);
const course=origin && LeporoCourses.slug(origin[2])?origin[2]:null;
const copy=origin?.[1]==='copy'?course:null;
let lessons=byId('content')?JSON.parse(byId('content').textContent):LEPORO_LIBRARY.lessons;
// The commit of each shared experience, for every course that uses one.
let pins=byId('pins')?JSON.parse(byId('pins').textContent):{};
if(from?.startsWith('copy/')){
 try{
  const data=LeporoCourses.readCopy(copy);
  lessons=data.lessons;pins={[copy]:data.courses[copy].dependencies??{}};
 }catch{lessons={}}
}
const selected=params.get('lesson');
const slug=selected??(lessons.fractions?'fractions':Object.keys(lessons)[0]);
const lesson=LeporoCourses.slug(slug)&&Object.hasOwn(lessons,slug)?lessons[slug]:null;
const available=LeporoCourses.lesson(lesson);
const plugin=available?LeporoCourses.experience(lesson):null;
const {steps,held,title}=available?lesson:{steps:[],title:'Lesson unavailable'};
if(available)byId('reader').dataset.experience=plugin.id;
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
const pinOf=repo=>(pins[from?.split('/').at(-1)]??Object.values(pins).find(set=>set[repo]))?.[repo];
const page=byId('steps'),bar=byId('track');
const sessionKey=available?LeporoCourses.progressKey(slug,copy):null;
const make=(tag,cls='',content='')=>{
 const el=document.createElement(tag);el.className=cls;el.textContent=content;return el;
};
const fresh=(previous)=>({at:0,answers:{},open:false,choice:plugin?.start?.(previous)??null,check:false});
const list=()=>state.check?[held]:steps;
let state=fresh(),canSave=available,cancel,restart;
if(available){
 try{state=LeporoCourses.progress(lesson,slug,copy)??state}catch(e){canSave=e instanceof SyntaxError}
 const due=state.check && state.at===1 && (!state.reviewAt || state.reviewAt<=Date.now());
 const ready=!state.check && state.at===steps.length;
 if(course && ((params.has('review')&&due)||(params.has('check')&&ready))){
  state={...fresh(state.answers[state.at-1]),check:true,intervalDays:state.intervalDays};
  save();
 }
}
function save(){
 if(!canSave)return;
 state.updatedAt=Date.now();
 try{localStorage.setItem(sessionKey,JSON.stringify(state))}catch{canSave=false}
}
function rich(el,text){
 for(const bit of text.split(/(`[^`]+`|\*\*[^*]+\*\*|\b\d+\/\d+\b)/)){
  if(bit.startsWith('`')&&bit.endsWith('`')&&bit.length>2)el.append(make('code','',bit.slice(1,-1)));
  else if(bit.startsWith('**'))el.append(make('strong','',bit.slice(2,-2)));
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
function media(parent,item){
 const figure=make('figure','media'),image=item.type==='image';
 parent.append(figure);
 const content=make(image?'img':'video');
 if(image)content.alt=item.alt;
 else{
  content.controls=true;content.playsInline=true;content.preload='metadata';
  content.setAttribute('aria-label',item.caption||'Lesson video');
 }
 const fallback=make('p','note',image?item.alt:'This video is unavailable. Read the transcript below.');
 content.onerror=()=>content.replaceWith(fallback);
 if(item.src.startsWith('https://')){
  // Opening a course never contacts a third-party host.
  const host=item.src.slice(8).split(/[/?#]/)[0];
  const load=make('button','plain','Load '+item.type+' from '+host);
  figure.append(load);
  load.onclick=()=>{
   content.crossOrigin='anonymous';
   content.src=item.src;
   load.replaceWith(content);
   if(!image)content.focus();
  };
 }else{
  content.src=item.src;
  figure.append(content);
 }
 if(item.caption)figure.append(make('figcaption','note',item.caption));
 if(!image){
  const transcript=make('details');
  transcript.append(make('summary','plain','Video transcript'),make('p','',item.transcript));
  figure.append(transcript);
 }
}
function progress(){
 const seq=list(),n=seq.length;
 bar.setAttribute('aria-valuemax',n);
 bar.setAttribute('aria-valuenow',Math.min(n,state.at+1));
 bar.setAttribute('aria-valuetext',state.at===n?'Complete':('Step '+(state.at+1)+' of '+n));
 bar.replaceChildren(...seq.map((s,k)=>make('i',k<state.at?(plugin.graded(s)&&!plugin.correct(s,state.answers[k])?'miss':'done'):k===state.at?'now':'')));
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
  const recalled=plugin.correct(held,state.answers[0]);
  state.intervalDays=recalled?Math.min(30,(state.intervalDays||1)*2):1;
  state.reviewAt=Date.now()+state.intervalDays*86400000;
 }
 for(const video of page.querySelectorAll('video'))video.pause();
 state.at++;state.open=false;
 state.choice=state.at<list().length?plugin.start?.(state.answers[state.at-1])??null:null;
 save();
 if(canSave)recordStep();
 progress();add(state.at);
 reveal(page.lastElementChild);
}
const digits=n=>make('span','digits',String(n));
function finish(card){
 const count=list().filter(plugin.graded).length;
 const correct=list().filter((s,i)=>plugin.graded(s)&&plugin.correct(s,state.answers[i])).length;
 const score=make('p','prose');score.append(digits(correct),' of ',digits(count),' correct.');
 card.append(make('h2','',state.check?'Independent check complete':'Lesson complete'),score);
 if(!state.check)card.append(make('p','note','Try a fresh problem from memory in the independent check.'));
 if(state.check && state.reviewAt && canSave){
  const date=new Date(state.reviewAt).toLocaleDateString('en',{weekday:'long',month:'short',day:'numeric'});
  card.append(make('p','note','Next review on '+date+'.'));
 }
 if(!canSave)card.append(make('p','note','Progress is only available in this tab.'));
 command(card,state.check?'Study again':'Open independent check','Enter',()=>{
  state={...fresh(state.answers[state.at-1]),check:!state.check};save();render();window.scrollTo(0,0);page.firstElementChild.focus({preventScroll:true});
 });
 card.append(document.querySelector('#pause a').cloneNode(true));
}
function add(i){
 const s=list()[i],card=make('section');card.tabIndex=-1;page.append(card);
 if(!s){finish(card);return}
 const active=i===state.at;
 const head=make('h2','',plugin.heading(s));
 head.id='step-'+i;card.setAttribute('aria-labelledby',head.id);card.append(head);
 const prose=make('div','prose');paragraphs(prose,s.body);card.append(prose);
 for(const item of s.media??[])media(prose,item);
 const current=()=>card===page.lastElementChild&&state.at===i&&!state.open;
 cancel=plugin.render({
  lesson,card,head,prose,step:s,active,open:!active||state.open,check:state.check,
  answer:state.answers[i],draft:active?state.choice:null,
  pin:pinOf(s.experience??lesson.experience),
  ui:{make,rich,command,paragraphs,showReasoning},
  choose(draft){if(current()){state.choice=draft;save()}},
  submit(answer){
   if(!current())return;
   if(plugin.graded(s))state.answers[i]=answer;
   state.choice=null;state.open=true;save();
  },
  advance
 });
}
function render(){
 byId('title').textContent=state.check?'Independent check':title;
 page.replaceChildren();progress();
 for(let i=0;i<=state.at;i++)add(i);
 if(state.check&&state.at===1&&course)page.firstElementChild.scrollIntoView({block:'start'});
 else if(state.at>0)page.lastElementChild.scrollIntoView({block:'start'});
}
byId('exit').onclick=()=>{
 restart=cancel?.();
 for(const video of page.querySelectorAll('video'))video.pause();
 save();byId('reader').hidden=true;byId('pause').hidden=false;
 const position=byId('position'),total=list().length;
 position.textContent=state.check?'Independent check. ':'';
 if(state.at===total)position.append('Complete. ');
 else position.append('Step ',digits(state.at+1),' of ',digits(total),'. ');
 position.append(canSave?'Progress saved in this browser.':'Progress kept in this tab.');
 byId('resume').focus();
};
window.addEventListener('pagehide',()=>{restart=cancel?.()??restart});
window.addEventListener('pageshow',e=>{if(e.persisted&&!byId('reader').hidden)resume()});
function resume(){restart?.();restart=null}
byId('resume').onclick=()=>{byId('reader').hidden=false;byId('pause').hidden=true;resume();reveal(page.lastElementChild)};
byId('reset').onclick=()=>{state=fresh();restart=null;save();render();byId('resume').click();window.scrollTo(0,0)};
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing||e.repeat||byId('reader').hidden)return;
 if(e.key==='Escape'){byId('exit').click();return}
 if(e.target.closest('textarea,input,select,video,summary,a,button:not(.option,.action)'))return;
 const current=page.lastElementChild;
 plugin.keydown?.(e,current);
 if(e.key!=='Enter'||e.defaultPrevented)return;
 if(e.target.matches('.option')&&e.target.getAttribute('aria-pressed')!=='true')return;
 const action=current.querySelector(':scope > .actions .action');
 if(action){e.preventDefault();action.click()}
});
if(available)render();
else{
 byId('reader').hidden=true;
 byId('pause').hidden=false;
 byId('position').textContent='Choose a lesson from the current library.';
 document.querySelector('#pause .actions').hidden=true;
}
