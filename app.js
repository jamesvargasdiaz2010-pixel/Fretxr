// FretXR: calibration, listening, scoring and menus. The look of a song lives in gfx.js.
import * as THREE from 'three';
import {Stage,COLORS,HWY,LEAD,canvasTex,fakeNeck} from './gfx.js';
await Promise.all(['600','700'].map(w=>document.fonts.load(w+' 40px Chakra'))).catch(()=>{});
const FONT='Chakra,system-ui,sans-serif', INK='#f6ecdc', DIM='#a89a8b', HOT='#ff5a3c', $=id=>document.getElementById(id);

// ---------- Songs (tab string numbers: 6 = low E … 1 = high E) ----------
const OPEN_MIDI = {6:40,5:45,4:50,3:55,2:59,1:64};
function seq(bpm, notes){ const spb=60/bpm; const l=notes.map(([beat,s,f,d])=>({t:beat*spb,s,f,dur:(d||0)*spb})); l.spb=spb; return l; }
function line(list, step=1, start=0){ return list.map((sf,i)=>[start+i*step, sf[0], sf[1]]); }
const pentUp = [[6,0],[6,3],[5,0],[5,2],[4,0],[4,2],[3,0],[3,2],[2,0],[2,3],[1,0],[1,3]];
const chrom = []; for (const s of [6,5,4,3,2,1]) for (const f of [1,2,3,4]) chrom.push([s,f]);
// [beat, string, fret, beats to hold]
const LEADLINE = [[0,4,2,1.6],[2,4,4],[2.5,3,2],[3,3,4,.9],[4,3,4],[4.5,3,2],[5,4,4,1.7],[7,4,2],[7.5,4,4],
  [8,3,2,1.6],[10,3,4],[10.5,2,2],[11,2,5,.9],[12,2,5],[12.5,2,3],[13,3,4,2.5],
  [16,2,7,1.4],[17.5,2,8],[18,2,10],[18.5,1,7],[19,1,10,.9],[20,1,10],[20.5,1,8],[21,1,7],[21.5,2,10],[22,2,8,1.6],
  [24,1,12,1.4],[25.5,1,14],[26,1,15],[26.5,1,14],[27,1,12,.9],[28,2,15],[28.5,2,13],[29,2,12],[29.5,3,14],[30,3,12],[30.5,2,12],[31,1,12],
  [32,2,15,1.6],[34,1,12],[34.5,2,15],[35,2,13],[35.5,2,12],[36,3,14,1.6],[38,3,12],[38.5,4,14],[39,4,12,.9],[40,6,0,4]];
const SONGS = {
  'Lead line (original)':  seq(104, LEADLINE),
  'Open strings warm-up':  seq(60, line([...[6,5,4,3,2,1].map(s=>[s,0]), ...[1,2,3,4,5,6].map(s=>[s,0])], 2)),
  'E minor pentatonic':    seq(80, line([...pentUp, ...pentUp.slice().reverse()], 1)),
  'Chromatic 1-2-3-4':     seq(75, line(chrom, 1)),
  'Power riff (original)': seq(95, line([[6,0],[6,0],[6,3],[6,5],[6,0],[6,0],[6,7],[6,5],
                                         [6,0],[6,0],[6,3],[6,5],[5,2],[5,0],[6,3],[6,0]], 1)),
  'Low-E fret walk':       seq(80, line([0,1,2,3,4,5,7,9,12,9,7,5,3,1,0].map(f=>[6,f]), 1)),
};
SONGS['Open strings warm-up'].forEach(n=>n.dur=1.7);
const SONG_NAMES = Object.keys(SONGS);
const MODES = ['Play','Wait','Watch'];
const MODE_INFO = {Play:'Song keeps going, mic scores you', Wait:'Song pauses until you play each note', Watch:'No listening, just follow along'};

// ---------- Settings (remembered on this device) ----------
const settings = {songName:SONG_NAMES[0], speed:100, mode:'Play', tilt:25, float:true};
try{ Object.assign(settings, JSON.parse(localStorage.getItem('fretxr')||'{}')); }catch(e){}
function saveSettings(){ try{ localStorage.setItem('fretxr', JSON.stringify(settings)); }catch(e){} }
if(!SONGS[settings.songName]) settings.songName=SONG_NAMES[0];
const songName = ()=> settings.songName;
const stepSong = d=>{ settings.songName=SONG_NAMES[(SONG_NAMES.indexOf(settings.songName)+d+SONG_NAMES.length)%SONG_NAMES.length]; };

