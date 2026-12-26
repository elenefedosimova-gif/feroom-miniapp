export const VERSION = '0.4.0';
export const PACKAGES = Object.freeze({
  e: Object.freeze({name:'Экспресс',rate:3000}),
  s: Object.freeze({name:'Стандарт',rate:5000}),
  u: Object.freeze({name:'Ультра',rate:7500})
});
export const FS = /^FS-(?!000000)\d{6}$/;
export const REQUEST_ID = /^[0-9a-f]{32}$/;
export function parseArea(value) {
  const m=String(value).trim().match(/^(\d{1,5})(?:[.,](\d{1,2}))?$/);
  if (!m) return null;
  const n=Number(m[1])*100+Number((m[2]||'').padEnd(2,'0'));
  return Number.isInteger(n)&&n>=1&&n<=1000000 ? n : null;
}
export function areaText(n) {return (Math.floor(n/100)+','+String(n%100).padStart(2,'0')).replace(/,00$/,'').replace(/(,\d)0$/,'$1');}
export function quote(a,p) {
  if (!Number.isInteger(a)||a<1||a>1000000||!Object.hasOwn(PACKAGES,p)) throw Error('invalid quote');
  return Math.floor((a*PACKAGES[p].rate+50)/100);
}
export function money(n) {return String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' ₸';}
export function newRequestId() {return [...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');}
export function validDraft(d) {
  if (!d||!REQUEST_ID.test(d.requestId)||!(d.fs===null||FS.test(d.fs))||!['direct','threads'].includes(d.source)) return false;
  return d.kind==='consultation' ? d.area===null&&d.package===null : d.kind==='quote'&&Number.isInteger(d.area)&&d.area>=1&&d.area<=1000000&&Object.hasOwn(PACKAGES,d.package);
}
export function draftMessage(d) {
  if (!validDraft(d)||!d.fs) throw Error('invalid draft');
  const lines=[d.fs,'','FEROOM Studio','','Здравствуйте! '+(d.kind==='consultation'?'Хотелось бы получить бесплатную консультацию.':'Интересует дизайн-проект.')];
  if (d.kind==='quote') lines.push('','Характеристики объекта:','площадь: '+areaText(d.area)+' м²','пакет: '+PACKAGES[d.package].name,'предварительная стоимость: '+money(quote(d.area,d.package)));
  if (d.source==='threads') lines.push('Источник: Threads');
  return lines.join('\n');
}
export function validContacts(c) {return c&&/^7\d{10}$/.test(c.wa||'')&&/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(c.tg||'')&&!c.tg.toLowerCase().endsWith('bot');}
export function makeLinks(c,text) {
  if (!validContacts(c)) throw Error('invalid contacts');
  const whatsappText=text.split('\n').map(line=>line.startsWith('Здравствуйте! ')?'*'+line+'*':line).join('\n');
  return {wa:'https://wa.me/'+c.wa+'?text='+encodeURIComponent(whatsappText),tg:'https://t.me/'+c.tg+'?text='+encodeURIComponent(text)};
}
export function sourceFrom(search) {return new URLSearchParams(search).get('tgWebAppStartParam')==='threads'||new URLSearchParams(search).get('source')==='threads'?'threads':'direct';}
