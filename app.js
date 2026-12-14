(function(){
"use strict";
var OWNER="CTG-1987", REPO="hcc-om-g287pw", BRANCH="main";
var API="https://api.github.com/repos/"+OWNER+"/"+REPO+"/contents/";
var $=function(s){return document.querySelector(s);};
var esc=function(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
var enc=new TextEncoder(), dec=new TextDecoder();
function b64e(u){u=new Uint8Array(u);var s="";for(var i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s);}
function b64d(s){var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u;}
function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
function nowIso(){var d=new Date(),o=-d.getTimezoneOffset(),p=function(n){return String(Math.abs(n)).padStart(2,"0");};
  return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+"T"+p(d.getHours())+":"+p(d.getMinutes())+":"+p(d.getSeconds())+(o>=0?"+":"-")+p(Math.floor(Math.abs(o)/60))+":"+p(Math.abs(o)%60);}
function todayLocal(){return nowIso().slice(0,10);}
function rid12(){var u=crypto.getRandomValues(new Uint8Array(6));return Array.from(u).map(function(b){return b.toString(16).padStart(2,"0");}).join("");}

/* ---------- crypto (AES-GCM 256, PBKDF2-SHA256) ---------- */
var PW=null, keyCache={};
async function keyFor(saltB64,iter){var k=saltB64+":"+iter;if(keyCache[k])return keyCache[k];
  var base=await crypto.subtle.importKey("raw",enc.encode(PW),"PBKDF2",false,["deriveKey"]);
  keyCache[k]=await crypto.subtle.deriveKey({name:"PBKDF2",salt:b64d(saltB64),iterations:iter,hash:"SHA-256"},base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  return keyCache[k];}
async function decryptEnv(env){var key=await keyFor(env.salt,env.iter);
  var pt=await crypto.subtle.decrypt({name:"AES-GCM",iv:b64d(env.iv),additionalData:enc.encode(env.aad)},key,b64d(env.ct));
  return JSON.parse(dec.decode(pt));}
async function encryptEnv(obj,aad,saltB64){saltB64=saltB64||b64e(crypto.getRandomValues(new Uint8Array(16)));var iter=310000;
  var key=await keyFor(saltB64,iter),iv=crypto.getRandomValues(new Uint8Array(12));
  var ct=await crypto.subtle.encrypt({name:"AES-GCM",iv:iv,additionalData:enc.encode(aad)},key,enc.encode(JSON.stringify(obj)));
  return {v:1,kdf:"PBKDF2-SHA256",iter:iter,salt:saltB64,iv:b64e(iv),aad:aad,ct:b64e(ct)};}

/* ---------- GitHub Contents API ---------- */
var token=null;
function ghHeaders(t){return {"Authorization":"Bearer "+t,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"};}
async function ghGet(path,t){t=t||token;
  var r=await fetch(API+path+"?ref="+BRANCH+"&_="+Date.now(),{headers:ghHeaders(t),cache:"no-store"});
  if(r.status===404)return null;
  if(!r.ok)throw ghError(r.status,"read");
  var j=await r.json(),content=j.content;
  if(!content||j.encoding==="none"){var rb=await fetch("https://api.github.com/repos/"+OWNER+"/"+REPO+"/git/blobs/"+j.sha,{headers:ghHeaders(t),cache:"no-store"});
    if(!rb.ok)throw ghError(rb.status,"read");content=(await rb.json()).content;}
  return {sha:j.sha,text:dec.decode(b64d(content.replace(/\s/g,"")))};}
async function ghPut(path,text,sha,t){t=t||token;var body={message:"Update",content:b64e(enc.encode(text)),branch:BRANCH};if(sha)body.sha=sha;
  return fetch(API+path,{method:"PUT",headers:Object.assign({"Content-Type":"application/json"},ghHeaders(t)),body:JSON.stringify(body)});}
function ghError(st,what){if(st===401)return new Error("GitHub rejected the edit key (it may be expired or revoked). Open Menu \u2192 Editing setup and paste a new key.");
  if(st===403)return new Error("GitHub refused ("+st+"). The edit key may lack Contents read/write on this repository, or GitHub is rate limiting.");
  return new Error("GitHub "+what+" failed (HTTP "+st+").");}

/* ---------- state ---------- */
var AREA={};var BASE=null, CFG=null, S={}, RECS={}, RES=[], RBYID={}, DEFAULT="not_contacted";
var map, layer, markers={}, selected=null, active=new Set(), locWatch=null, locMarker=null, locCircle=null;
var mobile=window.matchMedia("(max-width:800px)");
function color(k){return (S[k]||{}).color||"#000";}
function recOf(id){return RECS[id]||{status:DEFAULT,notes:[],status_history:[]};}
function statusOf(id){return (RECS[id]&&RECS[id].status)||DEFAULT;}
var SHORT={not_contacted:"Not contacted",contacted_open:"Open",christian:"Christian",hcc_member:"HCC Family",not_interested:"Declined",do_not_trespass:"Do not trespass"};
function short(s){if(SHORT[s.key])return SHORT[s.key];return s.label.split(" \u2013")[0].split(" /")[0].split(" (")[0].replace("Identified as ","").replace(/^.* member$/i,"Member");}

var toastT;
function toast(msg,kind,ms){var t=$("#toast");t.textContent=msg;t.className=kind||"";clearTimeout(toastT);if(ms!==0)toastT=setTimeout(function(){t.className="hidden";},ms||3500);}

/* ---------- unlock ---------- */
async function fetchEnc(path){var r=await fetch(path+"?_="+Date.now(),{cache:"no-store"});if(r.status===404)return null;if(!r.ok)throw new Error("Could not load "+path+" (HTTP "+r.status+")");return r.json();}
async function unlock(pw,remember){
  PW=pw;keyCache={};
  var env=await fetchEnc("base.enc.json");
  try{BASE=await decryptEnv(env);}catch(e){PW=null;throw new Error("Wrong password.");}
  sessionStorage.setItem("mpw",pw);if(remember)localStorage.setItem("mpw",pw);
  CFG=BASE.statuses;DEFAULT=CFG.default;CFG.statuses.forEach(function(s){S[s.key]=s;active.add(s.key);});
  RES=BASE.residences;(BASE.boundaries.features||[]).forEach(function(f){AREA[f.properties.gov_type==="Village"?"Village":"Township"]=f.properties.name;});RES.forEach(function(p){RBYID[p.id]=p;});
  document.title=BASE.title||"Outreach Map";$("#apptitle").textContent=BASE.title||"Outreach Map";
  $("#lock").classList.add("hidden");$("#app").classList.remove("hidden");
  await loadToken();
  buildMap();
  await loadOutreach(true);
  if(!token&&!sessionStorage.getItem("msetupskip"))openSetup(true);
}
async function loadToken(){token=null;
  try{var env=await fetchEnc("editkey.enc.json");if(env){var o=await decryptEnv(env);token=o.token||null;}}catch(e){console.warn("edit key unreadable",e);}
  editState();}
function editState(){$("#editstate").textContent=token?"Editing is enabled on this device.":"Editing is not set up yet (view only).";}
async function loadOutreach(first){
  var text=null;
  if(token){try{var g=await ghGet("outreach.enc.json");if(g)text=g.text;}catch(e){console.warn(e);}}
  var env=text?JSON.parse(text):await fetchEnc("outreach.enc.json");
  var data=env?await decryptEnv(env):{records:{}};
  RECS=data.records||{};
  RES.forEach(function(p){if(markers[p.id])markers[p.id].setStyle({fillColor:color(statusOf(p.id))});});
  render();summary();if(selected)showDetail(selected);
  if(!first)toast("Data refreshed","ok",1500);
}

/* ---------- map ---------- */
function buildMap(){
  var r=mobile.matches?9:6;
  map=L.map("map",{preferCanvas:true,zoomControl:!mobile.matches,tap:true});
  var renderer=L.canvas({tolerance:mobile.matches?12:5,padding:0.5});
  var osm=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"&copy; OpenStreetMap contributors"}).addTo(map);
  var sat=L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",{maxZoom:19,attribution:"Imagery &copy; Esri"});
  var bl=L.geoJSON(BASE.boundaries,{interactive:false,style:function(f){var v=f.properties.gov_type==="Village";return {color:v?"#7b3fa0":"#24456b",weight:2,fill:false,dashArray:v?"":"6 4"};}}).addTo(map);
  L.control.layers({"Street map":osm,"Aerial":sat},{"Boundaries":bl},{position:"bottomleft"}).addTo(map);
  layer=L.layerGroup().addTo(map);
  RES.forEach(function(p){var m=L.circleMarker([p.lat,p.lon],{renderer:renderer,radius:r,weight:1.5,color:"#222",fillColor:color(statusOf(p.id)),fillOpacity:.92});
    if(!mobile.matches)m.bindTooltip(esc(p.address));
    m.on("click",function(){openDetail(p.id,false);});markers[p.id]=m;});
  map.fitBounds(L.latLngBounds(RES.map(function(p){return [p.lat,p.lon];})),{padding:[20,20]});
  $("#legend").innerHTML=CFG.statuses.map(function(s){return '<div><span class="dot" style="background:'+s.color+'"></span>'+esc(short(s))+'</div>';}).join("");
  $("#statusFilter").innerHTML=CFG.statuses.map(function(s){return '<span class="chip" data-k="'+esc(s.key)+'"><span class="dot" style="background:'+s.color+'"></span>'+esc(short(s))+'</span>';}).join("");
}
function matchesQuery(p,q){return !q||(p.address+" "+p.street+" "+p.city+" "+p.zip+" "+p.parcel).toLowerCase().indexOf(q)>=0;}
function visible(p){var a=$("#area").value,q=$("#q").value.trim().toLowerCase();
  return active.has(statusOf(p.id))&&(!a||p.area===a)&&(!$("#flaggedOnly").checked||p.flags.length)&&matchesQuery(p,q);}
function lastContact(id){var n=recOf(id).notes;if(!n.length)return "";return n.map(function(x){return x.date||"";}).sort().pop();}
function render(){if(!layer)return;var vis=RES.filter(visible);layer.clearLayers();
  vis.forEach(function(p){layer.addLayer(markers[p.id]);});
  if(selected&&markers[selected])markers[selected].setStyle({weight:4,color:"#000"});
  $("#count").textContent=vis.length+" of "+RES.length+" residences shown";
  $("#map").dataset.markers=String(vis.length);
  var li=function(p){var n=recOf(p.id).notes.length,lc=lastContact(p.id);return '<li data-id="'+esc(p.id)+'" class="'+(p.id===selected?"sel":"")+'"><span class="dot" style="background:'+color(statusOf(p.id))+'"></span><div><div>'+esc(p.address)+'</div><div class="meta">'+esc(p.area)+(lc?" \u00b7 last contact "+esc(lc):"")+(n?" \u00b7 "+n+" note(s)":"")+(p.flags.length?" \u00b7 \u2691 verify":"")+'</div></div></li>';};
  $("#list").innerHTML=vis.slice(0,400).map(li).join("")+(vis.length>400?'<li class="small">\u2026search or filter to see more</li>':"");
  var q=$("#q").value.trim().toLowerCase();
  if(q&&document.activeElement===$("#q")){var hits=RES.filter(function(p){return matchesQuery(p,q);}).slice(0,40);
    $("#results").innerHTML=hits.length?hits.map(li).join(""):'<li class="small">No matching address</li>';$("#results").classList.remove("hidden");}
  else $("#results").classList.add("hidden");}
function summary(){var areas={Village:{},Township:{},All:{}};Object.keys(areas).forEach(function(a){CFG.statuses.forEach(function(s){areas[a][s.key]=0;});areas[a].total=0;});
  RES.forEach(function(p){var st=statusOf(p.id);[p.area,"All"].forEach(function(a){if(areas[a]){areas[a][st]++;areas[a].total++;}});});
  var pct=function(a){var t=areas[a].total;return t?Math.round(1000*(t-areas[a][DEFAULT])/t)/10:0;};
  var all=areas.All,contacted=all.total-all[DEFAULT];
  var rows=CFG.statuses.map(function(s){return '<tr><td><span class="dot" style="background:'+s.color+'"></span> '+esc(short(s))+'</td><td>'+areas.Village[s.key]+'</td><td>'+areas.Township[s.key]+'</td><td><b>'+all[s.key]+'</b></td></tr>';}).join("");
  var bar=CFG.statuses.map(function(s){return '<div style="width:'+(100*all[s.key]/Math.max(all.total,1))+'%;background:'+s.color+'"></div>';}).join("");
  $("#summary").innerHTML='<div><b>'+contacted+'</b> of '+all.total+' contacted (<b>'+pct("All")+'%</b>)<br><span class="small">Village '+pct("Village")+'% \u00b7 Township '+pct("Township")+'%</span></div><div class="bar">'+bar+'</div><table class="sumtbl"><tr><th>Status</th><th>Village</th><th>Twp</th><th>All</th></tr>'+rows+'<tr><td><b>Total</b></td><td>'+areas.Village.total+'</td><td>'+areas.Township.total+'</td><td><b>'+all.total+'</b></td></tr></table><div class="small">Twp = township outside the village. "Contacted" = any status other than not yet contacted.</div>';}

/* ---------- detail sheet ---------- */
function openDetail(id,zoom){var prev=selected;selected=id;if(prev&&markers[prev])markers[prev].setStyle({weight:1.5,color:"#222"});
  $("#results").classList.add("hidden");$("#q").blur();if(mobile.matches)$("#side").classList.remove("open");
  showDetail(id);$("#sheet").classList.remove("hidden");$("#app").classList.add("sheetopen");$("#sheet").scrollTop=0;
  var ll=markers[id].getLatLng();
  if(zoom)map.setView(ll,Math.max(map.getZoom(),17),{animate:false});
  if(mobile.matches){var pt=map.latLngToContainerPoint(ll),h=$("#sheet").offsetHeight,H=map.getSize().y,target=Math.max(70,(H-h)/2);map.panBy([0,pt.y-target],{animate:true});}
  render();}
function closeDetail(){$("#sheet").classList.add("hidden");$("#app").classList.remove("sheetopen");if(selected&&markers[selected])markers[selected].setStyle({weight:1.5,color:"#222"});selected=null;render();}
function showDetail(id){var p=RBYID[id],o=recOf(id),cur=o.status||DEFAULT;
  var notes=o.notes.slice().sort(function(a,b){return ((b.date||"")+(b.created_at||"")).localeCompare((a.date||"")+(a.created_at||""));});
  var lastCP=localStorage.getItem("mcp")||"";
  $("#detail").innerHTML='<h2>'+esc(p.address)+'</h2><div class="kv">'+esc(p.city)+' '+esc(p.zip)+' \u00b7 <b>'+esc(AREA[p.area]||p.area)+'</b></div>'+
   '<div class="kv">Status: <span class="dot" style="background:'+color(cur)+'"></span> <b>'+esc((S[cur]||{}).label||cur)+'</b></div>'+
   (p.owner?'<div class="kv">Owner (public record): '+esc(p.owner)+'</div>':"")+(p.biz?'<div class="kv">Business at address: '+esc(p.biz)+'</div>':"")+
   '<div class="kv small">Parcel '+esc(p.parcel||"\u2014")+' \u00b7 class '+esc(p.pc)+' '+esc(p.pcd)+'</div>'+
   p.flags.map(function(f){return '<div class="flag">\u2691 '+esc(f)+'</div>';}).join("")+
   '<h3>Set status</h3><div class="statusbtns">'+CFG.statuses.map(function(s){return '<button type="button" data-st="'+esc(s.key)+'" class="'+(cur===s.key?"cur":"")+'"><span class="dot" style="background:'+s.color+'"></span>'+esc(s.label)+'</button>';}).join("")+'</div>'+
   '<h3>Add contact note</h3><form id="nf"><label>Date of contact<input type="date" name="date" value="'+todayLocal()+'"></label><label>Who made contact<input name="contact_person" value="'+esc(lastCP)+'" autocomplete="off"></label><label>Next steps<textarea name="next_steps"></textarea></label><label>Household info / stated needs<textarea name="household_info"></textarea></label><label>Notes<textarea name="notes"></textarea></label><label>Also set status<select name="status"><option value="">(keep current)</option>'+CFG.statuses.map(function(s){return '<option value="'+esc(s.key)+'">'+esc(s.label)+'</option>';}).join("")+'</select></label><div class="row"><button class="primary big" type="submit">Save note</button></div></form>'+
   '<h3>Note history ('+notes.length+')</h3>'+(notes.length?notes.map(function(n){return '<div class="note"><div class="hd"><span><b>'+esc(n.date)+'</b> \u00b7 '+esc(n.contact_person||"\u2014")+'</span><button type="button" class="del" data-n="'+esc(n.id)+'">delete</button></div>'+(n.next_steps?'<div><b>Next steps:</b> '+esc(n.next_steps)+'</div>':"")+(n.household_info?'<div><b>Household / needs:</b> '+esc(n.household_info)+'</div>':"")+(n.notes?'<div>'+esc(n.notes)+'</div>':"")+'</div>';}).join(""):'<div class="small">No notes yet.</div>')+
   ((o.status_history||[]).length?'<h3>Status history</h3>'+o.status_history.slice().reverse().map(function(h){return '<div class="small">'+esc(String(h.at).replace("T"," ").slice(0,16))+': '+esc((S[h.from]||{}).label||h.from)+' \u2192 '+esc((S[h.to]||{}).label||h.to)+'</div>';}).join(""):"");
  $("#detail").querySelectorAll("[data-st]").forEach(function(b){b.onclick=function(){var st=b.dataset.st;if(st===cur)return;
    save(id,function(r){setStatus(r,st);},"Status saved",b);};});
  $("#detail").querySelectorAll("[data-n]").forEach(function(b){b.onclick=function(){if(!confirm("Delete this note?"))return;var nid=b.dataset.n;
    save(id,function(r){r.notes=r.notes.filter(function(n){return n.id!==nid;});},"Note deleted",b);};});
  $("#nf").onsubmit=function(e){e.preventDefault();var fd=new FormData(e.target),n={};["date","contact_person","next_steps","household_info","notes"].forEach(function(k){n[k]=String(fd.get(k)||"").trim();});
    var st=String(fd.get("status")||"");
    if(!n.contact_person&&!n.next_steps&&!n.household_info&&!n.notes){toast("Type something in the note first.","err");return;}
    n.date=n.date||todayLocal();n.id=rid12();n.created_at=nowIso();if(n.contact_person)localStorage.setItem("mcp",n.contact_person);
    save(id,function(r){r.notes.push(n);if(st)setStatus(r,st);},"Note saved",e.target.querySelector("button[type=submit]"));};}
function setStatus(r,st){var old=r.status||DEFAULT;if(old===st)return;(r.status_history=r.status_history||[]).push({from:old,to:st,at:nowIso()});r.status=st;}

/* ---------- save: fetch latest, merge one record, re-encrypt, PUT with sha, retry on conflict ---------- */
var saving=false;
async function save(id,op,okMsg,btn){
  if(saving){toast("Still saving the previous change\u2026");return;}
  if(!token){openSetup(false);toast("Editing isn't set up on this device yet.","err");return;}
  saving=true;var btns=$("#detail").querySelectorAll("button");btns.forEach(function(b){b.disabled=true;});toast("Saving\u2026","",0);
  try{
    for(var attempt=1;;attempt++){
      var g=await ghGet("outreach.enc.json"),env=g?JSON.parse(g.text):null;
      var data=env?await decryptEnv(env):{v:1,records:{}};data.records=data.records||{};
      var r=data.records[id]?JSON.parse(JSON.stringify(data.records[id])):{status:DEFAULT,notes:[],status_history:[]};
      r.notes=r.notes||[];r.status_history=r.status_history||[];r.status=r.status||DEFAULT;
      op(r);r.updated_at=nowIso();data.records[id]=r;data.updated_at=r.updated_at;
      var newEnv=await encryptEnv(data,"outreach",env?env.salt:null);
      var res=await ghPut("outreach.enc.json",JSON.stringify(newEnv),g?g.sha:null);
      if(res.ok){RECS=data.records;break;}
      if((res.status===409||res.status===422)&&attempt<6){await sleep(300*attempt+Math.random()*400);continue;}
      throw ghError(res.status,"save");
    }
    markers[id].setStyle({fillColor:color(statusOf(id))});
    render();summary();if(selected===id)showDetail(id);
    toast("\u2713 "+okMsg,"ok");
  }catch(e){console.error(e);toast("\u2717 Not saved: "+(e.message||e),"err",8000);btns.forEach(function(b){b.disabled=false;});}
  finally{saving=false;}
}

/* ---------- editing setup (token stored encrypted in editkey.enc.json) ---------- */
function openSetup(firstTime){
  $("#modalbox").innerHTML='<h2 style="margin-top:0">Set up editing</h2><p class="small">'+(firstTime?"You can view the map now. To save statuses and notes, paste the GitHub edit key once. It is stored encrypted with the map password, so every device that knows the password can edit.":"Paste a new GitHub edit key to enable or replace editing for everyone who knows the map password.")+'</p>'+
   '<ol><li>On github.com: Settings \u2192 Developer settings \u2192 Personal access tokens \u2192 Fine-grained tokens \u2192 Generate new token.</li><li>Repository access: <b>Only select repositories</b> \u2192 <b>'+esc(REPO)+'</b>.</li><li>Permissions \u2192 Repository permissions \u2192 <b>Contents: Read and write</b>.</li><li>Generate, copy the token (starts with github_pat_) and paste it below.</li></ol>'+
   '<input id="tok" type="password" placeholder="github_pat_\u2026" autocomplete="off"><div class="row"><button class="primary" id="toksave">Save edit key</button><button id="tokskip">'+(firstTime?"Not now":"Cancel")+'</button></div><div id="tokmsg" class="small"></div>';
  $("#modal").classList.remove("hidden");
  $("#tokskip").onclick=function(){sessionStorage.setItem("msetupskip","1");$("#modal").classList.add("hidden");};
  $("#toksave").onclick=async function(){var t=$("#tok").value.trim();if(!t)return;var m=$("#tokmsg");m.textContent="Checking key\u2026";this.disabled=true;
    try{var cur=await ghGet("editkey.enc.json",t);
      var res=await ghPut("editkey.enc.json",JSON.stringify(await encryptEnv({token:t,set_at:nowIso()},"editkey")),cur?cur.sha:null,t);
      if(!res.ok)throw ghError(res.status,"save");
      token=t;editState();$("#modal").classList.add("hidden");toast("\u2713 Editing is set up","ok");
    }catch(e){m.textContent="Could not save: "+e.message;this.disabled=false;}};
}

/* ---------- CSV ---------- */
function csv(){var cell=function(v){v=String(v==null?"":v);return /[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  var rows=[["id","address","city","zip","area","parcel","owner_public","flags","status","status_label","note_count","last_contact_date","last_contact_person","last_next_steps","last_household_info","last_notes","all_notes"]];
  RES.forEach(function(p){var o=recOf(p.id),st=o.status||DEFAULT,ns=o.notes.slice().sort(function(a,b){return ((a.date||"")+(a.created_at||"")).localeCompare((b.date||"")+(b.created_at||""));}),l=ns[ns.length-1]||{};
    rows.push([p.id,p.address,p.city,p.zip,p.area,p.parcel,p.owner,p.flags.join("; "),st,(S[st]||{}).label||st,ns.length,l.date,l.contact_person,l.next_steps,l.household_info,l.notes,
      ns.map(function(n){return [n.date,n.contact_person,"next: "+(n.next_steps||""),"household: "+(n.household_info||""),n.notes].join(" | ");}).join(" || ")]);});
  var blob=new Blob(["\ufeff"+rows.map(function(r){return r.map(cell).join(",");}).join("\r\n")],{type:"text/csv;charset=utf-8"});
  var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="outreach-"+todayLocal()+".csv";document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},2000);}

/* ---------- locate me ---------- */
function locate(){var b=$("#locbtn");
  if(locWatch!==null){navigator.geolocation.clearWatch(locWatch);locWatch=null;b.classList.remove("on");if(locMarker){map.removeLayer(locMarker);map.removeLayer(locCircle);locMarker=null;}return;}
  if(!navigator.geolocation){toast("Location isn't available in this browser.","err");return;}
  b.classList.add("on");var first=true;
  locWatch=navigator.geolocation.watchPosition(function(pos){var ll=[pos.coords.latitude,pos.coords.longitude];
    if(!locMarker){locCircle=L.circle(ll,{radius:pos.coords.accuracy,interactive:false,color:"#1f6fd1",weight:1,fillOpacity:.1}).addTo(map);locMarker=L.circleMarker(ll,{radius:8,interactive:false,color:"#fff",weight:3,fillColor:"#1f6fd1",fillOpacity:1}).addTo(map);}
    else{locMarker.setLatLng(ll);locCircle.setLatLng(ll).setRadius(pos.coords.accuracy);}
    if(first){map.setView(ll,Math.max(map.getZoom(),17));first=false;}},
   function(err){toast("Could not get your location: "+err.message,"err");b.classList.remove("on");navigator.geolocation.clearWatch(locWatch);locWatch=null;},
   {enableHighAccuracy:true,maximumAge:10000,timeout:20000});}

/* ---------- wiring ---------- */
$("#lockform").onsubmit=async function(e){e.preventDefault();var b=$("#unlockbtn");b.disabled=true;$("#lockmsg").textContent="Unlocking\u2026";
  try{await unlock($("#pw").value,$("#remember").checked);}catch(err){$("#lockmsg").textContent=err.message;b.disabled=false;}};
$("#menubtn").onclick=function(){$("#side").classList.add("open");};
$("#sideclose").onclick=function(){$("#side").classList.remove("open");};
$("#sheetclose").onclick=closeDetail;
$("#statusFilter").onclick=function(e){var c=e.target.closest(".chip");if(!c)return;var k=c.dataset.k;active.has(k)?active.delete(k):active.add(k);c.classList.toggle("off");render();};
["#area","#flaggedOnly"].forEach(function(s){$(s).addEventListener("change",render);});
$("#q").addEventListener("input",render);$("#q").addEventListener("focus",render);
$("#q").addEventListener("keydown",function(e){if(e.key==="Escape"){$("#q").value="";render();$("#q").blur();}});
document.addEventListener("click",function(e){if(!e.target.closest(".searchwrap"))$("#results").classList.add("hidden");});
function listClick(e){var li=e.target.closest("li[data-id]");if(!li)return;openDetail(li.dataset.id,true);}
$("#list").onclick=listClick;$("#results").onclick=listClick;
$("#csvbtn").onclick=csv;
$("#refreshbtn").onclick=async function(){try{await loadToken();await loadOutreach(false);}catch(e){toast("Refresh failed: "+e.message,"err");}};
$("#setupbtn").onclick=function(){openSetup(false);};
$("#lockbtn").onclick=function(){sessionStorage.clear();localStorage.removeItem("mpw");location.reload();};
$("#locbtn").onclick=locate;
document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible"&&BASE&&!saving)loadOutreach(true).catch(function(){});});
window.__mapTest={setTokenMemoryOnly:function(t){token=t;editState();},markerCount:function(){return layer?layer.getLayers().length:0;},openDetail:function(id){openDetail(id,true);}};
var saved=sessionStorage.getItem("mpw")||localStorage.getItem("mpw");
if(saved){$("#lockmsg").textContent="Unlocking\u2026";unlock(saved,!!localStorage.getItem("mpw")).catch(function(e){sessionStorage.removeItem("mpw");localStorage.removeItem("mpw");$("#lockmsg").textContent="";});}
})();