// ---------- Pitch detection (autocorrelation) ----------
let analyser=null, audioBuf=null, sampleRate=48000;
async function startMic(){
  const stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
  const ctx = new AudioContext(); sampleRate = ctx.sampleRate;
  const src = ctx.createMediaStreamSource(stream);
  analyser = ctx.createAnalyser(); analyser.fftSize = 4096;
  src.connect(analyser); audioBuf = new Float32Array(analyser.fftSize);
}
function detectMidi(){
  if(!analyser) return null;
  analyser.getFloatTimeDomainData(audioBuf);
  const N = audioBuf.length; let rms=0;
  for(let i=0;i<N;i++) rms+=audioBuf[i]*audioBuf[i];
  rms=Math.sqrt(rms/N); if(rms<0.01) return null;
  const minLag=Math.floor(sampleRate/1400), maxLag=Math.floor(sampleRate/70);
  const W = N - maxLag; let best=-1, bestLag=-1; const c=[];
  for(let lag=minLag; lag<=maxLag; lag++){
    let s=0,e1=0,e2=0;
    for(let i=0;i<W;i+=2){ const a=audioBuf[i], b=audioBuf[i+lag]; s+=a*b; e1+=a*a; e2+=b*b; }
    const v = s/Math.sqrt(e1*e2+1e-9); c[lag]=v;
    if(v>best){best=v;bestLag=lag;}
  }
  if(best<0.6) return null;
  for(let lag=minLag+1; lag<maxLag; lag++){
    if(c[lag]>0.9*best && c[lag]>=c[lag-1] && c[lag]>=c[lag+1]){ bestLag=lag; break; }
  }
  return 69 + 12*Math.log2((sampleRate/bestLag)/440);
}
function matches(det, expected){
  const diff=det-expected, r=Math.round(diff);
  return Math.abs(diff)<0.6 || (((r%12)+12)%12===0 && Math.abs(diff-r)<0.6);
}

// ---------- Three.js / WebXR ----------
const renderer = new THREE.WebGLRenderer({antialias:true, alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.xr.enabled = true;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 50);
scene.add(new THREE.HemisphereLight(0xffe2c4,0x3a3040,1.5));
const key=new THREE.DirectionalLight(0xffd9b0,2.6); key.position.set(1,2,.6); scene.add(key);
const xrCam = ()=> renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const stage = new Stage(scene);

// ---------- Controllers ----------
const controllers = [0,1].map(i=>{
  const c = renderer.xr.getController(i); scene.add(c);
  c.add(new THREE.Mesh(new THREE.SphereGeometry(0.004,16,12), new THREE.MeshBasicMaterial({color:0xffe9cc})));
  const ray = new THREE.Mesh(new THREE.CylinderGeometry(.0008,.0016,1,8).rotateX(-Math.PI/2).translate(0,0,-.5), new THREE.MeshBasicMaterial({color:0xffe9cc,transparent:true,opacity:.6}));
  ray.scale.z=1.5; ray.visible=false; c.add(ray); c.userData.ray=ray;
  c.addEventListener('selectstart', ()=>onTrigger(c));
  c.addEventListener('squeezestart', ()=>{ if(state!=='calib') startCalibration(); });
  return c;
});

// ---------- Panels ----------
function panel(w,h,pw,order){
  const cv=document.createElement('canvas'); cv.width=w; cv.height=h; const tex=canvasTex(cv);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(pw,pw*h/w), new THREE.MeshBasicMaterial({map:tex,transparent:true,depthTest:false,depthWrite:false}));
  m.renderOrder=order; m.visible=false; scene.add(m); return {m,x:cv.getContext('2d'),tex};
}
const say=(x,t,px,py,size,color=INK,align='left',weight=700)=>{ x.font=`${weight} ${size}px ${FONT}`; x.textAlign=align; x.fillStyle=color; x.fillText(t,px,py); };
const box=(x,a,b,w,h,r,c)=>{ x.fillStyle=c; x.beginPath(); x.roundRect(a,b,w,h,r); x.fill(); };

