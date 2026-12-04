const $=s=>document.querySelector(s);
const synth=window.speechSynthesis;
let W=[],SE=[],PE=[],SI=[],SS=[],spans=[],cur=0,state='idle',pid=0,voices=[],timers=[];
const ABBR=/^(M|MM|Mme|Mlle|Dr|Pr|St|Ste|Mgr|etc|cf|vs|env|n°|p|pp|fig|art|av|apr|J\.-C)\.$/i;

/* ---------- Utils ---------- */
function toast(m){const t=$('#toast');t.textContent=m;t.classList.remove('hide');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.add('hide'),3500)}
function clr(){timers.forEach(clearTimeout);timers=[]}
function later(f,ms){const t=setTimeout(f,ms);timers.push(t);return t}
function stats(){const t=$('#ta').value.trim();const w=t?t.split(/\s+/).length:0;
  $('#count').textContent=`${w.toLocaleString('fr-FR')} mot${w>1?'s':''} · ${$('#ta').value.length.toLocaleString('fr-FR')} caractère${$('#ta').value.length>1?'s':''}`}

/* ---------- Theme ---------- */
$('#theme').onclick=()=>{const r=document.documentElement;const dark=r.dataset.theme?r.dataset.theme==='dark':matchMedia('(prefers-color-scheme:dark)').matches;r.dataset.theme=dark?'light':'dark'};

/* ---------- Voices ---------- */
// Seules les voix fr-* sont acceptées (fr-FR, fr-CA, fr-BE…, et « fra-… » d’Android). Jamais de voix anglaise ou par défaut.
const isFr=v=>/^fra?([-_]|$)/i.test((v&&v.lang)||'');
const langOf=v=>{const l=((v&&v.lang)||'').replace('_','-');return /^fra/i.test(l)?'fr-FR':l};
let chosen='',gender='f';
/* ---------- Voix Homme / Femme : détection + profils de secours gratuits ---------- */
const strip=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const RF=/\b(female|femme|amelie|audrey|aurelie|celine|denise|eloise|julie|hortense|marie|lea|virginie|marion|chantal|claire|sylvie|caroline|brigitte|charlotte|louise|google francais|vivienne|ariane|elodie|manon|sophie|camille|isabelle|nathalie|veronique|catherine|flo|sandy|shelley|grandma)\b/;
const RM=/\b(male|homme|thomas|daniel|jacques|nicolas|felix|henri|remy|paul|antoine|jean|claude|gerard|fabrice|guillaume|louis|bruno|mathieu|vincent|olivier|alain|pierre|maxime|eddy|reed|rocko|grandpa)\b/;
const cls=v=>{const n=strip(v.name||'');return RF.test(n)?'f':RM.test(n)?'m':'u'};
// Profil actif : voix native du bon genre si elle existe, sinon voix française + hauteur/vitesse de secours (100 % client, gratuit)
function prof(g=gender){
  if(!voices.length)return null;
  const FB={f:{opp:1.3,unk:1.12,rm:1},m:{opp:.72,unk:.78,rm:.97}}[g];
  const mk=(v,native,pm,rm,note)=>({v,native,pm,rm,note:note&&!v.localService?note+' Voix en ligne : la hauteur peut être ignorée, préférez une voix locale.':note});
  const man=voices.find(v=>v.voiceURI===chosen);
  if(man){const c=cls(man);return c===g?mk(man,true,1,1,''):mk(man,false,c==='u'?FB.unk:FB.opp,FB.rm,'Voix choisie manuellement : profil de hauteur appliqué.')}
  const same=voices.filter(v=>cls(v)===g);
  if(same.length)return mk(same[0],true,1,1,'');
  const lbl=g==='m'?'masculine':'féminine';
  const pool=voices.filter(v=>cls(v)==='u').sort((a,b)=>(b.localService?1:0)-(a.localService?1:0));
  if(pool.length){const v=g==='m'&&pool.length>1?pool[1]:pool[0];return mk(v,false,FB.unk,FB.rm,`Aucune voix ${lbl} française identifiée : profil de hauteur et de vitesse appliqué.`)}
  return mk(voices.find(v=>cls(v)!==g),false,FB.opp,FB.rm,`Aucune voix ${lbl} française native : profil de hauteur et de vitesse appliqué.`);
}
const voice=()=>{const p=prof();return p&&p.v};
function applyProf(u){const p=prof();u.voice=p.v;u.lang=langOf(p.v)||'fr-FR';
  u.rate=Math.min(10,Math.max(.1,rate()*p.rm));u.pitch=Math.min(2,Math.max(.1,pitch()*p.pm))}
