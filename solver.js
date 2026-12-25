/* 3-Card-Blind-Rechner
   1. parseCard: übersetzt Kartentext in ein Regelmodell. Was nicht vollständig verstanden wird, landet in card.bad.
   2. step: liefert zu einem Spielstand, wer entscheidet und welche Folgestände möglich sind.
   3. solve: baut alle erreichbaren Stände auf und rechnet rückwärts, wer den Sieg erzwingen kann.
      Kann es niemand, ist das Spiel unentschieden.
   Vereinfachungen: Wer etwas wirkt, gibt danach die Priorität ab. Leben sind bei 40 gedeckelt. */
(function(root){
'use strict';
const NUM={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,x:NaN};
const num=s=>s in NUM?NUM[s]:/^\d+$/.test(s)?+s:NaN;
const COL={white:'W',blue:'U',black:'B',red:'R',green:'G'};
const BASIC={plains:'W',island:'U',swamp:'B',mountain:'R',forest:'G'};
const KW=['flying','reach','first strike','double strike','deathtouch','lifelink','trample','vigilance','haste','defender','hexproof','shroud','indestructible','menace','flash','fear','intimidate','shadow'];
const N='(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d+)';
let defs=[];
const addDef=d=>{const k=JSON.stringify(d);let i=defs.findIndex(x=>x._k===k);if(i<0){Object.defineProperty(d,'_k',{value:k});defs.push(d);i=defs.length-1}return i};

// ---- Kosten ----
function parseCost(s){ // Liste möglicher Kosten {g,c:'WUB..',life} oder null
 let alts=[{g:0,c:'',life:0}];
 for(const m of (s||'').matchAll(/\{([^}]+)\}/g)){
  const y=m[1].toUpperCase();let o;
  if(/^\d+$/.test(y))o=[a=>({...a,g:a.g+ +y})];
  else if(/^[WUBRGC]$/.test(y))o=[a=>({...a,c:a.c+y})];
  else if(/^[WUBRG]\/P$/.test(y))o=[a=>({...a,c:a.c+y[0]}),a=>({...a,life:a.life+2})];
  else if(/^[WUBRGC]\/[WUBRG]$/.test(y))o=[a=>({...a,c:a.c+y[0]}),a=>({...a,c:a.c+y[2]})];
  else if(/^2\/[WUBRG]$/.test(y))o=[a=>({...a,g:a.g+2}),a=>({...a,c:a.c+y[2]})];
  else return null;
  alts=alts.flatMap(a=>o.map(f=>f(a)))}
 const seen=new Set();
 return alts.map(a=>({...a,c:[...a.c].sort().join('')})).filter(a=>{const k=a.g+a.c+a.life;return !seen.has(k)&&seen.add(k)})}

// ---- Ziele ----
function parseFilter(s){ // "nonblack creature an opponent controls"
 const f={ty:[],not:[],col:'',ncol:''};let m;s=s.trim();
 const cut=(re,fn)=>{if(m=s.match(re)){s=s.replace(re,' ').replace(/\s+/g,' ').trim();fn(m)}};
 cut(/ (an opponent controls|you don't control|your opponents control|that player controls)$/,()=>f.who='opp');
 cut(/ you control$/,()=>f.who='you');
 cut(/ with flying$/,()=>f.kw='flying');cut(/ without flying$/,()=>f.nkw='flying');
 cut(/ with (power|toughness|mana value) (\d+) or (less|greater)$/,m=>f.cmp=[m[1],+m[2],m[3]]);
 if(!s)return null;
 for(const w of s.replace(/, (and\/or |or |and )?/g,' ').replace(/ (or|and\/or) /g,' ').split(' ')){
  const l=w.toLowerCase().replace(/s$/,'');
  if(['creature','artifact','enchantment','land','planeswalker'].includes(l))f.ty.push(l);
  else if(l==='permanent'||l==='card'||l==='spell')f.any=1;
  else if(['instant','sorcery','sorcerie'].includes(l))f.ty.push(l==='instant'?'instant':'sorcery');
  else if(COL[l])f.col+=COL[l];
  else if(/^non-?/.test(l)){const r=l.replace(/^non-?/,'');if(COL[r])f.ncol+=COL[r];else if(['creature','artifact','enchantment','land','planeswalker','basic','token'].includes(r))f.not.push(r);else return null}
  else if(['tapped','untapped','attacking','blocking','basic','legendary'].includes(l))(f.st=f.st||[]).push(l);
  else if(l==='other'||l==='another')f.oth=1;
  else if(/^[A-Z]/.test(w)&&!f.sub)f.sub=l;
  else return null}
 if(!f.ty.length&&!f.any&&!f.sub)return null;
 return f}
function parseTarget(s){
 s=s.trim();let opt=0;
 if(/^up to one /.test(s)){opt=1;s=s.replace(/^up to one (other )?/,(_,o)=>o?'another ':'').replace(/^another target/,'another target')}
 const oth=/^another /.test(s);if(oth)s=s.replace(/^another /,'');
 const w=o=>({...o,...(opt?{opt}:{})});
 if(s==='any target')return w({z:'any'});
 if(s==='~')return{z:'self'};
 if(/^(target opponent|target opponent or planeswalker)$/.test(s))return w({z:'pl',who:'opp',...(/walker/.test(s)?{pw:1}:{})});
 if(/^(target player|target player or planeswalker)$/.test(s))return w({z:'pl',...(/pl.*wal/.test(s)?{pw:1}:{})});
 if(/^(each opponent|that player|each player|you)$/.test(s))return{z:s==='each player'?'both':s==='you'?'me':'op'};
 let m=s.match(/^target (.+)$/);if(!m)return null;
 s=m[1];
 if(m=s.match(/^(.*?)\s*spell$/)){const f=m[1]?parseFilter(m[1]+' spell'):{ty:[],not:[],col:'',ncol:'',any:1};return f&&w({z:'st',f})}
 if(m=s.match(/^(.*?)\s*card from your graveyard$/)){const f=m[1]?parseFilter(m[1]):{ty:[],not:[],col:'',ncol:'',any:1};return f&&w({z:'gy',f})}
 if(/card|graveyard/.test(s))return null;
 const f=parseFilter(s);if(!f)return null;if(oth)f.oth=1;return w({z:'pm',f})}

// ---- Wirkungen ----
const NOOP=/^(draw (a|two|three|four|five|\d+) cards?|you draw (a|two|three|four|\d+) cards?|target player draws (a|two|three|\d+) cards?|scry \d+|surveil \d+|(they|it) can't be regenerated|~ can't be regenerated|you may search your library .*|search your library .*|then shuffle|shuffle|(its|that .*) controller may search .*library .*|look at the top .* of your library.*|put (them|it) back in any order|put (up to one|one|two|the rest|them|any number)( of them| cards?)? .*your library.*|mill .*|target player mills .*|exile the top .*of your library.*|investigate_)$/;
function parseEffect(s,c){ // Ein Satz -> Liste von Wirkungen, oder null
 s=s.trim().replace(/\.$/,'').replace(/^(then|and) /,'');let m,t;
 const low=s.charAt(0).toLowerCase()+s.slice(1);s=low;
 if(NOOP.test(s))return[];
 if(m=s.match(/^you may (.+)$/)){const e=parseEffect(m[1],c);return e&&e.length?[{o:'may',e}]:e}
 const T=x=>(t=parseTarget(x));
 if((m=s.match(new RegExp('^(?:~|it) deals '+N+' damage to (.+?)(?: and '+N+' damage to you)?$')))&&T(m[2]))return[{o:'dmg',n:num(m[1]),t},...(m[3]?[{o:'dmg',n:num(m[3]),t:{z:'me'}}]:[])];
 if((m=s.match(new RegExp('^(?:~|it) deals '+N+' damage to each creature( without flying)?( and each player)?$'))))return[{o:'sweep',n:num(m[1]),nf:!!m[2]},...(m[3]?[{o:'dmg',n:num(m[1]),t:{z:'both'}}]:[])];
 if(s.toLowerCase()==='if x is greater than or equal to the number of cards in your library, you win the game'||s==='you win the game')return[{o:'win'}]; // Die Bibliothek ist immer leer
 if(s==='destroy all creatures')return[{o:'wrath',f:{ty:['creature'],not:[],col:'',ncol:''}}];
 if((m=s.match(/^destroy all (.+)$/))&&(t=parseFilter(m[1])))return[{o:'wrath',f:t}];
 if((m=s.match(/^(destroy|exile) (.+)$/))&&T(m[2])&&['pm','self'].includes(t.z))return[{o:m[1]==='destroy'?'kill':'exile',t}];
 if(m=s.match(/^its controller (?:gains life equal to its (power|toughness)|loses (\d+) life|gains (\d+) life)$/))return[{o:'ctl',s:m[1]||'',n:m[2]?-m[2]:+(m[3]||0)}];
 if((m=s.match(/^return (.+) to (its owner's|their owner's) hand$/))&&T(m[1])&&['pm','self'].includes(t.z))return[{o:'bounce',t}];
 if((m=s.match(/^return (a|an) (.+ you control) to its owner's hand$/))&&(t=parseFilter(m[2])))return[{o:'bown',f:t}];
 if((m=s.match(/^return (.+) to your hand$/))&&T(m[1])&&t.z==='gy')return[{o:'regr',t}];
 if((m=s.match(/^return (.+) to the battlefield( tapped)?$/))&&T(m[1])&&t.z==='gy')return[{o:'rean',t,tp:!!m[2]}];
 if((m=s.match(/^counter (.+?)( unless its controller pays (\{.+\}))?$/))&&T(m[1])&&t.z==='st')return[{o:'counter',t,...(m[3]?{u:parseCost(m[3])}:{})}];
 if((m=s.match(new RegExp('^(.+?) discards? '+N+' cards?( at random)?$')))&&(t=m[1]==='you'?{z:'me'}:parseTarget(m[1]))&&t.z!=='pm')return[{o:'disc',n:num(m[2]),t}];
 if((m=s.match(/^discard (a|two|three) cards?$/)))return[{o:'disc',n:num(m[1]),t:{z:'me'}}];
 if((m=s.match(/^(.+?) discards? (?:their|your) hand$/))&&T(m[1]))return[{o:'disc',n:9,t}];
 if(s==='discard your hand')return[{o:'disc',n:9,t:{z:'me'}}];
 if((m=s.match(new RegExp('^(.+?) (gains?|loses?) '+N+' life$')))&&(t=parseTarget(m[1])))return t.z==='pm'||t.z==='self'?null:[{o:'life',n:(m[2][0]==='g'?1:-1)*num(m[3]),t}];
 if(m=s.match(new RegExp('^(gain|lose) '+N+' life$')))return[{o:'life',n:(m[1]==='gain'?1:-1)*num(m[2]),t:{z:'me'}}];
 if(m=s.match(new RegExp('^(.+?) loses '+N+' life and you gain '+N+' life$'))){t=parseTarget(m[1]);return t&&[{o:'life',n:-num(m[2]),t},{o:'life',n:num(m[3]),t:{z:'me'}}]}
 if((m=s.match(/^(.+?) sacrifices (?:a|an) (.+?)(?: of their choice)?$/))&&T(m[1])){const f=parseFilter(m[2]);return f&&[{o:'edict',t,f}]}
 if(m=s.match(/^sacrifice ~$/))return[{o:'sacme'}];
 if(m=s.match(new RegExp('^(?:you )?create '+N+' (tapped )?(\\d+)/(\\d+) ((?:white|blue|black|red|green|colorless|and| )+) (.*?)creature tokens?(?: with (.+))?$'))){
  const k=m[7]?kws(m[7]):[];if(!k)return null;
  const d=addDef({name:'Token',tok:1,ty:['creature',...(/artifact/i.test(m[6])?['artifact']:[]),...(/enchantment/i.test(m[6])?['enchantment']:[])],sub:m[6].toLowerCase(),col:Object.keys(COL).filter(x=>m[5].includes(x)).map(x=>COL[x]).join(''),p:+m[3],q:+m[4],kw:k,mv:0,mana:[],act:[],tr:[],tax:[],st:[],cost:[]});
  return[{o:'token',n:num(m[1]),d,tp:!!m[2]}]}
 if(m=s.match(/^(.+?) gets? ([+-]\d+)\/([+-]\d+)(?: and gains? (.+?))? until end of turn$/)){t=m[1]==='it'?{z:'self'}:T(m[1]);const k=m[4]?kws(m[4]):[];return t&&['pm','self'].includes(t.z)&&k?[{o:'pump',p:+m[2],q:+m[3],k,t}]:null}
 if(m=s.match(/^(.+?) gains? (.+?) until end of turn$/)){t=m[1]==='it'?{z:'self'}:T(m[1]);const k=kws(m[2]);return t&&['pm','self'].includes(t.z)&&k?[{o:'pump',p:0,q:0,k,t}]:null}
 if((m=s.match(new RegExp('^put '+N+' ([+-])1/[+-]1 counters? on (.+)$')))&&(t=m[3]==='it'?{z:'self'}:parseTarget(m[3]))&&['pm','self'].includes(t.z))return[{o:'cnt',n:(m[2]==='+'?1:-1)*num(m[1]),t}];
 if((m=s.match(/^(tap|untap) (.+)$/))&&T(m[2])&&['pm','self'].includes(t.z))return[{o:m[1],t}];
 if(m=s.match(/^add (.+)$/)){const o=manaOut(m[1]);return o&&[{o:'mana',c:o}]}
 if(m=s.match(/^(?:until end of turn, )?~ becomes an? (\d+)\/(\d+) (.*?)(?:creature)(?: with (.+?))?(?: until end of turn)?$/)){
  const all=m[4]==='all creature types',k=m[4]&&!all?kws(m[4]):[];if(!k)return null;
  return[{o:'anim',p:+m[1],q:+m[2],k,sub:all?'assembly-worker':m[3].toLowerCase(),col:Object.keys(COL).filter(x=>m[3].includes(x)).map(x=>COL[x]).join(''),art:/artifact/i.test(m[3])}]}
 if(/^it's still a land$/.test(s))return[];
 return null}
function kws(s){const o=[];for(let k of s.toLowerCase().replace(/,? and /g,', ').split(/, ?/)){k=k.trim();const m=k.match(/^protection from (white|blue|black|red|green)$/);if(m)o.push('pro'+COL[m[1]]);else if(KW.includes(k))o.push(k);else return null}return o}
function manaOut(s){ // Liste möglicher Ausgaben, z. B. ['B','G'] oder ['BG']
 s=s.trim().replace(/\.$/,'');let m;
 if(m=s.match(/^(one|two|three|four|five) mana of any (?:one )?color$/))return[...'WUBRG'].map(c=>c.repeat(num(m[1])));
 const parts=s.split(/, or |, | or /),o=[];
 for(const p of parts){if(!/^(\{[WUBRGC]\})+$/.test(p))return null;o.push(p.replace(/[{}]/g,''))}
 return o}
function parseText(s,c){ // Mehrere Sätze -> Wirkungen oder {bad}
 const out=[];
 s=s.replace(/^(target (?:opponent|player)) reveals (?:their|his or her) hand\. you choose (?:a|an) (.+?) from (?:it|among them)\. (that player discards|exile) that card/i,(_,t,f)=>`§${t.toLowerCase()}|${f.toLowerCase()}|${_.match(/exile that card$/i)?'x':'d'}§`);
 for(const q of s.replace(/(§[^§]*§)\.?/g,'$1\n').split(/(?<=\.)\s+|\n\s*/)){
  if(!q.trim()||q==='.')continue;let m,e;
  if(m=q.match(/^§(.+?)\|(.+?)\|(.)§$/)){const f=parseFilter(m[2]);if(!f)return{bad:q};out.push({o:'pick',t:parseTarget(m[1]),f,x:m[3]==='x'});continue}
  e=parseEffect(q,c);
  if(!e){const h=q.replace(/\.$/,'').split(/, then | and (?=you |target |each |create |put |draw |destroy |it |~ |lose |gain )/);if(h.length>1){const r=h.map(x=>parseEffect(x,c));if(r.every(Boolean))e=r.flat()}}
  if(!e)return{bad:q.trim()};
  out.push(...e)}
 return out}

// ---- Karte ----
function parseCard(j){
 const tl=(j.type_line||'').toLowerCase(),c={name:j.name,ty:['creature','artifact','enchantment','land','instant','sorcery','planeswalker','battle'].filter(t=>tl.includes(t)),sub:(tl.split('—')[1]||'').trim(),
  st:['basic','legendary'].filter(t=>tl.includes(t)),mv:j.cmc||0,kw:[],mana:[],act:[],tr:[],eff:null,modes:null,tax:[],bad:[]};
 const bad=x=>c.bad.push(x);
 if(j.layout&&!['normal','saga','class','leveler','mutate','prototype','case'].includes(j.layout)&&j.card_faces)bad('Doppelseitige oder geteilte Karten kann ich nicht.');
 if(c.ty.includes('battle'))bad('Battles kann ich nicht.');
 if(c.ty.includes('planeswalker')){c.loy=+j.loyalty;if(!/^\d+$/.test(j.loyalty))bad('Variable Loyalität')}
 if(/\b(aura|equipment|vehicle|saga|class)\b/.test(c.sub))bad('Auren, Ausrüstungen, Fahrzeuge und Sagas kann ich nicht.');
 const mc=j.mana_cost||'';c.cost=parseCost(mc);
 if(!c.cost){bad('Manakosten '+mc);c.cost=[]}
 c.nocast=!mc&&!c.ty.includes('land');
 c.col=(j.colors||[...'WUBRG'].filter(x=>mc.includes(x))).join('');
 if(c.ty.includes('creature')){c.p=+j.power;c.q=+j.toughness;if(!/^\d+$/.test(j.power)||!/^\d+$/.test(j.toughness))bad('Variable Stärke oder Widerstandskraft')}
 for(const b in BASIC)if(c.ty.includes('land')&&new RegExp('\\b'+b+'\\b').test(c.sub))c.mana.push({tap:1,out:[BASIC[b]]});
 const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 let tx=(j.oracle_text||'').replace(/\([^)]*\)/g,'').replace(new RegExp('(?<![\\w])'+esc(j.name)+'(?![\\w])','g'),'~');
 const sh=j.name.split(/,| the | of /)[0];if(c.st.includes('legendary')&&sh.length>2)tx=tx.replace(new RegExp('\\b'+esc(sh)+'\\b','g'),'~');
 tx=tx.replace(/\bthis (creature|land|artifact|enchantment|permanent|spell|token|card)\b/gi,'~').replace(/ enters the battlefield/g,' enters');
 const L=tx.split('\n').map(s=>s.trim()).filter(Boolean),spell=c.ty.includes('instant')||c.ty.includes('sorcery');
 const set=(e,f)=>{if(e.bad)bad(e.bad);else f(e)};
 for(let i=0;i<L.length;i++){
  const s=L[i];let m;
  const k=kws(s.replace(/\.$/,''));if(k){c.kw.push(...k);continue}
  if(/^choose one —$/i.test(s)){c.modes=[];while(L[i+1]?.startsWith('•')){i++;set(parseText(L[i].slice(1).trim(),c),e=>c.modes.push(e))}continue}
  if(/^cycling /i.test(s)){bad('Cycling');continue}
  if(/^~ enters tapped\.$/i.test(s)){c.et=1;continue}
  if(m=s.match(/^as ~ enters, you may pay (\d+) life\. if you don't, it enters tapped\.$/i)){c.shock=+m[1];continue}
  if(/^as ~ enters, choose an opponent\.$/i.test(s))continue;
  if(/^at the beginning of the chosen player's upkeep, ~ deals x damage to that player, where x is 3 minus the number of cards in their hand\.$/i.test(s)){c.tr.push({w:'oup',e:[{o:'rack'}]});continue}
  if(m=s.match(/^at the beginning of each opponent's upkeep, if that player has one or fewer cards in hand, (?:they lose (\d+) life|~ deals (\d+) damage to (?:them|that player))\.$/i)){c.tr.push({w:'oup',h:1,e:[{o:'aff',n:+(m[1]||m[2])}]});continue}
  if(m=s.match(/^([+−-]?)(\d+): (.+)$/)){set(parseText(m[3],c),e=>c.act.push({tap:0,sac:0,life:0,disc:0,cost:[{g:0,c:'',life:0}],slow:1,lo:(m[1]&&m[1]!=='+'?-1:1)*m[2],e}));continue}
  if(/^you have no maximum hand size\.$/i.test(s))continue;
  if(m=s.match(/^~ enters tapped unless you control (two or more|two or fewer|three or more) (other|basic) lands\.$/i)){c.un=[m[1].includes('fewer')?-2:NUM[m[1].split(' ')[0].toLowerCase()],m[2].toLowerCase()==='basic'];continue}
  if(m=s.match(new RegExp('^~ enters with '+N+' \\+1/\\+1 counters? on it\\.$','i'))){c.ctr=num(m[1].toLowerCase());continue}
  if(/^when you play another land, sacrifice ~\.$/i.test(s)){c.tr.push({w:'land',e:[{o:'sacme'}]});continue}
  if(m=s.match(/^as an additional cost to cast ~, (?:sacrifice (?:a|an) (.+)|(discard a card)|pay (\d+) life)\.$/i)){if(m[1]){const f=parseFilter(m[1]);if(f){c.xs=f;continue}}else if(m[2]){c.xd=1;continue}else{for(const k of c.cost)k.life+=+m[3];continue}}
  if(/^~ can't be countered\.$/i.test(s)){c.unc=1;continue}
  if(/^~ can't block\.$/i.test(s)){c.kw.push('noblock');continue}
  if(/^~ can't be blocked\.$/i.test(s)){c.kw.push('unblockable');continue}
  if(/^~ attacks each (combat|turn) if able\.$/i.test(s)){c.kw.push('must');continue}
  if(m=s.match(/^(.+) spells your opponents cast cost \{(\d+)\} more to cast\.$/i)){const f=parseFilter(m[1].toLowerCase().replace(' and ',' or ')+(/noncreature/i.test(m[1])?' spell':''));if(f){c.tax.push({f,n:+m[2]});continue}}
  if(m=s.match(/^(when|whenever|at) (.+?), (.+)$/i)){
   const w=m[2].toLowerCase(),ev=w==='~ enters'?'etb':w==='~ dies'?'die':w==='~ attacks'?'atk':w==='~ deals combat damage to a player'?'hit':w==='the beginning of your upkeep'?'up':w==='the beginning of your end step'?'end':null;
   if(ev){set(parseText(m[3],c),e=>{if(e.length)c.tr.push({w:ev,e})});continue}
   bad(s);continue}
  if(m=s.match(/^((?:[^:"]|\{[^}]*\})+): (.+)$/)){
   const a={tap:0,sac:0,life:0,disc:0,cost:[{g:0,c:'',life:0}]};let ok=1;
   for(const x of m[1].split(', ')){let y;
    if(x==='{T}')a.tap=1;else if(/^\{.+\}$/.test(x)&&!/\{Q\}/.test(x)){const q=parseCost(x);if(q)a.cost=q;else ok=0}
    else if(/^sacrifice ~$/i.test(x))a.sac=1;else if(y=x.match(/^pay (\d+) life$/i))a.life=+y[1];
    else if(/^discard a card$/i.test(x))a.disc=1;
    else if((y=x.match(/^sacrifice (?:a|an) (.+)$/i))&&(y=parseFilter(y[1])))a.sf=y;else ok=0}
   let b=m[2];
   if(/ activate only as a sorcery\.$/i.test(b)){a.slow=1;b=b.replace(/ activate only as a sorcery\.$/i,'')}
   if(!ok||/activate/i.test(b)){bad(s);continue}
   const mm=b.match(/^add ([^.]+)\.(?: ~ deals (\d+) damage to you\.)?$/i),o=mm&&manaOut(mm[1]);
   const free=a.cost.length===1&&!a.cost[0].g&&!a.cost[0].c;
   if(o&&free&&!a.disc&&!a.sf){c.mana.push({tap:a.tap,sac:a.sac,life:a.life+ +(mm[2]||0),out:o});if(!a.tap&&!a.sac)bad(s);continue}
   set(parseText(b,c),e=>{if(e.length){a.e=e;c.act.push(a)}});continue}
  if(spell){set(parseText(s,c),e=>c.eff=[...(c.eff||[]),...e]);continue}
  bad(s)}
 const all=[c.eff||[],...(c.modes||[]),...c.act.map(a=>a.e),...c.tr.map(t=>t.e)];
 for(const e of all)for(const x of e)if(Number.isNaN(x.n))bad('Variable Zahl X');
 if(spell&&c.modes&&c.eff)bad('Modi mit Zusatztext');
 return c}

// ---- Spielstand ----
// ph: 0 Versorgung, 1 Hauptphase, 2 Angreifer, 3 nach Angriff, 4 Blocker, 5 nach Blocks, 6 Erstschlag, 7 Schaden, 8 Hauptphase 2, 9 Ende
const clone=s=>({...s,L:[...s.L],H:s.H.map(x=>[...x]),G:s.G.map(x=>[...x]),B:s.B.map(x=>({...x})),st:s.st.map(x=>({...x})),pool:[...s.pool],rq:s.rq.slice(),tq:s.tq.slice()});
const start=(a,b)=>({ap:0,pr:0,ps:0,ph:1,L:[20,20],H:[a.slice().sort((x,y)=>x-y),b.slice().sort((x,y)=>x-y)],G:[[],[]],B:[],st:[],lp:0,pool:['',''],rq:[],tq:[],nx:1});
const D=p=>defs[p.d];
const base=p=>p.a>=0?defs[p.a]:D(p);
const isT=(p,t)=>D(p).ty.includes(t)||p.a>=0&&(t==='creature'||defs[p.a].art&&t==='artifact');
const pw=p=>base(p).p+p.n+p.P,tg=p=>base(p).q+p.n+p.T;
const has=(p,k)=>D(p).kw.includes(k)||p.a>=0&&defs[p.a].kw.includes(k)||(p.K&&p.K.split('|').includes(k));
const colOf=p=>p.a>=0&&defs[p.a].col?defs[p.a].col:D(p).col;
const life=(s,p,n)=>{s.L[p]=Math.min(40,s.L[p]+n)};
const HND=(s,p)=>s.H[p].sort((x,y)=>x-y),GRV=(s,p)=>s.G[p].sort((x,y)=>x-y);
function trig(s,w,p){for(const[i,t]of D(p).tr.entries())if(t.w===w&&!(t.h&&s.H[1-p.c].length>1))s.tq.push({c:p.c,d:p.d,i,id:p.i})}
function enter(s,d,c,o={}){
 if(s.B.length>=12)throw new Error('Zu viele Karten im Spiel');
 const f=defs[d],u=f.un,ln=u?s.B.filter(z=>z.c===c&&isT(z,'land')&&(!u[1]||D(z).st?.includes('basic'))).length:0;
 const p={i:s.nx++,d,c,t:o.t||f.et||u&&!(u[0]<0?ln<=-u[0]:ln>=u[0])?1:0,s:1,g:0,k:0,n:f.loy||f.ctr||0,l:0,w:0,a:-1,P:0,T:0,K:'',x:0,b:0,u:0};
 s.B.push(p);trig(s,'etb',p);return p}
function gone(s,p,to){ // to: 'G' Friedhof, 'H' Hand, 'X' Exil
 const i=s.B.findIndex(x=>x.i===p.i);if(i<0)return;const q=s.B[i];s.B.splice(i,1);
 if(to==='G'&&isT(q,'creature'))trig(s,'die',q);
 if(D(q).tok)return;
 if(to==='G'){s.G[q.c].push(q.d);GRV(s,q.c)}else if(to==='H'){s.H[q.c].push(q.d);HND(s,q.c)}}
const kill=(s,p)=>{if(!has(p,'indestructible'))gone(s,p,'G')};
function hurt(s,srcCol,srcKw,c,to,n,srcP){ // to: {p:0|1} oder Permanent
 if(n<=0)return;
 if('p' in to)life(s,to.p,-n);
 else{if([...srcCol].some(x=>has(to,'pro'+x)))return;if(D(to).loy)to.n=Math.max(0,to.n-n);if(isT(to,'creature')){to.g=Math.min(20,to.g+n);if(srcKw('deathtouch'))to.k=1}}
 if(srcKw('lifelink'))life(s,c,n)}
function okF(s,f,p,c,self){ // Permanent gegen Filter
 const cr=isT(p,'creature');
 if(f.ty.length&&!f.ty.some(t=>isT(p,t)))return false;
 if(f.not.some(t=>t==='basic'?D(p).st?.includes('basic'):t==='token'?D(p).tok:isT(p,t)))return false;
 if(f.col&&![...f.col].some(x=>colOf(p).includes(x)))return false;
 if(f.ncol&&[...f.ncol].some(x=>colOf(p).includes(x)))return false;
 if(f.sub&&!(D(p).sub+' '+(p.a>=0?defs[p.a].sub:'')).split(/[\s]+/).includes(f.sub))return false;
 if(f.sub&&!f.ty.length&&!f.any&&!cr&&!isT(p,'land'))return false;
 if(f.who==='you'&&p.c!==c||f.who==='opp'&&p.c===c)return false;
 if(f.oth&&self===p.i)return false;
 if(f.kw&&!has(p,f.kw)||f.nkw&&has(p,f.nkw))return false;
 if(f.cmp){const v=f.cmp[0]==='power'?pw(p):f.cmp[0]==='toughness'?tg(p):D(p).mv;if(f.cmp[2]==='less'?v>f.cmp[1]:v<f.cmp[1])return false}
 if(f.st){const w=f.st.filter(x=>x==='attacking'||x==='blocking');if(w.length&&!w.some(x=>x==='attacking'?p.x:p.b))return false;
  if(f.st.includes('tapped')&&!p.t||f.st.includes('untapped')&&p.t||f.st.includes('basic')&&!D(p).st?.includes('basic')||f.st.includes('legendary')&&!D(p).st?.includes('legendary'))return false}
 return true}
function okD(f,d){const c=defs[d];return!(f.ty.length&&!f.ty.some(t=>c.ty.includes(t))||f.not.some(t=>c.ty.includes(t)||t==='basic'&&c.st.includes('basic'))||f.col&&![...f.col].some(x=>c.col.includes(x))||f.ncol&&[...f.ncol].some(x=>c.col.includes(x))||f.sub&&!c.sub.split(' ').includes(f.sub)||f.cmp&&(f.cmp[0]!=='mana value'||(f.cmp[2]==='less'?c.mv>f.cmp[1]:c.mv<f.cmp[1])))}
// Zeitfenster: gleichwertige Zeitpunkte werden zusammengefasst, sonst wächst der Spielbaum unnötig
const buff=e=>e.o==='pump'&&e.p>=0&&e.q>=0||e.o==='cnt'&&e.n>0,EVA=/flying|trample|unblockable|menace|haste|shadow|fear|intimidate|pro/;
function when(s,c,es){
 if(!es.length)return s.st.length>0||s.ph===9;
 if(es.every(e=>e.o==='anim'))return !s.st.length&&(c===s.ap?s.ph===1:s.ph===3);
 if(s.st.length)return true;
 if(es.every(e=>e.o==='pump'&&buff(e)))return s.ph===5||s.ph===3&&es.some(e=>e.k.includes('first strike')||EVA.test(e.k))||s.ph===1&&es.some(e=>EVA.test(e.k));
 if(es.every(e=>e.o==='mana'))return true;
 return[1,3,5,9].includes(s.ph)}
const canT=(p,c,col)=>!has(p,'shroud')&&!(has(p,'hexproof')&&p.c!==c)&&![...col].some(x=>has(p,'pro'+x));
// Mögliche Ziele. Ziel: 'p0'/'p1' Spieler, 'b12' Permanent, 's3' Zauber, 'g5' Karte im eigenen Friedhof, '-' keines
function targets(s,t,c,col,self){
 let o=[];
 if(t.z==='any'||t.z==='pl')for(const p of[0,1])if(!(t.who==='opp'&&p===c))o.push('p'+p);
 if(t.z==='any'||t.pw)for(const p of s.B)if((isT(p,'planeswalker')||t.z==='any'&&isT(p,'creature'))&&canT(p,c,col))o.push('b'+p.i);
 if(t.z==='pm')for(const p of s.B)if(okF(s,t.f,p,c,self)&&canT(p,c,col))o.push('b'+p.i);
 if(t.z==='st')s.st.forEach(x=>{if(x.k==='s'&&okD(t.f,x.d))o.push('s'+x.i)});
 if(t.z==='gy')for(const d of new Set(s.G[c]))if(okD(t.f,d))o.push('g'+d);
 if(t.opt)o.push('-');
 return o}
const needs=t=>t&&['any','pl','pm','st','gy'].includes(t.z);
function flat(es){return es.flatMap(e=>e.o==='may'?flat(e.e):[e])}
function combos(s,es,c,col,self){ // Zielkombinationen für alle Wirkungen, null wenn nicht möglich
 let r=[[]];
 for(const e of flat(es))if(needs(e.t)){const T=targets(s,e.t,c,col,self);if(!T.length)return null;r=r.flatMap(x=>T.map(y=>[...x,y]))}
 return r}
const legal=(s,e,x,c,col,self)=>x!=='-'&&targets(s,e.t,c,col,self).includes(x);

// ---- Mana ----
function payPool(pool,cost){ // Restpools nach Zahlung
 let p=pool;for(const c of cost.c){const i=p.indexOf(c);if(i<0)return[];p=p.slice(0,i)+p.slice(i+1)}
 if(p.length<cost.g)return[];
 let r=new Set([p]);for(let i=0;i<cost.g;i++){const q=new Set();for(const x of r)for(const c of new Set(x)){const k=x.indexOf(c);q.add(x.slice(0,k)+x.slice(k+1))}r=q}
 return[...r]}
function pays(s,c,cost,extra=0){ // alle sinnvollen Arten zu zahlen -> neue Stände
 const out=new Map(),need=cost.c.length+cost.g+extra,ct={g:cost.g+extra,c:cost.c};
 if(s.L[c]<cost.life)return[];
 const src=s.B.filter(p=>p.c===c&&D(p).mana.length&&!(isT(p,'creature')&&p.s&&!has(p,'haste')&&D(p).mana.every(m=>m.tap)));
 const go=(i,used,pool)=>{
  if(payPool(pool,ct).length){
   for(let k=0;k<used.length;k++){let q=s.pool[c];used.forEach((u,j)=>{if(j!==k)q+=u.o});if(payPool([...q].sort().join(''),ct).length)return} // überflüssige Quelle
   for(const rest of payPool(pool,ct)){
    const n=clone(s);life(n,c,-cost.life);
    for(const u of used){const p=n.B.find(x=>x.i===u.i);if(u.m.life)life(n,c,-u.m.life);if(u.m.tap)p.t=1;if(u.m.sac)gone(n,p,'G')}
    n.pool[c]=rest;out.set(key(n),n)}
   return}
  if(i>=src.length)return;
  go(i+1,used,pool);
  for(const m of D(src[i]).mana){if(m.tap&&src[i].t)continue;for(const o of m.out)go(i+1,[...used,{i:src[i].i,m,o}],[...pool+o].sort().join(''))}};
 go(0,[],s.pool[c]);
 void need;return[...out.values()]}

// ---- Aktionen ----
function actions(s,c){
 const out=[],opp=1-c,slow=c===s.ap&&(s.ph===1||s.ph===8)&&!s.st.length;
 const push=(n,it)=>{it.i=n.nx++;n.st.push(it);n.pr=opp;n.ps=1;out.push(n)};
 const seen=new Set();
 for(const d of s.H[c]){
  if(seen.has(d))continue;seen.add(d);const k=defs[d];
  const drop=n=>{n.H[c].splice(n.H[c].indexOf(d),1);return n};
  if(k.ty.includes('land')){
   if(slow&&!s.lp){
    const n=drop(clone(s));n.lp=1;n.pr=c;n.ps=0;for(const z of n.B)if(z.c===c)trig(n,'land',z);const p=enter(n,d,c);
    if(k.shock){p.t=1;if(n.L[c]>=k.shock){const q=clone(n);q.B.find(x=>x.i===p.i).t=0;life(q,c,-k.shock);out.push(q)}}
    out.push(n)}
   continue}
  if(k.nocast)continue;
  if(!slow&&!k.ty.includes('instant')&&!k.kw.includes('flash'))continue;
  let tax=0;for(const p of s.B)if(p.c===opp)for(const t of D(p).tax)if(okD(t.f,d))tax+=t.n;
  for(const[mi,es]of(k.modes||[k.eff||[]]).entries()){
   if(k.ty.includes('instant')&&!when(s,c,es))continue;
   const cs=combos(s,es,c,k.col,-1);if(!cs)continue;
   let pre=[drop(clone(s))];
   if(k.xd)pre=pre.flatMap(n=>[...new Set(n.H[c])].map(z=>{const q=clone(n);q.H[c].splice(q.H[c].indexOf(z),1);q.G[c].push(z);GRV(q,c);return q}));
   if(k.xs)pre=pre.flatMap(n=>n.B.filter(z=>z.c===c&&okF(n,k.xs,z,c,-1)).map(z=>{const q=clone(n);gone(q,z,'G');return q}));
   for(const n1 of pre)for(const co of k.cost)for(const n0 of pays(n1,c,co,tax))for(const x of cs){
    if(x.some(t=>t[0]==='b'&&!n0.B.some(p=>'b'+p.i===t)))continue;
    push(clone(n0),{k:'s',d,c,m:mi,x})}}}
 for(const p of s.B){
  if(p.c!==c)continue;const k=D(p);
  k.act.forEach((a,ai)=>{
   if(a.slow&&!slow||a.tap&&(p.t||isT(p,'creature')&&p.s&&!has(p,'haste')))return;
   if(a.lo!==undefined&&(p.l||p.n+a.lo<0))return;
   if(s.L[c]<a.life||a.disc&&!s.H[c].length)return;
   if(!a.slow&&!when(s,c,a.e))return;
   if(a.e.length===1&&a.e[0].o==='anim'&&(p.a>=0||s.st.some(x=>x.k==='a'&&x.id===p.i&&x.a===ai)))return; // zweimal beleben bringt nichts
   const cs=combos(s,a.e,c,colOf(p),p.i);if(!cs)return;
   let pre=[clone(s)];
   if(a.disc)pre=pre.flatMap(n=>[...new Set(n.H[c])].map(d=>{const q=clone(n);q.H[c].splice(q.H[c].indexOf(d),1);q.G[c].push(d);GRV(q,c);return q}));
   if(a.sf)pre=pre.flatMap(n=>n.B.filter(z=>z.c===c&&okF(n,a.sf,z,c,p.i)).map(z=>{const q=clone(n);gone(q,z,'G');return q}));
   for(const n1 of pre){
    const me=n1.B.find(z=>z.i===p.i);if(!me&&(a.tap||a.sac))continue;
    if(a.lo!==undefined){me.l=1;me.n=Math.min(15,me.n+a.lo)}if(a.tap)me.t=1;if(a.life)life(n1,c,-a.life);if(a.sac)gone(n1,me,'G');
    for(const co of a.cost)for(const n2 of pays(n1,c,co))for(const x of cs)push(clone(n2),{k:'a',d:p.d,c,a:ai,x,id:p.i})}})}
 return out}

// ---- Wirkung ausführen: liefert {p,next} bei Wahl, sonst null (s wurde verändert) ----
function run(s,q){
 const{e,c,x,id,col,d}=q,me=s.B.find(p=>p.i===id),opp=1-c;
 const sk=k=>me?has(me,k):defs[d].kw.includes(k);
 const pls=t=>t.z==='me'?[c]:t.z==='op'?[opp]:t.z==='both'?[s.ap,1-s.ap]:x&&x[0]==='p'?[+x[1]]:[];
 const pm=()=>e.t.z==='self'?me:x&&x[0]==='b'?s.B.find(p=>p.i===+x.slice(1)):null;
 const fork=(p,l)=>({p,next:l.map(f=>{const n=clone(s);f(n);return n})});
 const choose=(pl,n,f,to)=>{ // Spieler pl wählt n Handkarten
  const o=[...new Set(s.H[pl])].filter(z=>okD(f,z));if(!o.length||n<=0)return null;
  if(n>=s.H[pl].length&&f.any){s.G[pl].push(...s.H[pl]);s.H[pl]=[];GRV(s,pl);return null}
  return o.map(z=>st=>{st.H[pl].splice(st.H[pl].indexOf(z),1);if(to!=='X'){st.G[pl].push(z);GRV(st,pl)}if(n>1)st.rq.unshift({...q,e:{o:'disc',n:n-1,t:{z:pl===c?'me':'op'}}})})};
 const ANY={ty:[],not:[],col:'',ncol:'',any:1};let p;
 switch(e.o){
 case'may':{const y=n=>n.rq.unshift(...assign(e.e,q)),r=fork(c,[y,()=>{}]);return r}
 case'dmg':{const t=e.t;if(['me','op','both'].includes(t.z)||x&&x[0]==='p')for(const z of pls(t))hurt(s,col,sk,c,{p:z},e.n);else if(p=pm())hurt(s,col,sk,c,p,e.n);return null}
 case'sweep':for(const z of s.B)if(isT(z,'creature')&&!(e.nf&&has(z,'flying')))hurt(s,col,sk,c,z,e.n);return null;
 case'wrath':for(const z of s.B.slice())if(okF(s,e.f,z,c,-1))kill(s,z);return null;
 case'kill':if(p=pm()){s.li={c:p.c,p:pw(p),q:isT(p,'creature')?tg(p):0};kill(s,p)}return null;
 case'exile':if(p=pm()){s.li={c:p.c,p:pw(p),q:isT(p,'creature')?tg(p):0};gone(s,p,'X')}return null;
 case'ctl':if(s.li)life(s,s.li.c,e.s==='power'?Math.max(0,s.li.p):e.s==='toughness'?Math.max(0,s.li.q):e.n);return null;
 case'bounce':if(p=pm())gone(s,p,'H');return null;
 case'bown':{const o=s.B.filter(z=>okF(s,e.f,z,c,id));return o.length?fork(c,o.map(z=>n=>gone(n,z,'H'))):null}
 case'regr':case'rean':{const z=+x.slice(1),i=s.G[c].indexOf(z);if(i>=0){s.G[c].splice(i,1);if(e.o==='regr'){s.H[c].push(z);HND(s,c)}else enter(s,z,c,{t:e.tp})}return null}
 case'counter':{const i=s.st.findIndex(z=>'s'+z.i===x);if(i<0||defs[s.st[i].d].unc)return null;const o=s.st[i].c;
  const no=n=>{const[z]=n.st.splice(i,1);n.G[z.c].push(z.d);GRV(n,z.c)};
  if(!e.u){no(s);return null}
  const pay=e.u.flatMap(k=>pays(s,o,k)),n=clone(s);no(n);return{p:o,next:[n,...pay]}}
 case'disc':for(const z of pls(e.t)){if(e.t.z==='both'){s.rq.unshift({...q,e:{...e,t:{z:'me'}}},{...q,e:{...e,t:{z:'op'}}});return null}const o=choose(z,e.n,ANY);if(o)return fork(z,o)}return null;
 case'pick':{const z=pls(e.t)[0];const o=[...new Set(s.H[z])].filter(k=>okD(e.f,k));return o.length?fork(c,o.map(k=>n=>{n.H[z].splice(n.H[z].indexOf(k),1);if(!e.x){n.G[z].push(k);GRV(n,z)}})):null}
 case'life':for(const z of pls(e.t))life(s,z,e.n);return null;
 case'edict':{if(e.t.z==='both'){s.rq.unshift({...q,e:{...e,t:{z:'me'}}},{...q,e:{...e,t:{z:'op'}}});return null}
  const z=pls(e.t)[0],o=s.B.filter(k=>k.c===z&&okF(s,e.f,k,c,-1));return o.length?fork(z,o.map(k=>n=>gone(n,k,'G'))):null}
 case'sacme':if(me)gone(s,me,'G');return null;
 case'token':for(let i=0;i<e.n;i++)enter(s,e.d,c,{t:e.tp});return null;
 case'pump':if((p=pm())&&isT(p,'creature')){p.P=Math.min(40,p.P+e.p);p.T+=e.q;if(e.k.length)p.K=[...new Set([...(p.K?p.K.split('|'):[]),...e.k])].sort().join('|')}return null;
 case'cnt':if(p=pm())p.n=Math.min(20,p.n+e.n);return null;
 case'tap':if(p=pm())p.t=1;return null;
 case'untap':if(p=pm())p.t=0;return null;
 case'mana':return e.c.length>1?fork(c,e.c.map(o=>n=>{n.pool[c]=[...n.pool[c]+o].sort().join('')})):(s.pool[c]=[...s.pool[c]+e.c[0]].sort().join(''),null);
 case'anim':if(me)me.a=e.d;return null;
 case'win':life(s,opp,-999);return null;
 case'rack':hurt(s,col,sk,c,{p:opp},3-s.H[opp].length);return null;
 case'aff':if(s.H[opp].length<=1)life(s,opp,-e.n);return null}
 throw new Error('Unbekannte Wirkung '+e.o)}
function assign(es,q){ // Ziele der Reihe nach auf Wirkungen verteilen
 const xs=q.xs?q.xs.slice():[];return es.map(e=>{const k=flat([e]).filter(z=>needs(z.t)).length,mine=xs.splice(0,k);return{...q,e,x:e.o==='may'?undefined:mine[0],xs:e.o==='may'?mine:undefined}})}
function resolve(s,it){
 const k=defs[it.d];let es,id=it.id??-1;
 if(it.k==='s'){es=k.modes?k.modes[it.m]:k.eff||[]}else if(it.k==='a')es=k.act[it.a].e;else es=k.tr[it.a].e;
 const src=s.B.find(p=>p.i===id),col=src?colOf(src):k.col;
 const tl=flat(es).filter(e=>needs(e.t)),ok=tl.map((e,i)=>legal(s,e,it.x[i],it.c,col,id));
 const perm=it.k==='s'&&!k.ty.includes('instant')&&!k.ty.includes('sorcery');
 s.li=null;
 if(perm){enter(s,it.d,it.c);return}
 if(it.k==='s'){s.G[it.c].push(it.d);GRV(s,it.c)}
 if(tl.length&&!ok.some(Boolean)&&!it.x.includes('-'))return;
 const xs=it.x.map((v,i)=>ok[i]?v:'-');
 s.rq.push(...assign(es,{c:it.c,id,col,d:it.d,xs}).filter(q=>!(needs(q.e.t)&&q.x==='-')))}

// ---- Kampf ----
const canAtk=(s,p)=>p.c===s.ap&&isT(p,'creature')&&!p.t&&(!p.s||has(p,'haste'))&&!has(p,'defender');
function canBlk(b,a){
 if(!isT(b,'creature')||b.t||has(b,'noblock')||has(a,'unblockable'))return false;
 if(has(a,'flying')&&!has(b,'flying')&&!has(b,'reach'))return false;
 if(has(a,'shadow')!==has(b,'shadow'))return false;
 if(has(a,'fear')&&!isT(b,'artifact')&&!colOf(b).includes('B'))return false;
 if(has(a,'intimidate')&&!isT(b,'artifact')&&![...colOf(b)].some(c=>colOf(a).includes(c)))return false;
 return![...colOf(b)].some(c=>has(a,'pro'+c))}
const perms=l=>l.length<2?[l]:l.flatMap((x,i)=>perms([...l.slice(0,i),...l.slice(i+1)]).map(r=>[x,...r]));
function damage(s,first){ // Folgestände je nach Reihenfolge der Blocker
 const at=s.B.filter(p=>p.x),deal=p=>first?has(p,'first strike')||has(p,'double strike'):!has(p,'first strike')&&!p.fs||has(p,'double strike');
 let or=[[]];for(const a of at){const bl=s.B.filter(b=>b.b===a.i);or=or.flatMap(o=>perms(bl.map(b=>b.i)).map(q=>[...o,q]))}
 return or.map(o=>{
  const n=clone(s),H=[],f=i=>n.B.find(p=>p.i===i);
  at.forEach((a0,i)=>{
   const a=f(a0.i),bl=o[i].map(f);
   if(deal(a)){let v=Math.max(0,pw(a));
    if(!a.u)H.push([a,null,v]);
    else{bl.forEach((b,j)=>{const need=Math.max(0,has(a,'deathtouch')?1:tg(b)-b.g),last=j===bl.length-1&&!has(a,'trample'),z=last?v:Math.min(v,need);H.push([a,b,z]);v-=z});if(has(a,'trample')&&v>0)H.push([a,null,v])}}
   for(const b of bl)if(deal(b))H.push([b,a,Math.max(0,pw(b))])});
  for(const[x,to,v]of H){if(v<=0)continue;const k=z=>has(x,z);if(to)hurt(n,colOf(x),k,x.c,to,v);else if(x.w){const q=f(x.w);if(q)hurt(n,colOf(x),k,x.c,q,v)}else{hurt(n,colOf(x),k,x.c,{p:1-x.c},v);trig(n,'hit',x)}}
  if(first)for(const p of n.B)if((p.x||p.b)&&has(p,'first strike'))p.fs=1;
  return n})}
const endCombat=s=>{for(const p of s.B){p.x=0;p.b=0;p.u=0;p.w=0;delete p.fs}};
function nextTurn(s){
 for(const p of s.B){p.g=0;p.k=0;p.P=0;p.T=0;p.K='';p.a=-1;p.l=0}
 endCombat(s);s.ap=1-s.ap;s.lp=0;s.ph=0;s.pr=s.ap;s.ps=0;s.pool=['',''];
 for(const p of s.B)if(p.c===s.ap){p.t=0;p.s=0;trig(s,'up',p)}else trig(s,'oup',p)}

// ---- Schlüssel ----
const pk=p=>p.d+','+p.c+p.t+p.s+','+p.g+','+p.k+p.x+p.u+p.l+(p.fs?1:0)+','+p.n+','+p.a+','+p.P+','+p.T+','+p.K;
function key(s){
 let k=''+s.ap+s.pr+s.ps+s.ph+s.lp+','+s.L[0]+','+s.L[1];
 for(const l of[s.H[0],s.H[1],s.G[0],s.G[1]]){k+='/';for(const d of l)k+=d+' '}
 k+=s.pool[0]+'/'+s.pool[1];
 for(const p of s.B)k+='#'+p.i+':'+pk(p)+','+p.b+','+p.w;
 if(s.st.length)k+='S'+JSON.stringify(s.st);if(s.rq.length)k+='R'+JSON.stringify(s.rq)+JSON.stringify(s.li||0);if(s.tq.length)k+='T'+JSON.stringify(s.tq);
 return k}
function canon(s){ // Nummern vereinheitlichen, damit gleiche Stände als gleich erkannt werden
 if(!s.rq.length)s.li=null;
 if(s.st.length||s.rq.length||s.tq.length)return s;
 const B=s.B;
 if(B.length>1){
  for(const p of B)p.y=pk(p);
  B.sort((a,b)=>a.y<b.y?-1:a.y>b.y?1:a.b-b.b||a.w-b.w||a.i-b.i);
  const o=B.map(p=>p.i);
  for(let i=0;i<B.length;i++){const p=B[i];p.i=i+1;p.y=0;if(p.b){const j=o.indexOf(p.b);p.b=j<0?-1:j+1}if(p.w){const j=o.indexOf(p.w);p.w=j<0?-1:j+1}}
 }else if(B.length)B[0].i=1;
 s.nx=s.B.length+1;return s}

// ---- Ein Schritt ----
function sba(s){
 for(let again=1;again;){again=0;
  for(const p of s.B.slice()){
   if(D(p).loy&&p.n<=0){gone(s,p,'G');again=1;continue}
   if(!isT(p,'creature'))continue;const t=tg(p);
   if(t<=0){gone(s,p,'G');again=1}else if((p.g>=t||p.k)&&!has(p,'indestructible')){gone(s,p,'G');again=1}}
  const seen={};for(const p of s.B.slice().reverse())if(D(p).st?.includes('legendary')){const k=p.c+'|'+p.d;if(seen[k]){gone(s,p,'G');again=1}seen[k]=1}}}
const over=s=>{const a=s.L[0]<=0,b=s.L[1]<=0;return a&&b?2:a?1:b?0:-1}; // Sieger, 2 = Remis
function step(s){ // {w} Ende | {p,next}
 if(s.rq.length){const n=clone(s),q=n.rq.shift(),r=run(n,q);return r||{p:0,next:[n]}}
 if(s.L[0]<=0||s.L[1]<=0||s.B.some(p=>D(p).loy&&p.n<=0||(isT(p,'creature')?p.k||p.g>=tg(p)||D(p).st?.includes('legendary'):D(p).st?.includes('legendary')))){const n=clone(s);sba(n);const w=over(n);if(w>=0)return{w};if(n.B.length!==s.B.length||n.tq.length!==s.tq.length)return{p:0,next:[n]}}
 if(s.tq.length){
  const i=Math.max(0,s.tq.findIndex(t=>t.c===s.ap)),n=clone(s),[t]=n.tq.splice(i,1),k=defs[t.d],es=k.tr[t.i].e,cs=combos(n,es,t.c,k.col,t.id);
  if(!cs)return{p:0,next:[n]};
  return{p:t.c,next:cs.map(x=>{const m=clone(n);m.st.push({k:'t',d:t.d,c:t.c,a:t.i,x,id:t.id,i:m.nx++});m.pr=m.ap;m.ps=0;return m})}}
 const go=ph=>{const n=clone(s);n.ph=ph;n.pr=n.ap;n.ps=0;n.pool=['',''];return n};
 if(!s.st.length){
  if(s.ph===2){
   const el=s.B.filter(p=>canAtk(s,p)),out=[];
   if(!el.length)return{p:0,next:[go(8)]};
   const pws=s.B.filter(p=>p.c!==s.ap&&isT(p,'planeswalker')).map(p=>p.i); // Angriff auf Spieler (0) oder Planeswalker
   let ch=[{}];for(const p of el)ch=ch.flatMap(m=>[...(has(p,'must')?[]:[m]),...[0,...pws].map(w=>({...m,[p.i]:w}))]);
   for(const m of ch){
    const n=go(Object.keys(m).length?3:8);for(const p of el)if(p.i in m){const q=n.B.find(z=>z.i===p.i);q.x=1;q.w=m[p.i];if(!has(q,'vigilance'))q.t=1;trig(n,'atk',q)}out.push(n)}
   return{p:s.ap,next:out}}
  if(s.ph===4){
   const at=s.B.filter(p=>p.x);if(!at.length){const n=go(8);endCombat(n);return{p:0,next:[n]}}
   const df=s.B.filter(p=>p.c!==s.ap&&isT(p,'creature')&&!p.t);let r=[{}];
   for(const b of df){const o=at.filter(a=>canBlk(b,a));r=r.flatMap(m=>[m,...o.map(a=>({...m,[b.i]:a.i}))])}
   r=r.filter(m=>at.every(a=>{const z=Object.values(m).filter(v=>v===a.i).length;return!(has(a,'menace')&&z===1)}));
   return{p:1-s.ap,next:r.map(m=>{const n=go(5);for(const p of n.B)if(m[p.i]){p.b=m[p.i];n.B.find(a=>a.i===m[p.i]).u=1}return n})}}
  if(s.ph===6||s.ph===7){
   const f=s.ph===6;if(f&&!s.B.some(p=>(p.x||p.b)&&(has(p,'first strike')||has(p,'double strike'))))return{p:0,next:[go(7)]};
   return{p:s.ap,next:damage(s,f).map(n=>{n.ph=f?7:8;n.pr=n.ap;n.ps=0;n.pool=['',''];if(!f)endCombat(n);return n})}}
 }
 if(s.ps>=2){
  const n=clone(s);n.ps=0;n.pr=n.ap;
  if(n.st.length){resolve(n,n.st.pop());return{p:0,next:[n]}}
  n.pool=['',''];
  if(n.ph===9)nextTurn(n);
  else{n.ph=[1,2,2,4,4,6,7,8,9][n.ph];if(n.ph===9)for(const p of n.B)if(p.c===n.ap)trig(n,'end',p)}
  return{p:0,next:[n]}}
 const pass=clone(s);pass.ps++;pass.pr=1-s.pr;
 return{p:s.pr,next:[pass,...actions(s,s.pr)]}}

// ---- Lösen ----
function solve(da,db,opt={}){ // 0: Beginner gewinnt, 1: Gegner, 2: Remis
 const max=opt.max||400000,t0=Date.now(),ms=opt.ms||60000;
 const id=new Map(),st=[],who=[],succ=[],res=[];
 const settle=s=>{ // erzwungene Schritte überspringen
  let seen=null;
  for(let i=0;;i++){
   const r=step(s);if('w' in r)return{w:r.w};
   if(r.next.length===1)s=canon(r.next[0]);
   else{const m=new Map();for(const n of r.next){canon(n);m.set(key(n),n)}
    if(m.size>1)return{s,p:r.p,next:m};
    s=m.values().next().value}
   if(i>80){seen=seen||new Set();const k=key(s);if(seen.has(k))return{w:2};seen.add(k)}}};
 const jump=new Map();
 const add=(s,k)=>{
  if(jump.has(k))return jump.get(k);
  const r=settle(s);let i;
  if('w' in r)i=-1-r.w;
  else{const kk=key(r.s);i=id.get(kk);if(i===undefined){i=who.length;id.set(kk,i);who.push(r.p);st.push(r.next);succ.push(null)}}
  jump.set(k,i);return i};
 const s0=canon(start(da,db)),root=add(s0,key(s0));
 if(root<0)return{w:-1-root,n:1};
 for(let i=0;i<who.length;i++){
  if(who.length>max||(i&255)===0&&Date.now()-t0>ms)throw new Error('Zu viele Möglichkeiten');
  const a=new Set();for(const[k,n]of st[i])a.add(add(n,k));succ[i]=[...a];st[i]=null}
 jump.clear();id.clear();
 const N=who.length,pre=Array.from({length:N},()=>[]);for(let i=0;i<N;i++)for(const j of succ[i])if(j>=0)pre[j].push(i);
 for(const w of[0,1]){
  const win=new Uint8Array(N),cnt=new Int32Array(N),q=[];
  const hit=i=>{if(win[i])return;if(who[i]===w||--cnt[i]===0){win[i]=1;q.push(i)}};
  for(let i=0;i<N;i++)cnt[i]=succ[i].length;
  for(let i=0;i<N;i++)for(const j of succ[i])if(j===-1-w)hit(i);
  while(q.length)for(const i of pre[q.pop()])hit(i);
  res[w]=win[root]}
 return{w:res[0]?0:res[1]?1:2,n:N}}

function prepare(list){ // Kartendaten -> Definitionen; liefert Index je Name
 defs=[];const out={};
 for(const j of list){
  const c=parseCard(j);
  const fix=es=>{for(const e of es){if(e.o==='may')fix(e.e);if(e.o==='anim'&&e.d===undefined)e.d=addDef({name:'anim',ty:[],anim:1,p:e.p,q:e.q,kw:e.k,sub:e.sub,col:e.col,art:e.art,mana:[],act:[],tr:[],tax:[],st:[]})}};
  [c.eff||[],...(c.modes||[]),...c.act.map(a=>a.e),...c.tr.map(t=>t.e)].forEach(fix);
  c.uid=j.name;out[j.name]={i:addDef(c),bad:c.bad}}
 return out}
const api={parseCard,prepare,solve};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else if(typeof WorkerGlobalScope!=='undefined')root.onmessage=e=>{
 const{cards,games}=e.data,ix=prepare(cards);
 for(const g of games){let r;try{r=solve(g.a.map(n=>ix[n].i),g.b.map(n=>ix[n].i))}catch(x){r={err:x.message}}root.postMessage({k:g.k,...r})}
 root.postMessage({done:1})};
else root.Solver3cb=api;
})(typeof self!=='undefined'?self:this);