// score, floating beside the highway
const hud=panel(720,300,.24,13); let lastHud='';
function drawHud(o){
  const k=JSON.stringify(o); if(k===lastHud) return; lastHud=k; const x=hud.x; x.clearRect(0,0,720,300);
  box(x,0,0,720,300,34,'rgba(14,11,11,.72)');
  say(x,o.title,36,58,34,INK,'left',600);
  if(o.watch){ say(x,'Watch',36,178,92,INK); } else { say(x,o.acc,36,178,104,INK); const w=x.measureText(o.acc).width; say(x,'%',46+w,178,52,DIM); }
  say(x,String(o.combo),684,178,104,o.combo>=10?'#ffc414':INK,'right'); 
  say(x,o.watch?'follow along':'accuracy',36,222,28,DIM,'left',600); say(x,'in a row',684,222,28,DIM,'right',600);
  if(o.heard) say(x,'hearing '+o.heard,360,222,28,'#8fe3b0','center',600);
  box(x,36,252,648,10,5,'rgba(255,255,255,.16)'); box(x,36,252,Math.max(10,648*o.prog),10,5,HOT);
  hud.tex.needsUpdate=true;
}
// setup instructions and countdown, in front of you
const tip=panel(1024,260,.42,14); let lastTip=null;
function drawTip(title,line){ const k=title+line; if(k===lastTip) return; lastTip=k; const x=tip.x; x.clearRect(0,0,1024,260); tip.m.visible=!!title; if(!title) return;
  box(x,0,0,1024,260,40,'rgba(14,11,11,.86)'); say(x,title,512,108,64,INK,'center'); say(x,line,512,186,38,DIM,'center',600); tip.tex.needsUpdate=true; }
const headPos=V(), tmp=V(); let snap=true;
function follow(m,off,rate){ const c=xrCam(); tmp.copy(off).applyQuaternion(c.quaternion).add(c.position); if(snap){m.position.copy(tmp);} else m.position.lerp(tmp,rate); m.lookAt(c.position); }

// ---------- In-VR menu ----------
const MH=1000, menuP=panel(1024,MH,.56,15), menu=menuP.m; let buttons=[], hoverId=null, menuResult=null;
function drawMenu(){
  const x=menuP.x; x.clearRect(0,0,1024,MH); buttons=[];
  box(x,0,0,1024,MH,44,'rgba(18,14,13,.95)');
  say(x,'FretXR',52,96,60); if(menuResult) say(x,menuResult,972,92,36,'#ffc414','right',600);
  let y=140;
  const row=(label,value,dec,inc,note)=>{ box(x,40,y,944,128,22,'rgba(255,240,220,.06)');
    say(x,label,68,y+(note?56:76),34,INK,'left',600); if(note) say(x,note,68,y+98,24,DIM,'left',600);
    btn(dec,'‹',520,y+20,84,88); btn(inc,'›',884,y+20,84,88);
    let s=36; x.font=`700 ${s}px ${FONT}`; while(x.measureText(value).width>262&&s>20) x.font=`700 ${--s}px ${FONT}`; say(x,value,744,y+76,s,INK,'center'); y+=142; };
  const btn=(id,label,bx,by,w,h,primary)=>{ buttons.push({id,x:bx,y:by,w,h}); const hov=hoverId===id;
    box(x,bx,by,w,h,18,primary?(hov?'#ff8068':HOT):(hov?'#7a675b':'#40352f')); say(x,label,bx+w/2,by+h/2+(h>86&&w<90?20:13),w<90?60:38,primary?'#1a0905':INK,'center'); };
  row('Song',songName(),'songPrev','songNext');
  row('Speed',settings.speed+'%','speedDown','speedUp');
  row('Mode',settings.mode,'modePrev','modeNext',MODE_INFO[settings.mode]);
  row('Notes land',settings.float?'In front':'On the neck','float','float',settings.float?'Bigger, just past your guitar':'Right on your real strings');
  row('Highway angle',settings.tilt+'°','tiltDown','tiltUp');
  btn('realign','Re-align guitar',40,y+8,songActive?300:460,100); if(songActive) btn('restart','Restart',356,y+8,268,100);
  btn('start',songActive?'Resume':'Start',songActive?640:524,y+8,songActive?344:460,100,true);
  menuP.tex.needsUpdate=true;
}
function openMenu(result){
  menuResult=result||null; const c=xrCam(), fwd=V(0,0,-1).applyQuaternion(c.quaternion); fwd.y=0; fwd.normalize();
  menu.position.copy(c.position).addScaledVector(fwd,.75); menu.position.y-=.05; menu.lookAt(c.position);
  menu.visible=true; hud.m.visible=false; drawTip(''); drawMenu(); controllers.forEach(c=>c.userData.ray.visible=true);
}
function closeMenu(){ menu.visible=false; controllers.forEach(c=>c.userData.ray.visible=false); }
const raycaster=new THREE.Raycaster(), tmpM=new THREE.Matrix4();
function menuHit(c){
  tmpM.identity().extractRotation(c.matrixWorld); raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld); raycaster.ray.direction.set(0,0,-1).applyMatrix4(tmpM);
  const h=raycaster.intersectObject(menu)[0]; if(!h||!h.uv) return null; const px=h.uv.x*1024, py=(1-h.uv.y)*MH;
  const b=buttons.find(b=>px>=b.x&&px<=b.x+b.w&&py>=b.y&&py<=b.y+b.h); return {dist:h.distance,id:b?b.id:null};
}
function updateMenuHover(){ let id=null; for(const c of controllers){ const r=menuHit(c); c.userData.ray.scale.z=r?r.dist:1.5; if(r&&r.id) id=r.id; } if(id!==hoverId){ hoverId=id; drawMenu(); } }
function menuAction(id){
  switch(id){
    case 'songPrev': stepSong(-1); songActive=false; break;
    case 'songNext': stepSong(1); songActive=false; break;
    case 'speedDown': settings.speed=Math.max(40,settings.speed-10); songActive=false; break;
    case 'speedUp': settings.speed=Math.min(150,settings.speed+10); songActive=false; break;
    case 'modePrev': settings.mode=MODES[(MODES.indexOf(settings.mode)+2)%3]; break;
    case 'modeNext': settings.mode=MODES[(MODES.indexOf(settings.mode)+1)%3]; break;
    case 'float': settings.float=!settings.float; rebuild(); break;
    case 'tiltDown': settings.tilt=Math.max(0,settings.tilt-5); rebuild(); break;
    case 'tiltUp': settings.tilt=Math.min(80,settings.tilt+5); rebuild(); break;
    case 'realign': closeMenu(); startCalibration(); return;
    case 'start': closeMenu(); songActive?resumeSong():startSong(); return;
    case 'restart': closeMenu(); startSong(); return;
  }
  saveSettings(); menuResult=null; drawMenu();
}