function paintMode(){
  ['f','m'].forEach(g=>{const K=g.toUpperCase(),b=$('#g'+K),p=prof(g);
    b.setAttribute('aria-pressed',g===gender);b.classList.toggle('pri',g===gender);
    $('#g'+K+'s').textContent=p?(p.native?'✅ voix native':'🛟 profil de secours'):'indisponible'});
  const p=prof();
  $('#vstat').innerHTML=p?`<b>Mode ${gender==='f'?'Femme':'Homme'}</b> — ${p.native?'✅ voix française native':'🛟 profil de secours gratuit (hauteur ×'+p.pm.toFixed(2)+')'} : <b>${p.v.name}</b> (${langOf(p.v)})${p.note?'<br>'+p.note:''}`:'⚠ Aucune voix française disponible';
}
function setGender(g){gender=g;showVoice();restartIfPlaying()}
$('#gF').onclick=()=>setGender('f');$('#gM').onclick=()=>setGender('m');
function loadVoices(){
  if(!synth)return showVoice();
  const all=synth.getVoices().filter(isFr);voices=all.filter(v=>navigator.onLine||v.localService);if(!voices.length)voices=all; // hors ligne : voix locales d’abord
  const score=v=>(/natural|online/i.test(v.name)?-3:/premium|enhanced|neural/i.test(v.name)?-2:/google/i.test(v.name)?-1:0)+(/^fr[-_]FR/i.test(v.lang)?-1:/^fr[-_]CA/i.test(v.lang)?-.5:0);
  voices.sort((a,b)=>score(a)-score(b)||a.name.localeCompare(b.name));
  const sel=$('#voice');sel.innerHTML='<option value="auto">Automatique (meilleure voix)</option>';
  voices.forEach((v,i)=>{const o=document.createElement('option');o.value=i;o.textContent=`${v.name} (${langOf(v)}) · ${{f:'femme',m:'homme',u:'genre ?'}[cls(v)]}${v.localService?'':' · en ligne'}`;sel.appendChild(o)});
  const k=voices.findIndex(v=>v.voiceURI===chosen);sel.value=k>=0?String(k):'auto';if(k<0)chosen='';
  showVoice();
}
function showVoice(){
  const v=voice(),w=$('#vwarn');
  paintMode();
  if(v)return w.classList.add('hide');
  w.classList.remove('hide');
  w.innerHTML='<b>⚠ Aucune voix française détectée sur cet appareil.</b> La lecture est bloquée pour éviter une prononciation anglaise (voix par défaut du système). Installez une voix française :<br>• <b>Windows</b> : Paramètres › Heure et langue › Voix › Ajouter des voix › Français — ou utilisez <b>Microsoft Edge</b> (voix « Online Natural » très naturelles).<br>• <b>macOS / iOS</b> : Réglages › Accessibilité › Contenu énoncé › Voix › Français (télécharger une voix).<br>• <b>Android</b> : Réglages › Synthèse vocale › Google › Installer les données vocales › Français.<br>• Sinon, essayez Chrome ou Edge, puis rechargez.<br><button class="btn" id="vretry" style="margin-top:8px">↻ Rechercher à nouveau</button>';
}
$('#vwarn').onclick=e=>{if(e.target.id==='vretry')loadVoices()};
// Chargement fiable : événement voiceschanged + sondage (Chrome/Android) + nouvel essai au premier geste (iOS Safari)
let vtries=0;(function poll(){loadVoices();if(!voices.length&&vtries++<32)setTimeout(poll,250)})();
if(synth)synth.addEventListener('voiceschanged',loadVoices);
$('#vtest').onclick=()=>{const v=voice();if(!v)return showVoice();if(state==='playing')pause();synth.cancel();
  const u=new SpeechSynthesisUtterance('Bonjour ! J’écoute l’été à Noël : où êtes-vous, mon cœur ?'.replace(/’/g,"'"));
  applyProf(u);synth.speak(u)};

