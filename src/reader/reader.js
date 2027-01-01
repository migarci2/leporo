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
const {steps,title}=available?lesson:{steps:[],title:'Lesson unavailable'};
const owner=step=>LeporoCourses.experience(lesson,step);
if(available)byId('reader').dataset.experience=owner().id;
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
const fresh=()=>({at:0,answers:{},open:false,choice:null,check:false});
const list=()=>state.check?[LeporoCourses.assessment(lesson,state.variant)]:steps;
let state=fresh(),canSave=available,cancel,restart,stored;
function nextDraft(step,previous){
 if(!step)return null;
 const plugin=owner(step);
 const draft=plugin.start?.(state.defaults?.[plugin.id]??previous);
 return draft&&plugin.validDraft(step,draft,lesson)?draft:null;
}
function startCheck(){
 const previous=state.answers[state.at-1];
 const variant=state.check?LeporoCourses.nextVariant(lesson,state):0;
 state={...fresh(),check:true,variant,intervalDays:state.intervalDays,defaults:state.defaults};
 state.choice=nextDraft(list()[0],previous);
 save();
}
if(available){
 try{
  stored=localStorage.getItem(sessionKey);
  state=LeporoCourses.progress(lesson,slug,copy,stored)??state;
 }catch(e){canSave=e instanceof SyntaxError}
 const due=state.check && state.at===1 && (!state.reviewAt || state.reviewAt<=Date.now());
 const ready=!state.check && state.at===steps.length;
 if(course && ((params.has('review')&&due)||(params.has('check')&&ready))){
  startCheck();
 }
}
function save(){
 if(!canSave)return;
 try{
  // A video can keep reporting its position after another tab has advanced.
  if(localStorage.getItem(sessionKey)!==stored){
   canSave=false;
   const notice=make('p','note','Progress changed in another tab. New work here stays in this tab. Reload to see the saved lesson.');
   notice.setAttribute('role','alert');
   page.before(notice);
   return;
  }
  state.updatedAt=Date.now();
  stored=JSON.stringify(state);
  localStorage.setItem(sessionKey,stored);
 }catch{canSave=false}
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
function media(parent,item,key){
 if(item.type==='video'){
  const session=state;
  parent.append(LeporoCourses.videoPlayer(item,{
   position:state.playback?.[key],
   onPosition(seconds){
    if(state!==session||!parent.isConnected)return;
    state.playback={...state.playback,[key]:seconds};
    save();
   }
  }));
  return;
 }
 const figure=make('figure','media');
 parent.append(figure);
 const content=make('img');
 content.alt=item.alt;
 const fallback=make('p','note',item.alt);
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
  };
 }else{
  content.src=item.src;
  figure.append(content);
 }
 if(item.caption)figure.append(make('figcaption','note',item.caption));
}
function progress(){
 const seq=list(),n=seq.length;
 bar.setAttribute('aria-valuemax',n);
 bar.setAttribute('aria-valuenow',Math.min(n,state.at+1));
 bar.setAttribute('aria-valuetext',state.at===n?'Complete':('Step '+(state.at+1)+' of '+n));
 bar.replaceChildren(...seq.map((s,k)=>make('i',k<state.at?(owner(s).graded(s)&&!owner(s).correct(s,state.answers[k])?'miss':'done'):k===state.at?'now':'')));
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
 cancel?.();
 cancel=null;
 page.lastElementChild.querySelector('.actions')?.remove();
 if(state.check){
  const held=list()[0],recalled=owner(held).correct(held,state.answers[0]);
  state.intervalDays=recalled?Math.min(30,(state.intervalDays||1)*2):1;
  state.reviewAt=Date.now()+state.intervalDays*86400000;
 }
 for(const video of page.querySelectorAll('video'))video.pause();
 state.at++;state.open=false;
 state.choice=nextDraft(list()[state.at],state.answers[state.at-1]);
 save();
 if(canSave)recordStep();
 progress();add(state.at);
 reveal(page.lastElementChild);
}
const digits=n=>make('span','digits',String(n));
function finish(card){
 const count=list().filter(s=>owner(s).graded(s)).length;
 const correct=list().filter((s,i)=>owner(s).graded(s)&&owner(s).correct(s,state.answers[i])).length;
 const score=make('p','prose');score.append(digits(correct),' of ',digits(count),' correct.');
 card.append(make('h2','',state.check?(state.variant?'Review complete':'Independent check complete'):'Lesson complete'),score);
 if(!state.check)card.append(make('p','note','Try a fresh problem from memory in the independent check.'));
 if(state.check && state.reviewAt && canSave){
  const date=new Date(state.reviewAt).toLocaleDateString('en',{weekday:'long',month:'short',day:'numeric'});
  card.append(make('p','note','Next review on '+date+'.'));
 }
 if(!canSave)card.append(make('p','note','Progress is only available in this tab.'));
 command(card,state.check?'Study again':'Open independent check','Enter',()=>{
  if(state.check){
   state={...fresh(),defaults:state.defaults};
   state.choice=nextDraft(steps[0]);
   save();
  }else startCheck();
  render();window.scrollTo(0,0);page.firstElementChild.focus({preventScroll:true});
 });
 card.append(document.querySelector('#pause a').cloneNode(true));
}
function add(i){
 const s=list()[i],card=make('section');card.tabIndex=-1;page.append(card);
 if(!s){finish(card);return}
 const active=i===state.at,plugin=owner(s);
 card.dataset.experience=plugin.id;
 const head=make('h2','',plugin.heading(s));
 head.id='step-'+i;card.setAttribute('aria-labelledby',head.id);card.append(head);
 const prose=make('div','prose');paragraphs(prose,s.body);card.append(prose);
 let input;
 if(s.from){
  const index=steps.findIndex(step=>step.id===s.from),producer=steps[index];
  input=owner(producer).output(producer,state.answers[index]);
  const result=make('p','note block-result','Result from “'+producer.title+'” ');
  result.append(input===undefined?'unavailable.':make('code','',JSON.stringify(input)));
  prose.append(result);
 }
 s.media?.forEach((item,index)=>media(prose,item,i+'-'+index));
 const current=()=>card===page.lastElementChild&&state.at===i&&!state.open;
 cancel=plugin.render({
  lesson,card,head,prose,step:s,input,active,open:!active||state.open,check:state.check,
  answer:state.answers[i],draft:active?state.choice:null,
  pin:pinOf(s.experience??lesson.experience),
  ui:{make,rich,command,paragraphs,showReasoning},
  choose(draft){if(current()){state.choice=draft;save()}},
  submit(answer){
   if(!current())return;
   if(plugin.graded(s))state.answers[i]=answer;
   if(plugin.start)state.defaults={...state.defaults,[plugin.id]:plugin.start(answer)};
   state.choice=null;state.open=true;save();
  },
  advance
 });
}
function render(){
 byId('title').textContent=state.check?(state.variant?'Review':'Independent check'):title;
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
 position.textContent=state.check?(state.variant?'Review. ':'Independent check. '):'';
 if(state.at===total)position.append('Complete. ');
 else position.append('Step ',digits(state.at+1),' of ',digits(total),'. ');
 position.append(canSave?'Progress saved in this browser.':'Progress kept in this tab.');
 byId('resume').focus();
};
window.addEventListener('pagehide',()=>{
 restart=cancel?.()??restart;
 for(const video of page.querySelectorAll('video'))video.pause();
});
window.addEventListener('pageshow',e=>{if(e.persisted&&!byId('reader').hidden)resume()});
function resume(){restart?.();restart=null}
byId('resume').onclick=()=>{byId('reader').hidden=false;byId('pause').hidden=true;resume();reveal(page.lastElementChild)};
byId('reset').onclick=()=>{state=fresh();restart=null;save();render();byId('resume').click();window.scrollTo(0,0)};
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing||e.repeat||byId('reader').hidden)return;
 if(e.key==='Escape'){if(!document.fullscreenElement)byId('exit').click();return}
 if(e.target.closest('textarea,input,select,video,summary,a,button:not(.option,.action),.lp-player'))return;
 const current=page.lastElementChild;
 const step=list()[state.at];
 if(step)owner(step).keydown?.(e,current);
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
