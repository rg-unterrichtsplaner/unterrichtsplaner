/* Version 0.2 — no admin/service-role credentials. Owner-only Supabase RLS. */
(function(){
'use strict';
const URL='https://didaautrnkacbodgmzis.supabase.co';
const PUBLIC_KEY='sb_publishable_thwj2QBSIjeEI-5PU4vwOw_b90c9O9l';
const SDK='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0';
const GUEST='unterrichtsplaner-v1', FLAG='unterrichtsplaner-cloud-enabled', CLIENT='workspace-v1';
const core=globalThis.PlannerSyncCore;
let client, loading, user=null, base=null, conflict=null, busy=false, timer, ticker, blocked=false, message='Lokal · nicht angemeldet';
const status=document.getElementById('cloud-status');
const dialog=document.createElement('dialog');dialog.id='cloud-dialog';document.body.append(dialog);
function notify(t){message=t;status.textContent=t;const line=dialog.querySelector('[data-status]');if(line)line.textContent=t;}
function read(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}}
function persist(k,v){localStorage.setItem(k,JSON.stringify(v))}
const baseKey=()=>KEY+'-cloud-base';
function remember(row){base=row?{id:row.id,revision:Number(row.revision),payload:row.payload}:null;persist(baseKey(),base)}
function accountKey(id){return 'unterrichtsplaner-account-'+id+'-v1'}
function backup(s){download('Unterrichtsplaner-Konfliktsicherung-'+today()+'.json',JSON.stringify(s,null,2),'application/json')}
function hasData(s){return Boolean(s.source||['classes','lessons','tasks','exams','materials','events','notes','proposals','history'].some(k=>s[k]?.length)||!core.same(s.settings,blank().settings))}
function cloudRows(){return client.from('planner_documents').select('id,revision,payload,updated_at').eq('owner_id',user.id).eq('kind','settings').eq('client_id',CLIENT)}
async function remoteRow(){let {data,error}=await cloudRows().maybeSingle();if(error)throw error;if(data){data.revision=Number(data.revision);normalize(data.payload)}return data}
function applyRemote(row){const next=normalize(row.payload);persist(KEY,next);remember(row);state=next;render()}
function setConflict(remote){conflict={remote};notify('Synchronisationskonflikt · Entscheidung erforderlich');if(dialog.open)show()}
async function sync(force){
 if(!user||busy||blocked||!navigator.onLine||(!force&&conflict))return;
 if(document.getElementById('dlg').open){notify('Synchronisation nach Schließen des Editors');return}
 busy=true;notify('Synchronisiere …');const owner=user.id, key=KEY;
 try{
   const remote=await remoteRow();if(user?.id!==owner||KEY!==key)return;
   if(document.getElementById('dlg').open){notify('Synchronisation nach Schließen des Editors');return}
   const local=JSON.parse(JSON.stringify(state));const action=core.decide(local,remote,base);
   if(action==='ack'){remember(remote)}
   else if(action==='pull'){applyRemote(remote)}
   else if(action==='conflict'){setConflict(remote);return}
   else if(action==='create'){
     if(!hasData(local)){notify('Cloud leer · bereit für Import');return}
     const {data,error}=await client.from('planner_documents').insert({owner_id:owner,kind:'settings',client_id:CLIENT,payload:local}).select('id,revision,payload,updated_at').single();
     if(error){if(error.code==='23505'){setConflict(await remoteRow());return}throw error}if(user?.id!==owner||KEY!==key)return;remember(data);
   }else if(action==='push'){
     const {data,error}=await client.from('planner_documents').update({payload:local}).eq('id',remote.id).eq('owner_id',owner).eq('revision',remote.revision).select('id,revision,payload,updated_at').maybeSingle();
     if(error)throw error;if(user?.id!==owner||KEY!==key)return;if(!data){setConflict(await remoteRow());return}remember(data);
   }
   notify('Synchronisiert · '+new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}));
 }catch(e){notify('Cloud nicht erreichbar · lokale Änderungen bleiben erhalten');console.warn('Sync:',e?.code||e?.name||'error')}
 finally{busy=false;if(user&&!blocked&&!conflict&&base&&!core.same(state,base.payload)&&navigator.onLine&&message.startsWith('Synchronisiert'))schedule()}
}
function schedule(){clearTimeout(timer);if(user&&!blocked&&!conflict)timer=setTimeout(()=>sync(false),1100)}
async function resolve(mode){
 if(!user||!conflict||busy||blocked)return;busy=true;
 try{
  const shown=conflict.remote, latest=await remoteRow();
  if((shown?.id!==latest?.id)||(shown?.revision!==latest?.revision)){setConflict(latest);alert('Cloud-Daten wurden erneut geändert. Bitte nochmals entscheiden.');return}
  if(mode==='cloud'){
    if(!latest){alert('Kein Cloud-Datenstand vorhanden.');return}
    if(!confirm('Lokale Version durch die Cloud-Version ersetzen? Die bisherige lokale Version wird als JSON exportiert.'))return;
    backup(state);applyRemote(latest);conflict=null;notify('Cloud-Version übernommen');
  }else if(mode==='local'){
    if(!confirm('Lokale Version als neuen Cloud-Stand speichern? Die Cloud-Version wird vorher als JSON exportiert.'))return;
    if(latest)backup(latest.payload);
    remember(latest);conflict=null;notify('Lokale Version zur Synchronisation freigegeben');
  }
 }catch(e){notify('Entscheidung konnte nicht gespeichert werden. Lokale Daten bleiben erhalten.')}
 finally{busy=false;show();if(!conflict)schedule()}
}
async function getClient(){
 if(client)return client;if(loading)return loading;
 loading=(async()=>{
  if(!['https:','http:'].includes(location.protocol)||(!isSecureContext&&location.hostname!=='localhost'))throw Error('Cloud nur über HTTPS oder localhost verfügbar.');
  if(!globalThis.supabase?.createClient){await new Promise((ok,no)=>{const s=document.createElement('script');s.src=SDK;s.crossOrigin='anonymous';s.onload=ok;s.onerror=()=>{s.remove();no(Error('Supabase-Bibliothek nicht erreichbar.'))};document.head.append(s)})}
  client=globalThis.supabase.createClient(URL,PUBLIC_KEY,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'unterrichtsplaner-supabase-auth'}});
  client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'&&user)setTimeout(()=>leaveAccount(),0);if(event==='SIGNED_IN'&&session&&user&&session.user.id!==user.id)setTimeout(()=>{leaveAccount();notify('Kontowechsel · erneut verbinden')},0)});
  return client;
 })();try{return await loading}finally{loading=null}
}
async function enterAccount(u){
 if(user?.id===u.id)return;
 const oldGuest=state;
 user=u;KEY=accountKey(u.id);blocked=false;conflict=null;base=read(baseKey());let stored=read(KEY);
 state=stored?normalize(stored):blank();
 if(!stored){
   // No implicit migration across accounts. Only offer the guest data when the user explicitly agrees.
   if(hasData(oldGuest)&&confirm('Lokale, noch nicht zugeordnete Planungsdaten für dieses Konto übernehmen? Bei einem abweichenden Cloud-Stand wirst du gefragt.'))state=normalize(JSON.parse(JSON.stringify(oldGuest)));
   persist(KEY,state);
 }
 render();localStorage.setItem(FLAG,'1');
 if(!stored&&!hasData(state)&&!base){
   busy=true;try{const remote=await remoteRow();if(remote)applyRemote(remote);notify(remote?'Cloud-Daten geladen':'Cloud leer · private Importdatei laden')}catch{notify('Cloud nicht erreichbar · Daten noch nicht geladen')}finally{busy=false}
   // If first fetch failed, a later sync will detect differences rather than silently overwrite.
 }else await sync(false);
 clearInterval(ticker);ticker=setInterval(()=>{if(!document.hidden)sync(false)},60000);show();
}
function leaveAccount(){clearTimeout(timer);clearInterval(ticker);user=null;base=null;conflict=null;blocked=false;KEY=GUEST;state=read(GUEST)?normalize(read(GUEST)):blank();render();notify('Lokal · nicht angemeldet');if(dialog.open)show()}
async function login(method){
 const email=dialog.querySelector('#cloud-email')?.value.trim(),password=dialog.querySelector('#cloud-password')?.value;
 notify('Anmeldung wird vorbereitet …');try{
 const c=await getClient();
 if(method==='apple'){
  localStorage.setItem(FLAG,'1');const redirectTo=location.origin+location.pathname;
  const {error}=await c.auth.signInWithOAuth({provider:'apple',options:{redirectTo}});if(error)throw error;return;
 }
 if(!email||!password)throw Error('Bitte E-Mail-Adresse und Passwort eingeben.');
 const {data,error}=await c.auth.signInWithPassword({email,password});if(error)throw error;await enterAccount(data.user);
 }catch(e){notify('Anmeldung fehlgeschlagen: '+String(e.message||'Unbekannter Fehler'));}
}
function show(){
 dialog.innerHTML=`<h2>Konto & Cloud</h2><p data-status role="status"></p><p class="muted">Nur nicht-personenbezogene Planungsdaten. Kein Speichern vertraulicher Schülerdaten. Die Datenbank ist privat; Browserdaten sind nicht verschlüsselt.</p>${user?`<p>Angemeldet als <strong id="account-label"></strong></p><p>Lokale Änderungen werden bei geöffnetem Planer synchronisiert. Kein Hintergrundabgleich bei geschlossener App.</p><div class="toolbar"><button id="sync-now" class="primary">Jetzt synchronisieren</button><button id="cloud-logout">Abmelden</button></div>${conflict?`<div class="notice"><strong>Konflikt erkannt.</strong> Lokale und Cloud-Version unterscheiden sich. Exportiere beide Stände und entscheide bewusst.<div class="toolbar"><button id="export-local">Lokal exportieren</button>${conflict.remote?'<button id="export-remote">Cloud exportieren</button><button id="choose-cloud">Cloud übernehmen</button>':''}<button id="choose-local">Lokale Version übernehmen</button></div><small>Keine automatische Zusammenführung. Vor Übernahme wird die andere Version exportiert.</small></div>`:''}`:`<p><button id="apple-login">Mit Apple anmelden (vorbereitet)</button></p><p class="muted">Apple muss erst in Supabase eingerichtet werden. Für die kostenlose Übergangslösung kannst du dich mit einem bereits eingerichteten Supabase-Benutzerkonto anmelden.</p><form id="password-login"><label>E-Mail<input id="cloud-email" type="email" autocomplete="username" required></label><label>Passwort<input id="cloud-password" type="password" autocomplete="current-password" required></label><button class="primary" type="submit">Anmelden</button></form><p><small>Keine automatische Registrierung. Konto zunächst im Supabase-Dashboard erstellen.</small></p>`}<div class="modalActions"><button id="cloud-close">Schließen</button></div>`;
 dialog.querySelector('[data-status]').textContent=message;
 const by=id=>dialog.querySelector('#'+id);by('cloud-close').onclick=()=>dialog.close();
 if(user){by('account-label').textContent=user.email||'Apple-Konto';by('sync-now').onclick=()=>sync(true);by('cloud-logout').onclick=async()=>{if(busy)return;if((!base||!core.same(state,base.payload))&&hasData(state)&&!confirm('Es gibt möglicherweise noch ungesicherte Änderungen. Vor Abmeldung lokale JSON-Sicherung herunterladen?'))return;if((!base||!core.same(state,base.payload))&&hasData(state))backup(state);try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;localStorage.removeItem(FLAG);leaveAccount()}catch{notify('Abmeldung fehlgeschlagen. Bitte online erneut versuchen.')}};
 if(conflict){by('export-local').onclick=()=>backup(state);if(by('export-remote'))by('export-remote').onclick=()=>backup(conflict.remote.payload);if(by('choose-cloud'))by('choose-cloud').onclick=()=>resolve('cloud');by('choose-local').onclick=()=>resolve('local')}
 }else{by('apple-login').onclick=()=>login('apple');by('password-login').onsubmit=e=>{e.preventDefault();login('password')}}
}
document.getElementById('cloud-open').onclick=()=>{show();if(!dialog.open)dialog.showModal()};
window.addEventListener('online',()=>{if(user)schedule()});window.addEventListener('offline',()=>{if(user)notify('Offline · Änderungen bleiben lokal')});document.addEventListener('visibilitychange',()=>{if(user&&!document.hidden)sync(false)});
window.addEventListener('storage',e=>{if(user&&(e.key===KEY||e.key===baseKey())){blocked=true;notify('Anderer Tab hat Daten geändert · nicht weiter bearbeiten, ggf. JSON exportieren und neu laden')}});
globalThis.plannerCloud={canSave(){return !blocked},changed(){schedule();if(user&&!navigator.onLine)notify('Offline · Änderungen bleiben lokal')}};
if(localStorage.getItem(FLAG)==='1'||new URLSearchParams(location.search).has('code'))(async()=>{try{const c=await getClient();const {data,error}=await c.auth.getUser();if(error)throw error;if(data.user)await enterAccount(data.user)}catch{notify('Nicht verbunden · Konto erneut öffnen')}})();
})();