/* ---------- Préparation phonétique : tout ce qu’une voix lit mal est réécrit en lettres ---------- */
const U=['zéro','un','deux','trois','quatre','cinq','six','sept','huit','neuf','dix','onze','douze','treize','quatorze','quinze','seize','dix-sept','dix-huit','dix-neuf'];
const TT=['','','vingt','trente','quarante','cinquante','soixante'];
const MOIS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
function n99(n){if(n<20)return U[n];const t=Math.floor(n/10),u=n%10;
  if(t<7)return TT[t]+(u===1?' et un':u?'-'+U[u]:'');
  if(t===7)return 'soixante'+(u===1?' et onze':'-'+U[10+u]);
  if(t===8)return 'quatre-vingt'+(u?'-'+U[u]:'s');
  return 'quatre-vingt-'+U[10+u]}
function n999(n,fin){const c=Math.floor(n/100),r=n%100;let s='';
  if(c)s=(c>1?U[c]+' ':'')+'cent'+(c>1&&!r&&fin?'s':'');
  if(r)s+=(s?' ':'')+n99(r);
  return fin?s:s.replace(/vingts$/,'vingt')}
function num(n){if(n===0)return 'zéro';let r=n;const s=[];
  for(const [v,w] of [[1e9,'milliard'],[1e6,'million']]){const q=Math.floor(r/v);if(q){s.push(num(q)+' '+w+(q>1?'s':''));r%=v}}
  const th=Math.floor(r/1000),rest=r%1000;
  if(th)s.push((th===1?'':n999(th,false)+' ')+'mille');
  if(rest)s.push(n999(rest,true));
  return s.join(' ')}
function ord(n){if(n===1)return 'premier';
  return num(n).replace(/(vingt|cent|million|milliard)s$/,'$1').replace(/cinq$/,'cinqu').replace(/neuf$/,'neuv').replace(/e$/,'')+'ième'}
function roman(r){const V={I:1,V:5,X:10,L:50,C:100,D:500,M:1000};let n=0;
  for(let i=0;i<r.length;i++){const a=V[r[i]],b=V[r[i+1]]||0;n+=a<b?-a:a}return n>0&&n<4000?n:0}
function conv(m){let [a,b]=m.replace(/\u00A0/g,'').split(/[,.]/);
  if(/\./.test(m)&&!/,/.test(m)&&b&&b.length===3){a+=b;b=undefined}
  if(a.length>12)return m;
  const z=a.match(/^0*/)[0].length;
  let s=z===a.length?'zéro '.repeat(a.length).trim():z?'zéro '.repeat(z)+num(+a):num(+a);
  if(b!==undefined){const zf=b.match(/^0*/)[0].length;s+=' virgule '+'zéro '.repeat(zf)+(zf<b.length?num(+b.slice(zf)):'')}
  return s.trim()}
const UNITS={'km':['kilomètre','kilomètres'],'kg':['kilogramme','kilogrammes'],'g':['gramme','grammes'],'mg':['milligramme','milligrammes'],'cm':['centimètre','centimètres'],'mm':['millimètre','millimètres'],'m':['mètre','mètres'],'l':['litre','litres'],'ml':['millilitre','millilitres'],'min':['minute','minutes'],'km/h':['kilomètre à l’heure','kilomètres à l’heure'],'m²':['mètre carré','mètres carrés'],'m2':['mètre carré','mètres carrés'],'°c':['degré Celsius','degrés Celsius'],'°':['degré','degrés'],'ha':['hectare','hectares'],'go':['gigaoctet','gigaoctets'],'mo':['mégaoctet','mégaoctets'],'ko':['kilooctet','kilooctets']};
// Regroupe « 1 000 », « 9 h 30 » en un seul mot pour que la voix les lise d’un bloc
function mergeNum(p,t){
  if(/^\d{1,3}(\u00A0\d{3})*$/.test(p)&&/^\d{3}(?:,\d+)?[.,;:!?…»)]*$/.test(t))return true;
  if(/^\d{1,2}$/.test(p)&&t==='h')return true;
  return /^\d{1,2}\u00A0h$/.test(p)&&/^\d{2}[.,;:!?…»)]*$/.test(t)}