// ---------- Aligning to the real guitar ----------
let state='idle', calibStep=0, calibPts=[], calibCam=null, songActive=false, noteObjs=[], songTime=0, score, detected=null, lastT=0, spb=.6, songEnd=1;
const markers=[];
function startCalibration(){ state='calib'; calibStep=0; calibPts=[]; songActive=false; markers.forEach(m=>scene.remove(m)); markers.length=0; stage.clear(); stage.root.visible=false; hud.m.visible=false; closeMenu(); calibPrompt(); }
function calibPrompt(){ drawTip(...[['Align 1 of 3','Controller tip on the nut, low E string. Pull trigger.'],['Align 2 of 3','Tip on the nut, high E string. Pull trigger.'],['Align 3 of 3','Tip on the 12th fret, middle of the neck. Pull trigger.']][calibStep]); }
function onTrigger(c){
  if(menu.visible){ const r=menuHit(c); if(r&&r.id) menuAction(r.id); return; }
  if(state==='calib'){
    const p=V(); c.getWorldPosition(p); calibPts.push(p);
    const m=new THREE.Mesh(new THREE.SphereGeometry(.005,16,12),new THREE.MeshBasicMaterial({color:0xffc414})); m.position.copy(p); scene.add(m); markers.push(m);
    if(++calibStep<3) calibPrompt(); else { calibCam=xrCam().position.clone(); buildBoard(); state='menu'; openMenu('Aligned'); }
  } else if(state==='playing'){ state='menu'; openMenu('Paused'); }
}
function buildBoard(){
  markers.forEach(m=>scene.remove(m)); markers.length=0;
  const [A,B,C]=calibPts, nut=A.clone().add(B).multiplyScalar(.5), half=C.clone().sub(nut), L=half.length()*2, neck=half.normalize();
  let away=nut.clone().sub(calibCam); away.y=0; away.addScaledVector(neck,-away.dot(neck)); if(away.lengthSq()<1e-6) away.set(0,0,-1); away.normalize();
  const a=THREE.MathUtils.degToRad(settings.tilt), out=away.clone().multiplyScalar(Math.cos(a)).add(V(0,Math.sin(a),0)); out.addScaledVector(neck,-out.dot(neck)).normalize();
  let up=A.clone().sub(B); up.addScaledVector(neck,-up.dot(neck)).addScaledVector(out,-up.dot(out)); if(up.length()<.008) up.set(0,1,0).addScaledVector(neck,-neck.y).addScaledVector(out,-out.y); up.normalize();
  const sp=settings.float?.0185:Math.max(A.distanceTo(B)/5,.0065);
  const origin=nut.clone(); if(settings.float) origin.addScaledVector(away,.085).add(V(0,.07,0));
  stage.build({origin,neck,up,out,L,sp}); stage.root.visible=true;
  hudPos.copy(origin).addScaledVector(neck,-.07).addScaledVector(out,.30).addScaledVector(up,.13);
}
const hudPos=V();
function rebuild(){ if(calibPts.length<3) return; const t=songTime; buildBoard(); if(songActive){ const done=noteObjs.map(n=>n.status==='pending'?'pending':'done'), s=score; makeNotes(); noteObjs.forEach((n,i)=>n.status=done[i]); score=s; songTime=t; } }

