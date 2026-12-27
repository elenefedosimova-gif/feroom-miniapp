import {API_BASE} from './config.mjs';
import {FS,parseArea,areaText,quote,money,newRequestId,validDraft,draftMessage,validContacts,makeLinks,sourceFrom} from './core.mjs?v=8';

const $=id=>document.getElementById(id);
const el={area:$('area'),total:$('total'),packages:$('package-options'),prepare:$('prepare'),consult:$('consult'),calc:$('calculator'),handoff:$('handoff'),notice:$('mode-notice'),err:$('request-error'),cancel:$('cancel-pending'),whatsapp:$('whatsapp'),telegram:$('telegram'),status:$('handoff-status')};
const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const STORE='feroom-miniapp-draft-v1';
const DEMO_STORE='feroom-miniapp-demo-counter-v1';
let state=null, contacts=null, ready=false, busy=false, areaTouched=false;
let demoCounter=0;
const source=sourceFrom(location.search);
// The link's public label is the source; no personal identifiers or referrer are collected.
const entry=new URLSearchParams(location.search).get('entry');
const analyticsSource=entry==='short'||entry==='threads'?'threads':entry==='instagram'?'instagram':'direct';
const selected=()=>document.querySelector('input[name="package"]:checked')?.value;
function showNotice(text,bad=false){el.notice.textContent=text;el.notice.classList.toggle('unavailable',bad);el.notice.hidden=false;}
function showError(text){el.err.textContent=text;el.err.hidden=!text;}
function sessionGet(key){try{return sessionStorage.getItem(key)}catch{return null;}}
function sessionSet(key,value){try{sessionStorage.setItem(key,value)}catch{/* temporary state remains in memory */}}
function persist(){if(state) sessionSet(STORE,JSON.stringify(state));else try{sessionStorage.removeItem(STORE)}catch{}}
function restore(){try{const d=JSON.parse(sessionGet(STORE)||'null');if(validDraft(d)){state={kind:d.kind,area:d.area,package:d.package,source:d.source,requestId:d.requestId,fs:d.fs};if(state.kind==='quote'){el.area.value=areaText(state.area);const choice=document.querySelector('input[name="package"][value="'+state.package+'"]');if(choice)choice.checked=true;}}}catch{state=null;}}
function loadTelegram(){
  // No profile, initData, phone, chat_id or Telegram user information is read or transmitted.
  if(local||!/(?:^|[&#])tgWebApp(?:Version|Platform|Data)=/.test(location.hash))return;
  const script=document.createElement('script');script.src='https://telegram.org/js/telegram-web-app.js';script.async=true;
  script.addEventListener('load',()=>{try{window.Telegram?.WebApp?.ready();window.Telegram?.WebApp?.expand();}catch{}});
  document.head.append(script);
}
function update(){
  const area=parseArea(el.area.value),p=selected();
  el.total.textContent=area===null?'—':money(quote(area,p));
  const invalid=areaTouched&&area===null&&el.area.value.trim()!=='';
  $('area-error').textContent=invalid?'Напишите число от 0,01 до 10 000, не более двух знаков после запятой.':'';
  $('area-error').hidden=!invalid;el.area.setAttribute('aria-invalid',String(invalid));
  el.area.disabled=busy||!!state;el.packages.disabled=busy||!!state;
  el.prepare.disabled=!ready||busy||(state?state.kind!=='quote':area===null);
  el.consult.disabled=!ready||busy||(state?state.kind!=='consultation':false);
  el.prepare.textContent=busy&&state?.kind==='quote'?'Подготавливаем…':state?.kind==='quote'&&!state.fs?'Повторить подготовку':'Передать заявку';
  el.consult.textContent=busy&&state?.kind==='consultation'?'Подготавливаем…':state?.kind==='consultation'&&!state.fs?'Повторить консультацию':'Получить бесплатную консультацию';
  el.cancel.hidden=busy||!state||!!state.fs;
}
function apiURL(path){const u=new URL(API_BASE);if(u.protocol!=='https:'||!u.hostname.endsWith('.workers.dev')||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('config');return u.origin+path;}
// Best-effort aggregate event only. No request ID, personal data or calculator values.
function track(event){
  if(local)return;
  try{void fetch(apiURL('/api/event'),{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:event+':'+analyticsSource,keepalive:true,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'}).catch(()=>{});}catch{/* Analytics must never block the calculator. */}
}
async function request(path,options={}){
  const abort=new AbortController();const timeout=setTimeout(()=>abort.abort(),12000);
  try{
    const response=await fetch(apiURL(path),{...options,signal:abort.signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
    const data=await response.json();
    if(!response.ok||data.ok!==true)throw Error(data.code==='CAPACITY'?'capacity':data.code==='EXHAUSTED'?'exhausted':'unavailable');
    return data;
  }finally{clearTimeout(timeout);}
}
function demoNumber(){demoCounter=Math.max(demoCounter,Number(sessionGet(DEMO_STORE))||0)+1;sessionSet(DEMO_STORE,String(demoCounter));return 'FS-'+String(demoCounter).padStart(6,'0');}
async function allocate(kind){
  if(!ready||busy)return;
  if(!state){
    const area=kind==='quote'?parseArea(el.area.value):null;
    if(kind==='quote'&&area===null)return;
    state={kind,area,package:kind==='quote'?selected():null,source,requestId:newRequestId(),fs:null};persist();
  }
  if(state.kind!==kind)return;
  track(kind);
  if(state.fs){showHandoff();return;}
  busy=true;showError('');update();
  try{
    // This is the only request body sent by the calculator: one random value, not the form contents.
    const fs=local?demoNumber():(await request('/api/number',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:state.requestId})})).fs;
    if(!FS.test(fs||''))throw Error('invalid number');
    state.fs=fs;persist();showHandoff();
  }catch(error){
    const message=error.message==='capacity'?'Сегодня достигнут лимит выдачи номеров. Попробуйте позже.':error.message==='exhausted'?'Закончились номера заявок. Обратитесь в студию.':'Не удалось получить номер. Повторите подготовку — программа использует тот же технический идентификатор.';
    showError(message);
  }finally{busy=false;update();}
}
function showHandoff(){
  if(!state?.fs||(!local&&!validContacts(contacts)))return;
  const message=draftMessage(state);$('ticket').textContent=state.fs;
  const preview=$('message');preview.replaceChildren();
  message.split('\n').slice(1).forEach((line,i)=>{
    if(i)preview.append('\n');
    if(line.startsWith('Здравствуйте! ')){const strong=document.createElement('strong');strong.textContent=line;preview.append(strong);}
    else preview.append(line);
  });
  $('handoff-title').textContent=state.kind==='consultation'?'Консультация':'Заявка подготовлена';
  el.status.hidden=true;
  if(local){el.whatsapp.href='#';el.telegram.href='#';}else{const links=makeLinks(contacts,message);el.whatsapp.href=links.wa;el.telegram.href=links.tg;}
  el.calc.hidden=true;el.handoff.hidden=false;
  $('handoff-title').focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
}
function openMessenger(event,channel){
  if(!state?.fs){event.preventDefault();return;}
  if(local){event.preventDefault();el.status.textContent='Демонстрация: реальный мессенджер не открывается. Используется номер '+state.fs+'.';el.status.hidden=false;return;}
  track(channel);
  const tg=window.Telegram?.WebApp;
  // Normal links work in a browser; official Telegram methods provide the in-app transition.
  if(tg?.platform&&tg.platform!=='unknown'){
    try{
      const href=event.currentTarget.href;
      if(channel==='tg'&&typeof tg.openTelegramLink==='function'){tg.openTelegramLink(href);event.preventDefault();}
      else if(channel==='wa'&&typeof tg.openLink==='function'){tg.openLink(href);event.preventDefault();}
    }catch{/* default anchor is the fallback */}
  }
  el.status.textContent='Сообщение подготовлено. Проверьте его в мессенджере и нажмите «Отправить». Калькулятор не проверяет доставку.';el.status.hidden=false;
}
function reset(){state=null;persist();showError('');el.status.hidden=true;el.handoff.hidden=true;el.calc.hidden=false;el.area.value='';areaTouched=false;document.querySelector('input[name="package"][value="s"]').checked=true;update();el.area.focus();}
el.area.addEventListener('input',()=>{areaTouched=true;update();});
el.packages.addEventListener('change',update);
el.prepare.addEventListener('click',()=>allocate('quote'));
el.consult.addEventListener('click',()=>allocate('consultation'));
el.whatsapp.addEventListener('click',e=>openMessenger(e,'wa'));
el.telegram.addEventListener('click',e=>openMessenger(e,'tg'));
el.cancel.addEventListener('click',reset);$('new-request').addEventListener('click',reset);
$('copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(draftMessage(state));el.status.textContent='Текст скопирован.';}catch{el.status.textContent='Скопируйте сообщение вручную.';}el.status.hidden=false;});
$('privacy-open').addEventListener('click',()=>{const d=$('privacy');if(d.showModal)d.showModal();else d.setAttribute('open','');});
$('privacy-close').addEventListener('click',()=>{const d=$('privacy');if(d.close)d.close();else d.removeAttribute('open');});

async function init(){
  restore();loadTelegram();update();
  track('visit');
  if(local){showNotice('Демонстрационный режим · данные вымышленные, заявки не отправляются');ready=true;}
  else{
    try{const cfg=await request('/api/config');if(!validContacts(cfg.contacts))throw Error('config');contacts=cfg.contacts;ready=true;}
    catch{showNotice('Приём заявок пока недоступен. Вы можете рассчитать стоимость.',true);}
  }
  if(ready&&state?.fs)showHandoff();update();
}
init();