// Dictionnaire de prononciation personnel (un mot par ligne : mot=prononciation)
let DICT={};
function loadDict(){DICT={};($('#dict').value||'').split('\n').forEach(l=>{const m=l.split('=');if(m.length>=2&&m[0].trim())DICT[m[0].trim().toLowerCase()]=m.slice(1).join('=').trim()})}
try{$('#dict').value=localStorage.getItem('dictFr')||''}catch(e){}
$('#dict').oninput=()=>{loadDict();try{localStorage.setItem('dictFr',$('#dict').value)}catch(e){}};loadDict();
function speakFr(w,prev){
  let s=w.replace(/\u00A0([!?;:»])/g,'$1').replace(/«\u00A0/g,'«');
  const core=s.replace(/^[«("“]+|[.,;:!?…»)”"]+$/g,''),lc=core.toLowerCase();
  if(core&&DICT[lc])return speak(s.replace(core,DICT[lc]));
  const pn=prev&&/^[\d\u00A0.,]+$/.test(prev)?parseFloat(prev.replace(/\u00A0/g,'').replace(',','.')):NaN;
  if(!isNaN(pn)&&UNITS[lc])return speak(s.replace(core,UNITS[lc][pn>=2?1:0]));
  s=s.replace(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/,(m,d,mo,y)=>+mo>=1&&+mo<=12?`${+d===1?'premier':num(+d)} ${MOIS[mo-1]} ${num(+y)}`:m);
  s=s.replace(/^(\d{1,2})[\u00A0 ]?h(?:[\u00A0 ]?(\d{2}))?(?![\p{L}\d])/u,(m,h,mi)=>num(+h)+(+h>1?' heures':' heure')+(mi&&+mi?' '+num(+mi):''));
  const fem=x=>/^(ère|re)$/.test(x);
  s=s.replace(/^(\d+)(er|ère|re|e|ème|eme|è)(?![\p{L}\d])/u,(m,n,x)=>+n===1?(fem(x)?'première':'premier'):ord(+n));
  s=s.replace(/^([IVX]|[IVXLCDM]{2,8})(er|ère|re|e|ème)(?![\p{L}\d])/u,(m,r,x)=>{const n=roman(r);return n?(n===1?(fem(x)?'première':'premier'):ord(n)):m});
  s=s.replace(/([€$£])(\d[\d\u00A0,.]*)/g,(m,c,n)=>n+({'€':' euros','$':' dollars','£':' livres'})[c]);
  s=s.replace(/(\d)[\u00A0 ]?(km\/h|km|kg|mg|cm|mm|ml|m²|m2|°C)(?![\p{L}\d])/gu,(m,d,u)=>d+' '+UNITS[u.toLowerCase()][1]);
  s=s.replace(/\d[\d\u00A0]*(?:[,.]\d+)?/g,conv);
  return speak(s)}

/* ---------- Normalisation française (accents conservés) ---------- */
const LIG={'ﬀ':'ff','ﬁ':'fi','ﬂ':'fl','ﬃ':'ffi','ﬄ':'ffl','ﬅ':'st','ﬆ':'st'};
function normText(t){return t.normalize('NFC').replace(/\r/g,'').replace(/[\uFB00-\uFB06]/g,c=>LIG[c]).replace(/[\u00AD\u200B-\u200D\uFEFF]/g,'').replace(/[\u00A0\u202F\u2009\t]/g,' ')}
const ABBRV={'M.':'Monsieur','MM.':'Messieurs','Mme':'Madame','Mme.':'Madame','Mlle':'Mademoiselle','Dr':'Docteur','Dr.':'Docteur','Pr':'Professeur','Pr.':'Professeur','St':'Saint','St.':'Saint','Ste':'Sainte','Ste.':'Sainte','etc.':'et cetera','1er':'premier','1re':'première','1ère':'première'};
// Forme prononcée d’un mot : ne touche ni aux accents ni à l’orthographe ; supprime seulement ce que les moteurs lisent mal
function speak(w){
  let s=w.replace(/\u00A0([!?;:»])/g,'$1').replace(/«\u00A0/g,'«').replace(/\u00A0/g,' ');
  const core=s.replace(/[,;:!?…»)”"]+$/,'');
  if(ABBRV[core])s=s.replace(core,ABBRV[core]);
  return s.replace(/[’‘ʼ`´]/g,"'")
    .replace(/([€$£])(\d[\d.,]*)/g,(_,c,n)=>n+({'€':' euros','$':' dollars','£':' livres'})[c])
    .replace(/€/g,' euros').replace(/\$/g,' dollars').replace(/%/g,' pour cent').replace(/&/g,' et ')
    .replace(/\bn°/gi,'numéro ').replace(/[–—―]/g,',').replace(/[*#~|<>{}\[\]\\_^]/g,'').replace(/^[-•·]+$/,'');
}
// Mots grammaticaux faibles : on ne coupe jamais juste après (préserve liaisons et groupes article + nom)
const WEAK=/^(?:le|la|les|l'|un|une|des|du|de|d'|à|au|aux|en|et|ou|ne|n'|je|j'|tu|il|elle|on|nous|vous|ils|elles|se|s'|me|m'|te|t'|ce|c'|cet|cette|ces|mon|ma|mes|ton|ta|tes|son|sa|ses|nos|vos|leur|leurs|dans|sur|par|pour|sans|sous|avec|que|qu'|qui|mais|donc|car|ni|y|très|plus|si)$/i;
const rate=()=>+$('#rate').value,pitch=()=>+$('#pitch').value;
function restartIfPlaying(){if(state==='playing')play(cur)}
$('#voice').onchange=e=>{chosen=e.target.value==='auto'?'':(voices[+e.target.value]||{}).voiceURI||'';showVoice();restartIfPlaying()};
$('#rate').oninput=e=>{$('#rv').textContent=(+e.target.value).toFixed(1)+'×'};
$('#pitch').oninput=e=>{$('#pv').textContent=(+e.target.value).toFixed(1)};
$('#rate').onchange=restartIfPlaying;$('#pitch').onchange=restartIfPlaying;

/* ---------- Parsing & rendering ---------- */
function parse(text){
  W=[];SE=[];PE=[];SI=[];SS=[];spans=[];
  const rd=$('#reader');rd.innerHTML='';const frag=document.createDocumentFragment();
  const paras=normText(text).split(/\n\s*\n/).map(p=>p.replace(/\s+/g,' ').trim()).filter(Boolean);
  let s=0;SS.push(0);
  paras.forEach(p=>{
    const el=document.createElement('p');const ws=[];let pend='';
    // « » ! ? ; : . , isolés sont rattachés au mot voisin (espace insécable conservé à l’affichage)
    p.split(' ').forEach(t=>{if(/^[«(\[“]$/.test(t)){pend=t;return}
      t=pend+(pend==='«'?'\u00A0':'')+t;pend='';
      if(ws.length&&/^[!?;:.,…»”)\]]+$/.test(t))ws[ws.length-1]+=(/^[!?;:»]/.test(t)?'\u00A0':'')+t;else if(ws.length&&mergeNum(ws[ws.length-1],t))ws[ws.length-1]+='\u00A0'+t;else ws.push(t)});
    if(pend)ws.push(pend);
    if(!ws.length)return;
    ws.forEach((w,k)=>{
      const i=W.length;W.push(w);
      const end=/[.!?…:;]["»”’)\]]*$/.test(w)&&!ABBR.test(w)&&!/^\d+\.$/.test(w);
      SE.push(end);PE.push(k===ws.length-1);SI.push(s);
      if(end||k===ws.length-1){s++;SS.push(i+1)}
      const sp=document.createElement('span');sp.dataset.i=i;sp.textContent=w;spans.push(sp);
      el.appendChild(sp);if(k<ws.length-1)el.appendChild(document.createTextNode(' '));
    });
    frag.appendChild(el);
  });
  SS=[...new Set(SS)].filter(i=>i<W.length);
  rd.appendChild(frag);
  $('#scrub').max=Math.max(0,W.length-1);$('#scrub').disabled=!W.length;
  $('#info').textContent=`${W.length.toLocaleString('fr-FR')} mots`;
}
function sentStart(i){let lo=0,hi=SS.length-1;while(lo<hi){const m=(lo+hi+1)>>1;SS[m]<=i?lo=m:hi=m-1}return lo}

/* ---------- Highlight ---------- */
let last=-1,lastScroll=0;
function setCur(i,scroll=true){
  i=Math.max(0,Math.min(W.length-1,i));cur=i;
  if(last>=0&&spans[last])spans[last].classList.remove('cur');
  const s=spans[i];if(s){s.classList.add('cur');last=i;
    if(scroll){const r=$('#reader'),a=s.getBoundingClientRect(),b=r.getBoundingClientRect();
      if(a.top<b.top+40||a.bottom>b.bottom-60){const t=r.scrollTop+(a.top-b.top)-b.height/3;r.scrollTo({top:t,behavior:'smooth'})}}}
  $('#scrub').value=i;$('#pos').textContent=W.length?Math.round(i/Math.max(1,W.length-1)*100)+' %':'0 %';
}

/* ---------- Playback engine (chunked) ---------- */
function setState(s){state=s;$('#bPlay').textContent=s==='playing'?'⏸':'▶';
  $('#status').textContent={idle:'Prêt',playing:'Lecture…',paused:'En pause'}[s]}
function play(i){
  if(!W.length)return toast('Aucun texte à lire.');
  if(!synth)return toast('Synthèse vocale non supportée par ce navigateur.');
  if(!voice())loadVoices();
  if(!voice()){showVoice();window.scrollTo({top:0,behavior:'smooth'});return toast('Aucune voix française : lecture bloquée pour éviter une prononciation anglaise.')}
  pid++;clr();synth.cancel();setState('playing');setCur(i);
  const id=pid;later(()=>{if(id===pid)chunk(i,id)},60);
}
function chunk(i,id){
  if(id!==pid)return;
  if(i>=W.length)return finish();
  let j=i,len=0;
  while(j<W.length){len+=W[j].length+1;
    if(PE[j]||(SE[j]&&len>=60)||len>=250)break;j++}
  j=Math.min(j,W.length-1);
  if(!PE[j]&&!SE[j]){ // coupure forcée : limite de proposition si possible, jamais après un mot faible
    let b=j;while(b>i+3&&!/[,;:)»–—]$/.test(W[b]))b--;
    if(/[,;:)»–—]$/.test(W[b]))j=b;else while(j>i&&WEAK.test(W[j]))j--;
  }
  const offs=[];let txt='';
  for(let k=i;k<=j;k++){offs.push(txt.length);txt+=speakFr(W[k],W[k-1]||'')+' '}
  txt=txt.trim();
  if(!/[.!?…:;,»)]$/.test(txt))txt+=PE[j]?'.':','; // intonation descendante en fin de paragraphe, continuative sinon
  const v=voice();
  if(!v){stop();showVoice();return toast('Aucune voix française : lecture arrêtée.')}
  const u=new SpeechSynthesisUtterance(txt);
  applyProf(u);
  let seen=false,k=0;
  u.onstart=()=>{if(id!==pid)return;setCur(i);
    later(()=>{ // fallback si aucun événement de limite de mot
      if(seen||id!==pid)return;
      const tick=()=>{if(seen||id!==pid||i+k>=j)return;k++;setCur(i+k);
        later(tick,Math.max(120,(60000/(170*rate()))*(0.55+W[i+k].length/9)))};
      later(tick,Math.max(120,(60000/(170*rate()))*(0.55+W[i].length/9)));
    },900)};
  u.onboundary=e=>{if(id!==pid||(e.name&&e.name!=='word'))return;seen=true;
    let a=0;for(let q=offs.length-1;q>=0;q--){if(offs[q]<=e.charIndex){a=q;break}}
    setCur(i+a)};
  u.onend=()=>{if(id!==pid)return;
    if(j+1>=W.length)return finish();
    later(()=>chunk(j+1,id),PE[j]?420:SE[j]?150:0)};
  u.onerror=e=>{if(id!==pid||/interrupted|canceled/.test(e.error))return;
    toast('Erreur vocale : '+e.error);later(()=>chunk(j+1,id),200)};
  synth.speak(u);
}
function finish(){pid++;clr();setState('idle');setCur(0);toast('Lecture terminée')}
function pause(){pid++;clr();synth.cancel();setState('paused')} // reprise fiable (Safari/Android)
function stop(){pid++;clr();synth&&synth.cancel();setState('idle');setCur(0)}
function seek(i){i=Math.max(0,Math.min(W.length-1,i));state==='playing'?play(i):setCur(i)}

$('#bPlay').onclick=()=>state==='playing'?pause():play(cur);
$('#bStop').onclick=stop;
$('#bB10').onclick=()=>seek(cur-10);
$('#bF10').onclick=()=>seek(cur+10);
$('#bSN').onclick=()=>{const s=sentStart(cur);seek(SS[s+1]??W.length-1)};
$('#bSP').onclick=()=>{const s=sentStart(cur);seek(cur-SS[s]>3?SS[s]:(SS[s-1]??0))};
$('#scrub').oninput=e=>setCur(+e.target.value);
$('#scrub').onchange=e=>seek(+e.target.value);
$('#reader').onclick=e=>{const s=e.target.closest('span[data-i]');if(s)play(+s.dataset.i)};
document.addEventListener('keydown',e=>{if(e.target.matches('textarea,select'))return;
  if(e.code==='Space'){e.preventDefault();$('#bPlay').click()}
  if(e.code==='ArrowRight')seek(cur+10);if(e.code==='ArrowLeft')seek(cur-10)});

/* Onglet masqué / retour : reprise si la synthèse a été coupée */
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&state==='playing'&&!synth.speaking&&!synth.pending)play(cur)});
addEventListener('beforeunload',()=>synth&&synth.cancel());

/* ---------- Editor / Reader ---------- */
function openReader(){
  const t=$('#ta').value.trim();if(!t)return toast('Saisissez ou importez un texte.');
  stop();parse(t);$('#edit').classList.add('hide');$('#rd').classList.remove('hide');setCur(0,false);$('#reader').scrollTop=0}
$('#load').onclick=openReader;
$('#focus').onclick=()=>document.body.classList.toggle('focus');
$('#back').onclick=()=>{stop();document.body.classList.remove('focus');$('#rd').classList.add('hide');$('#edit').classList.remove('hide')};
$('#clear').onclick=()=>{stop();$('#ta').value='';W=[];stats();$('#scrub').max=0;$('#scrub').disabled=true;$('#ta').focus()};
$('#ta').oninput=stats;stats();

/* ---------- PDF ---------- */
const spin=(on,t)=>{$('#spin').classList.toggle('hide',!on);if(t)$('#spinTx').textContent=t};
$('#pdf').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  if(typeof pdfjsLib==='undefined')return toast('PDF.js n’a pas pu être chargé.');
  pdfjsLib.GlobalWorkerOptions.workerSrc='lib/pdf.worker.min.js';
  stop();spin(true,'Ouverture du PDF…');
  try{
    const pdf=await pdfjsLib.getDocument({data:await f.arrayBuffer()}).promise;
    let out='';
    for(let p=1;p<=pdf.numPages;p++){
      spin(true,`Extraction : page ${p} / ${pdf.numPages}`);
      const tc=await (await pdf.getPage(p)).getTextContent();
      out+=pageText(tc.items)+'\n\n';
      if(p%5===0)await new Promise(r=>setTimeout(r));
    }
    out=out.replace(/\n{3,}/g,'\n\n').trim();
    if(!out)throw new Error('Aucun texte trouvé (PDF scanné ?)');
    $('#ta').value=out;stats();openReader();toast(`${pdf.numPages} page(s) importée(s)`);
  }catch(err){toast('Erreur PDF : '+err.message)}
  spin(false);
};
function pageText(items){
  // regroupe en lignes via la coordonnée Y, puis en paragraphes via l’interligne
  const lines=[];let y=null,line='',h=0;
  for(const it of items){
    if(!it.str&&!it.hasEOL)continue;
    const ty=it.transform[5];h=Math.max(h,it.height||10);
    if(y!==null&&Math.abs(ty-y)>2){lines.push({t:line.trim(),y,h});line=''}
    line+=it.str;y=ty;
  }
  if(line.trim())lines.push({t:line.trim(),y,h});
  const gaps=lines.slice(1).map((l,i)=>Math.abs(lines[i].y-l.y)).sort((a,b)=>a-b);
  const norm=gaps.length?gaps[gaps.length>>1]:12;
  let res='';
  lines.forEach((l,i)=>{
    if(!l.t)return;
    if(i===0){res=l.t;return}
    const gap=Math.abs(lines[i-1].y-l.y);
    if(gap>norm*1.45)res+='\n\n'+l.t;
    else if(/[a-zà-ÿ]-$/.test(res)&&/^[a-zà-ÿ]/.test(l.t))res=res.slice(0,-1)+l.t; // césure
    else res+=' '+l.t;
  });
  return res;
}

/* ===== PWA : réglages mémorisés, installation, hors ligne ===== */
const store={get(k,d=''){try{const v=localStorage.getItem(k);return v===null?d:v}catch(e){return d}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
(function restore(){
  const r=store.get('rate'),p=store.get('pitch'),g=store.get('gender'),t=store.get('theme'),tx=store.get('text');
  if(r){$('#rate').value=r;$('#rv').textContent=(+r).toFixed(1)+'×'}
  if(p){$('#pitch').value=p;$('#pv').textContent=(+p).toFixed(1)}
  if(g==='m'||g==='f'){gender=g;showVoice()}
  if(t)document.documentElement.dataset.theme=t;
  if(tx){$('#ta').value=tx;stats()}
})();
$('#rate').addEventListener('change',e=>store.set('rate',e.target.value));
$('#pitch').addEventListener('change',e=>store.set('pitch',e.target.value));
$('#gF').addEventListener('click',()=>store.set('gender',gender));
$('#gM').addEventListener('click',()=>store.set('gender',gender));
$('#theme').addEventListener('click',()=>store.set('theme',document.documentElement.dataset.theme));
$('#ta').addEventListener('input',e=>store.set('text',e.target.value));
$('#clear').addEventListener('click',()=>store.set('text',''));

// Écran allumé pendant la lecture (évite que la mise en veille coupe la voix)
let wl=null;
async function keepAwake(on){try{
  if(on&&'wakeLock' in navigator&&!wl){wl=await navigator.wakeLock.request('screen');wl.addEventListener('release',()=>{wl=null})}
  else if(!on&&wl){await wl.release();wl=null}}catch(e){}}
const _setState=setState;setState=function(s){_setState(s);keepAwake(s==='playing')};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state==='playing')keepAwake(true)});

// Installation
let dip=null;const inst=$('#install');
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();dip=e;inst.classList.remove('hide')});
addEventListener('appinstalled',()=>{dip=null;inst.classList.add('hide');toast('Application installée')});
if(/iphone|ipad|ipod/i.test(navigator.userAgent)&&!standalone())inst.classList.remove('hide');
inst.onclick=async()=>{if(dip){dip.prompt();await dip.userChoice;dip=null;inst.classList.add('hide')}else toast('Safari : Partager › Sur l’écran d’accueil')};

// Hors ligne
const net=()=>$('#net').classList.toggle('hide',navigator.onLine);
addEventListener('online',()=>{net();loadVoices()});
addEventListener('offline',()=>{net();loadVoices();toast('Hors ligne : seules les voix locales (non « en ligne ») fonctionnent.')});
net();

// Service worker (nécessite https ou localhost ; sans effet en ouverture directe file://)
if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))
  addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