// ---------- Song ----------
// split the song into hand positions, so only the frets you need light up
function positions(list){ let i=0; while(i<list.length){ let lo=99,hi=0,j=i; for(;j<list.length;j++){ const f=list[j].f; if(!f) continue; const a=Math.min(lo,f),b=Math.max(hi,f); if(b-a>3) break; lo=a;hi=b; } if(hi===0){lo=1;hi=4} const w=[lo-1,Math.min(22,Math.max(hi,lo+3))]; while(i<j) list[i++].win=w; } }
function makeNotes(){ stage.clear(); const k=settings.speed/100, src=SONGS[songName()]; spb=src.spb/k; const list=src.map(n=>({...n,t:n.t/k+3,dur:n.dur/k})); positions(list); noteObjs=list.map(n=>stage.makeNote(n)); noteObjs.forEach(n=>n.expected=OPEN_MIDI[n.s]+n.f); const e=list.at(-1); songEnd=e.t+e.dur; if(noteObjs[0]) stage.win=[...noteObjs[0].win]; }
function startSong(){ makeNotes(); score={hit:0,miss:0,streak:0,best:0}; songTime=0; songActive=true; resumeSong(); }
function resumeSong(){ state='playing'; hud.m.visible=true; }
function hitNote(n,err,watch){
  score.hit++; score.streak++; score.best=Math.max(score.best,score.streak);
  const w=watch||err<.08?['Perfect','#ffe08a']:err<.18?['Great','#a8f0c0']:['Good','#bcd9ff'];
  stage.hit(n,watch&&score.streak%4?null:w[0],w[1]); if(preview) pluck(n);
  if(n.dur>0) n.status='held'; else { n.status='hit'; stage.hide(n); }
}
function updateSong(dt){
  const mode=preview?'Watch':settings.mode; detected=mode==='Watch'?null:detectMidi();
  let next=songTime+dt; if(mode==='Wait'){ const b=noteObjs.find(n=>n.status==='pending'); if(b&&next>b.t) next=Math.max(songTime,b.t); }
  songTime=next; const now=songTime, want=new Map(); let waiting=false, left=false, focus=null;
  for(const n of noteObjs){
    const d=n.t-now;
    if(n.status==='pending'){ left=true; focus??=n.win;
      if(mode==='Watch'){ if(d<=0) hitNote(n,0,true); }
      else { if(detected!==null&&d<.2&&(mode==='Wait'||d>-.35)&&matches(detected,n.expected)) hitNote(n,Math.abs(d));
        else if(mode==='Wait'&&d<=.001) waiting=true;
        else if(mode==='Play'&&d<-.35){ n.status='miss'; score.miss++; score.streak=0; stage.miss(n); } }
      if(n.status==='pending'){ stage.place(n,d,waiting&&d<=.001); if(n.f&&d<1.3){ const v=1-Math.max(d,0)/1.3,w=want.get(n.f); if(!w||v>w.v) want.set(n.f,{v,s:n.s}); } }
    }
    if(n.status==='held'){ left=true; const rem=n.t+n.dur-now; if(rem<=0){ n.status='hit'; stage.hide(n); } else { stage.hold(n,rem,mode==='Watch'||(detected!==null&&matches(detected,n.expected))); if(n.f) want.set(n.f,{v:.9,s:n.s}); } }
  }
  stage.update(dt,now-3,spb,want,focus);
  const j=score.hit+score.miss;
  drawHud({title:songName(),watch:mode==='Watch',acc:String(j?Math.round(100*score.hit/j):100),combo:score.streak,heard:detected===null?'':noteName(Math.round(detected)),prog:Math.min(1,now/songEnd)});
  drawTip(...(now<3?[String(Math.ceil(3-now)),songName()]:waiting?['','']:['','']));
  if(!left&&!stage.fx.length){ songActive=false; if(preview){ startSong(); return; } state='menu'; openMenu(mode==='Watch'?'Done':`${Math.round(100*score.hit/noteObjs.length)}%, best run ${score.best}`); }
}
const NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
function noteName(m){ return NAMES[((m%12)+12)%12]+(Math.floor(m/12)-1); }

// ---------- Preview (phone or computer, no headset) ----------
let preview=true, neckMesh=null, paused=false, audio=null, sound=false; const eye=V(), look=V(), orbit={x:0,y:0};
function startPreview(){
  preview=true; settings.float=true; camera.position.set(0,1.52,.12);
  calibPts=[V(-.46,1.158,-.36),V(-.458,1.124,-.375),V(-.137,1.121,-.366)]; calibCam=V(0,1.52,.12); buildBoard();
  const [A,B,C]=calibPts, nut=A.clone().add(B).multiplyScalar(.5), neck=C.clone().sub(nut).normalize(), face=B.clone().sub(A).cross(neck).normalize(); if(face.z>0) face.negate();
  if(neckMesh) scene.remove(neckMesh); neckMesh=fakeNeck({nut,neck,face,L:C.distanceTo(nut)*2}); scene.add(neckMesh); snap=true; startSong();
}
function previewCam(dt){
  const tall=camera.aspect<1, cx=V().setFromMatrixPosition(stage.root.matrix).addScaledVector(stageNeck(),stage.fretX((stage.win[0]+stage.win[1])/2)).x, e=snap?1:1-Math.exp(-dt*2.2);
  eye.set(cx+(tall?.05:.13)+orbit.x*.35,(tall?1.50:1.44)+orbit.y*.25,tall?.26:.10); look.set(cx+(tall?.02:.05),tall?1.19:1.20,-.66);
  const wide=stage.fretX(stage.win[1])-stage.fretX(stage.win[0]); eye.sub(look).multiplyScalar(tall?Math.min(.92,.42+wide*3.1):Math.min(.95,.55+wide*2.6)).add(look);
  camera.position.lerp(eye,e); headPos.lerp(look,e); camera.lookAt(headPos); camera.updateMatrixWorld();
}
function pluck(n){ // simple plucked string, preview only
  if(!sound||!audio) return; const f=440*2**((n.expected-69)/12), sr=audio.sampleRate, len=Math.floor(sr*Math.min(2.2,Math.max(.7,n.dur+.4))), N=Math.round(sr/f), buf=audio.createBuffer(1,len,sr), a=buf.getChannelData(0);
  let lp=0; for(let i=0;i<N;i++){ lp=lp*.45+(Math.random()*2-1)*.55; a[i]=lp; } for(let i=N;i<len;i++) a[i]=.4985*(a[i-N]+a[i-N+1]);
  for(let i=0;i<900;i++) a[len-1-i]*=i/900; const s=audio.createBufferSource(), g=audio.createGain(); s.buffer=buf; g.gain.value=.5; s.connect(g).connect(audio.destination); s.start();
}
SONG_NAMES.forEach(n=>$('song').add(new Option(n,n))); $('song').value=songName(); $('speed').textContent=settings.speed+'%';
const setPaused=p=>{ paused=p; $('play').textContent=p?'Play':'Pause'; };
$('play').onclick=()=>setPaused(!paused);
$('song').onchange=e=>{ settings.songName=e.target.value; saveSettings(); setPaused(false); startSong(); };
$('speed').onclick=()=>{ settings.speed=settings.speed>=100?50:settings.speed<75?75:100; $('speed').textContent=settings.speed+'%'; saveSettings(); setPaused(false); startSong(); };
$('sound').onclick=()=>{ sound=!sound; audio??=new AudioContext(); audio.resume(); $('sound').textContent='Sound '+(sound?'on':'off'); };
{ let d=null; const c=renderer.domElement; c.onpointerdown=e=>d=[e.clientX,e.clientY,orbit.x,orbit.y]; addEventListener('pointermove',e=>{ if(d){ orbit.x=Math.max(-1,Math.min(1,d[2]-(e.clientX-d[0])/innerWidth*2)); orbit.y=Math.max(-.6,Math.min(1,d[3]+(e.clientY-d[1])/innerHeight*2)); } }); addEventListener('pointerup',()=>d=null); }
function size(){ if(renderer.xr.isPresenting) return; renderer.setSize(innerWidth,innerHeight); camera.aspect=innerWidth/innerHeight; camera.fov=camera.aspect<1?56:44; camera.updateProjectionMatrix(); }
addEventListener('resize',size); size();

// ---------- Frame loop ----------
function frame(dt){
  if(preview) previewCam(dt);
  if(state==='playing'&&!(preview&&paused)) updateSong(dt); else if(state==='menu'&&stage.root.visible) stage.update(dt,songTime-3,spb,null,null);
  if(menu.visible) updateMenuHover();
  if(hud.m.visible){ if(preview){ const tall=camera.aspect<1; hud.m.scale.setScalar(tall?.62:1); const hh=.8*Math.tan(camera.fov*Math.PI/360),hs=tall?.62:1; tmp.set(-hh*camera.aspect+.135*hs+.008,tall?hh*.68:.13,-.8).applyQuaternion(camera.quaternion).add(camera.position); hud.m.position.copy(tmp); } else { tmp.copy(hudPos).addScaledVector(stageNeck(),stage.fretX(stage.win[0])); hud.m.scale.setScalar(1); hud.m.position.lerp(tmp,snap?1:.08); } hud.m.lookAt(xrCam().position); }
  if(tip.m.visible) follow(tip.m,V(0,preview?.05:.02,-.8),.1);
  snap=false; renderer.render(scene,camera);
}
const stageNeck=()=>V().setFromMatrixColumn(stage.root.matrix,0);
renderer.setAnimationLoop(t=>{ const dt=Math.min((t-lastT)/1000||.016,.05); lastT=t; frame(dt); });
startPreview();

// ---------- Enter mixed reality ----------
const go=$('go'), status=$('status'), IDLE='Preview. Drag to look around.';
status.textContent=IDLE;
navigator.xr?.isSessionSupported('immersive-ar').then(ok=>{ go.hidden=!ok; if(ok) status.textContent='Grab your guitar, then enter mixed reality.'; }).catch(()=>{});
go.onclick=async ()=>{
  let mic=true; try{ if(!analyser) await startMic(); }catch(e){ mic=false; }
  try{
    const session=await navigator.xr.requestSession('immersive-ar',{requiredFeatures:['local-floor'],optionalFeatures:['hand-tracking']});
    renderer.xr.setReferenceSpaceType('local-floor'); renderer.xr.setFramebufferScaleFactor(1.2); await renderer.xr.setSession(session); renderer.xr.setFoveation(.4);
    preview=false; sound=false; $('sound').textContent='Sound off'; scene.remove(neckMesh); drawTip(''); snap=true;
    if(!mic) settings.mode='Watch'; setTimeout(startCalibration,400);
    session.addEventListener('end',()=>{ closeMenu(); markers.forEach(m=>scene.remove(m)); markers.length=0; size(); startPreview(); status.textContent=mic?IDLE:'Mic was blocked, so only Watch mode works.'; });
  }catch(e){ status.textContent='Could not start: '+e.message; }
};
// ---------- Install and offline ----------
let installer=null;
addEventListener('beforeinstallprompt',e=>{ e.preventDefault(); installer=e; $('install').hidden=false; });
$('install').onclick=async()=>{ if(!installer) return; installer.prompt(); await installer.userChoice; installer=null; $('install').hidden=true; };
try{ navigator.serviceWorker?.register('sw.js').catch(()=>{}); }catch(e){}

// used for testing
window.fretxr={seek(t){ renderer.setAnimationLoop(null); while(songTime<t) frame(1/60); frame(1/60); }, act(id){ if(id==='menu'){ state='menu'; openMenu('Paused'); } else menuAction(id); frame(1/60); }, align(pts,cam){ calibPts=pts.map(p=>V(...p)); calibCam=V(...cam); buildBoard(); startSong(); }, get notes(){ return noteObjs.map(n=>n.status); }};
