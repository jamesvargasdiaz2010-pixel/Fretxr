// Everything you can see during a song: highway, string gate, notes, trails, sparks.
import * as THREE from 'three';
export const COLORS={6:0xff4034,5:0xffc414,4:0x2c9cff,3:0xff7d1c,2:0x37dd70,1:0xb866ff};
export const HWY=1.5, LEAD=2.4;
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z), ADD=THREE.AdditiveBlending;
const FONT='Chakra,system-ui,sans-serif';
const shader=(uniforms,vs,fs,extra={})=>new THREE.ShaderMaterial({uniforms,vertexShader:vs,fragmentShader:fs,transparent:true,depthWrite:false,side:THREE.DoubleSide,...extra});
const UVV='varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const LINE='float ln(float d,float w){float a=fwidth(d);return (1.-smoothstep(w,w+a*1.3,d))*min(1.,w/max(a*.6,1e-6)+.25);}';

export function canvasTex(cv){const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t}
const texts={};
export function textTex(s,color='#fff',weight=700){
  const k=s+color+weight; if(texts[k]) return texts[k];
  const c=document.createElement('canvas'),x=c.getContext('2d'),f=`${weight} 96px ${FONT}`; x.font=f;
  c.width=Math.ceil(x.measureText(s).width)+40; c.height=128; x.font=f; x.textAlign='center'; x.textBaseline='middle';
  x.fillStyle=color; x.fillText(s,c.width/2,68);
  const t=canvasTex(c); t.userData={r:c.width/c.height}; return texts[k]=t;
}
function roundRect(P,w,h,r){r=Math.min(r,w/2,h/2);const x=-w/2,y=-h/2;P.moveTo(x+r,y);P.lineTo(x+w-r,y);P.quadraticCurveTo(x+w,y,x+w,y+r);P.lineTo(x+w,y+h-r);P.quadraticCurveTo(x+w,y+h,x+w-r,y+h);P.lineTo(x+r,y+h);P.quadraticCurveTo(x,y+h,x,y+h-r);P.lineTo(x,y+r);P.quadraticCurveTo(x,y,x+r,y);return P}

export class Stage{
  // local axes: x = along the neck, y = up through the strings, z = toward the player
  constructor(scene){
    this.root=new THREE.Group(); this.root.matrixAutoUpdate=false; scene.add(this.root);
    this.win=[0,5]; this.time=0; this.notes=[]; this.fx=[]; this.vib=[0,0,0,0,0,0]; this.lane=Array.from({length:24},()=>({g:0,c:new THREE.Color(0)}));
  }
  fretX(f){return this.L*(1-2**(-f/12))}
  midX(f){return (this.fretX(f-1)+this.fretX(f))/2}
  strY(s){return (s-3.5)*this.sp}            // low E on top, the way you see it looking down
  build({origin,neck,up,out,L,sp}){
    Object.assign(this,{L,sp}); this.mir=neck.clone().cross(up).dot(out)<0?1:-1; this.clear(); this.root.clear();
    this.root.matrix.makeBasis(neck,up,out.clone().negate()).setPosition(origin); this.root.matrixWorldNeedsUpdate=true;
    this.floor=-3.5*sp-.006; const W=this.fretX(22);
    const u=this.u={L:{value:L},win:{value:new THREE.Vector2(0,5)},t:{value:0},beat:{value:.6},g:{value:new Float32Array(24)},c:{value:this.lane.map(l=>l.c)},vib:{value:new Float32Array(6)},sp:{value:sp},col:{value:[6,5,4,3,2,1].map(s=>new THREE.Color().setHex(COLORS[s],THREE.LinearSRGBColorSpace))},now:{value:0}};
    const plane=(w,h)=>{const g=new THREE.PlaneGeometry(w,h);return g};
    const POS='varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
    // ---- glass highway
    const hg=plane(W,HWY); hg.translate(W/2,HWY/2,0);
    const hw=this.hw=new THREE.Mesh(hg,shader(u,POS,LINE+`
      varying vec2 p;uniform float L,t,beat;uniform vec2 win;uniform float g[24];uniform vec3 c[24];
      void main(){
        float f=-12.*log2(max(1.-p.x/L,.01)),id=ceil(f),v=p.y/${HWY.toFixed(2)};
        float fw=L*.05776*(1.-p.x/L), e=min(fract(f),1.-fract(f))*fw;
        float in_=smoothstep(win.x-1.2,win.x,f)*(1.-smoothstep(win.y,win.y+1.2,f));
        float far=1.-smoothstep(.45,1.,v);
        int i=int(clamp(id,0.,23.)); float gl=g[i]; vec3 lc=c[i];
        vec3 col=mix(vec3(.018,.05,.062),vec3(.03,.10,.115),mod(id,2.)*.7);
        float a=mix(.13,.80,in_);
        float lane=gl*(.10+.62*pow(1.-v,2.2)); col+=lc*lane; 
        float fr=ln(e,.00055); col=mix(col,vec3(.62,.80,.82),fr*mix(.10,.42,in_)); a=max(a,fr*.25);
        float b=(v*${LEAD.toFixed(2)}+t)/beat, bd=abs(fract(b+.5)-.5)*beat*${(HWY/LEAD).toFixed(4)};
        float down=1.-step(.5,mod(floor(b+.5),4.));
        float bl=ln(bd,mix(.0007,.0016,down))*in_; col=mix(col,vec3(.98,.90,.76),bl*mix(.16,.5,down));
        col+=vec3(1.,.72,.45)*exp(-v*26.)*.30*in_;
        gl_FragColor=vec4(col,a*far);
      }`)); hw.rotation.x=-Math.PI/2; hw.position.y=this.floor; hw.renderOrder=1; this.root.add(hw);
    // ---- rails on both sides of the lit frets
    this.rails=[0,1].map(()=>{const g=new THREE.PlaneGeometry(.012,HWY);g.translate(0,HWY/2,0);const m=new THREE.Mesh(g,shader({},UVV,`varying vec2 q;void main(){float d=abs(q.x-.5)*2.;float a=(smoothstep(.22,.10,d)+exp(-d*d*9.)*.35)*(1.-smoothstep(.3,1.,q.y));gl_FragColor=vec4(mix(vec3(1.,.42,.22),vec3(1.,.92,.8),smoothstep(.25,.0,d)),a);}`,{blending:ADD}));m.rotation.x=-Math.PI/2;m.position.y=this.floor+.0008;m.renderOrder=2;this.root.add(m);return m});
    // ---- strings and frets you play through
    const H=6*sp+.012, gg=plane(W+.03,H); gg.translate(W/2-.015,0,0);
    const gate=new THREE.Mesh(gg,shader(u,POS,LINE+`
      varying vec2 p;uniform float L,sp,now;uniform vec2 win;uniform float vib[6];uniform vec3 col[6];
      void main(){
        float f=-12.*log2(max(1.-p.x/L,.01));
        float in_=smoothstep(win.x-.9,win.x-.05,f)*(1.-smoothstep(win.y+.05,win.y+.9,f));
        float fw=L*.05776*(1.-p.x/L), e=min(fract(f),1.-fract(f))*fw;
        vec3 c=vec3(0.);float a=0.;
        float inside=step(abs(p.y),2.95*sp);
        float fr=ln(e,.0005)*inside*step(-.0005,p.x); c=vec3(.80,.86,.86); a=fr*mix(.12,.5,in_);
        float nut=(1.-smoothstep(.0014,.0024,abs(p.x)))*inside; c=mix(c,vec3(1.,.95,.85),nut); a=max(a,nut*.9);
        for(int i=0;i<6;i++){
          float y=(2.5-float(i))*sp, amp=vib[i]*sp*.20;
          float w=mix(.0011,.0006,float(i)/5.), d=abs(p.y-y);
          float wob=amp*sin(3.14159*clamp(p.x/L,0.,1.));
          float blur=(1.-smoothstep(wob,wob+.0012,d))*step(.02,vib[i])*.45;
          float s=max(ln(d,w),blur), h=exp(-d*d/(sp*sp*.035))*(.16+vib[i]*.8);
          vec3 sc=mix(col[i],vec3(1.),.18+vib[i]*.4);
          float k=mix(.30,1.,in_);
          c=mix(c,sc,clamp(s+h,0.,1.)); a=max(a,(s+h*.8)*k);
        }
        gl_FragColor=vec4(c,a);
      }`)); gate.renderOrder=6; this.root.add(gate);
    // ---- fret numbers standing at the front edge
    this.nums=[]; for(let f=1;f<=22;f++){const t=textTex(String(f),'#fff3df');const m=new THREE.Mesh(new THREE.PlaneGeometry(t.userData.r,1),new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false}));
      m.position.set(this.midX(f),this.floor+.004,.016);m.rotation.x=-.6;m.renderOrder=7;m.userData.s=0;this.root.add(m);this.nums.push(m)}
    this.initParts(); this.pool=[];
  }
  // ---- notes
  gemGeo(w){ const k=w.toFixed(3); this.geos??={}; const h=this.sp*.86; return this.geos[k+h]??=(()=>{const g=new THREE.ExtrudeGeometry(roundRect(new THREE.Shape(),w-.005,h-.005,h*.32),{depth:.007,bevelEnabled:true,bevelThickness:.0026,bevelSize:.0025,bevelSegments:4,curveSegments:8});g.translate(0,0,-.007);return g})() }
  gemMat(s){ this.mats??={}; const c=s?new THREE.Color().setHex(COLORS[s],THREE.LinearSRGBColorSpace):new THREE.Color(.17,.15,.15);
    return this.mats[s]??=shader({c:{value:c},hot:{value:0}},`varying vec3 n,w,o;void main(){n=normal;o=position;vec4 m=modelViewMatrix*vec4(position,1.);w=normalize(-m.xyz);n=normalize(normalMatrix*normal);gl_Position=projectionMatrix*m;}`,
    `varying vec3 n,w,o;uniform vec3 c;void main(){vec3 N=normalize(n);float nv=max(dot(N,w),0.);
      float key=max(dot(N,normalize(vec3(-.35,.85,.45))),0.), h=pow(max(dot(N,normalize(normalize(vec3(-.35,.85,.45))+w)),0.),42.);
      vec3 k=c*(.34+.62*key)+c*c*.22; k+=vec3(1.,.96,.9)*h*.75; k+=mix(c,vec3(1.),.45)*pow(1.-nv,2.6)*.75;
      gl_FragColor=vec4(k,1.);}`,{transparent:false,depthWrite:true,side:THREE.FrontSide}) }
  makeNote(n){
    const o={...n,status:'pending'}, open=n.f===0, [lo,hi]=n.win, x0=this.fretX(lo),x1=this.fretX(hi);
    const w=open?x1-x0-.006:(this.fretX(n.f)-this.fretX(n.f-1))*.84;
    o.x=open?(x0+x1)/2:this.midX(n.f); o.y=this.strY(n.s); o.w=w; o.hue=new THREE.Color().setHex(COLORS[n.s],THREE.LinearSRGBColorSpace);
    const g=o.g=new THREE.Group(), h=this.sp*.86; g.position.set(o.x,o.y,0); g.visible=false; this.root.add(g);
    const gem=o.gem=new THREE.Mesh(this.gemGeo(w),this.gemMat(n.s)); if(open) gem.scale.y=.42; gem.renderOrder=4; g.add(gem);
    const t=textTex(String(n.f)); const lb=o.lb=new THREE.Mesh(new THREE.PlaneGeometry(t.userData.r,1),new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false})); const ls=Math.min(h*(open?1.0:1.55),w/t.userData.r*1.25); lb.scale.set(ls*this.mir,ls,1); lb.position.z=.0034; lb.renderOrder=5; g.add(lb);
    const halo=o.halo=new THREE.Mesh(new THREE.PlaneGeometry(w+.05,h+.05),shader({c:{value:o.hue},b:{value:new THREE.Vector2(w/2,h/2*(open?.42:1))},s:{value:new THREE.Vector2(w+.05,h+.05)},a:{value:.42}},UVV,`varying vec2 q;uniform vec3 c;uniform vec2 b,s;uniform float a;void main(){vec2 d=abs((q-.5)*s)-b+.004;float r=length(max(d,0.));gl_FragColor=vec4(c,exp(-r*150.)*a*(1.-smoothstep(.018,.026,r)));}`,{blending:ADD})); halo.position.z=-.009; halo.renderOrder=3; g.add(halo);
    // stem and landing patch, so you can tell which fret it is over
    const sh=o.y-this.floor, stem=new THREE.Mesh(new THREE.PlaneGeometry(.0018,sh),new THREE.MeshBasicMaterial({color:COLORS[n.s],transparent:true,opacity:.45,depthWrite:false})); stem.position.set(0,-sh/2,-.004); stem.renderOrder=2; if(!open) g.add(stem);
    const pad=new THREE.Mesh(new THREE.PlaneGeometry(w*1.05,.03),shader({c:{value:o.hue}},UVV,`varying vec2 q;uniform vec3 c;void main(){vec2 d=abs(q-.5)*2.;gl_FragColor=vec4(c,(1.-smoothstep(.3,1.,d.x))*(1.-smoothstep(.0,1.,d.y))*.5);}`,{blending:ADD})); pad.rotation.x=-Math.PI/2; pad.position.set(0,-sh+.001,0); pad.renderOrder=2; g.add(pad);
    // sustain trail
    if(n.dur>0){ const len=n.dur/LEAD*HWY, tw=Math.min(w*.52,.02), geo=new THREE.PlaneGeometry(tw,len,1,1); geo.translate(0,len/2,0);
      o.trail=new THREE.Mesh(geo,shader({c:{value:o.hue},z0:{value:0},len:{value:len},hot:{value:0},now:this.u.now},UVV,`varying vec2 q;uniform vec3 c;uniform float z0,len,hot,now;void main(){
        float z=z0+q.y*len; if(z<0.||z>${HWY.toFixed(2)})discard; float d=abs(q.x-.5)*2.;
        float edge=smoothstep(.70,.80,d)*(1.-smoothstep(.93,1.,d)), body=1.-smoothstep(.9,1.,d);
        float flow=.5+.5*sin(z*46.+now*(5.+hot*16.));
        vec3 k=c*(.42+.22*flow)+edge*mix(c,vec3(1.),.55)+hot*(1.-d)*mix(c,vec3(1.,.95,.85),.7)*(.45+.5*exp(-z*9.));
        gl_FragColor=vec4(k,body*(.62+edge*.38)*(1.-smoothstep(.45,1.,z/${HWY.toFixed(2)}))*(1.-smoothstep(.97,1.,q.y)));}`)); o.trail.rotation.x=-Math.PI/2; o.trail.position.set(o.x,o.y,0); o.trail.renderOrder=3; o.trail.visible=false; this.root.add(o.trail); }
    // landing frame that closes in on the target
    const fw=w,fh=h*(open?.6:1), S=roundRect(new THREE.Shape(),fw+.004,fh+.004,fh*.4); S.holes.push(roundRect(new THREE.Path(),fw+.0012,fh+.0012,fh*.36));
    o.ring=new THREE.Mesh(new THREE.ShapeGeometry(S,6),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,depthWrite:false,side:THREE.DoubleSide})); o.ring.material.color.setHex(COLORS[n.s]).lerp(new THREE.Color(1,1,1),.35); o.ring.position.set(o.x,o.y,.002); o.ring.visible=false; o.ring.renderOrder=8; this.root.add(o.ring);
    this.notes.push(o); return o;
  }
  place(o,dt,waiting){ // dt = seconds until it lands
    const k=Math.max(dt,0)/LEAD, on=dt<=LEAD; o.g.visible=on; if(o.trail){o.trail.visible=on;o.trail.material.uniforms.z0.value=dt/LEAD*HWY;o.trail.position.z=-dt/LEAD*HWY;}
    if(!on) return; o.g.position.z=-HWY*k;
    const near=1-Math.min(k/.75,1), born=Math.min((1-k)*6,1); o.g.scale.setScalar(born); o.halo.material.uniforms.a.value=(.22+.4*near)*born*(waiting?1.3+.5*Math.sin(this.u.now.value*9):1);
    const r=Math.min(Math.max(dt,0)/.9,1); o.ring.visible=dt<.9; o.ring.scale.setScalar(1+r*1.1); o.ring.material.opacity=(1-r)*.95;
  }
  hold(o,left,strong){ // ringing note: gem stays put, trail burns down
    o.g.visible=true;o.g.position.z=0;o.ring.visible=false; const u=o.trail.material.uniforms; u.z0.value=(left-o.dur)/LEAD*HWY;o.trail.position.z=-u.z0.value; u.hot.value+=((strong?1:0)-u.hot.value)*.25; o.trail.visible=true;
    o.halo.material.uniforms.a.value=strong?.85:.25; if(strong){this.vib[6-o.s]=Math.max(this.vib[6-o.s],.75); if(Math.random()<.6) this.spark(o,1,.55)}
  }
  hide(o){o.g.visible=o.ring.visible=false;if(o.trail)o.trail.visible=false}
  miss(o){o.gem.material=this.gemMat(0);o.halo.visible=false;o.ring.visible=false;o.lb.material.opacity=.35;if(o.trail)o.trail.visible=false;o.age=0;this.fx.push({life:.5,t:0,step:(p,dt)=>{o.g.position.y-=dt*.12;o.g.scale.setScalar(1-p*.9);},end:()=>this.hide(o)})}
  hit(o,word,wc){
    this.vib[6-o.s]=1; if(o.f>0) this.lane[o.f].g=1.6; this.spark(o,22,1);
    const S=roundRect(new THREE.Shape(),o.w+.008,this.sp*.8,.006); S.holes.push(roundRect(new THREE.Path(),o.w+.003,this.sp*.8-.005,.005));
    const m=new THREE.Mesh(new THREE.ShapeGeometry(S,6),new THREE.MeshBasicMaterial({color:COLORS[o.s],transparent:true,blending:ADD,depthWrite:false,side:THREE.DoubleSide})); m.position.set(o.x,o.y,.004); m.renderOrder=9; this.add(m,.32,p=>{m.scale.set(1+p*.7,1+p*2.2,1);m.material.opacity=(1-p)**2});
    const fl=new THREE.Mesh(new THREE.PlaneGeometry(o.w+.09,.13),shader({c:{value:o.hue},a:{value:1}},UVV,`varying vec2 q;uniform vec3 c;uniform float a;void main(){vec2 d=(q-.5)*2.;float r=dot(d,d);float g=exp(-r*5.)*(1.-smoothstep(.6,1.,r)),s=exp(-abs(d.y)*22.)*(1.-smoothstep(.2,1.,abs(d.x)));gl_FragColor=vec4(mix(c,vec3(1.,.96,.88),exp(-r*22.)*.85),(g*.55+s*.6)*a);}`,{blending:ADD})); fl.position.set(o.x,o.y,.006); fl.renderOrder=9; this.add(fl,.22,p=>{fl.material.uniforms.a.value=(1-p)**1.5;fl.scale.setScalar(.8+p*.35)});
    if(word){const t=textTex(word,wc);const w=new THREE.Mesh(new THREE.PlaneGeometry(t.userData.r,1),new THREE.MeshBasicMaterial({map:t,transparent:true,depthTest:false,depthWrite:false}));w.renderOrder=12;const x=o.f?o.x:this.fretX((this.win[0]+this.win[1])/2);this.add(w,.75,p=>{const s=.024*(p<.12?.6+p/.12*.5:1.1-Math.min((p-.12)*.6,.1));w.scale.set(s*this.mir,s,1);w.position.set(x,3.6*this.sp+.012+p*.03,0);w.material.opacity=1-Math.max(0,(p-.55)/.45)})}
  }
  add(m,life,step){this.root.add(m);step(0);this.fx.push({life,t:0,step,end:()=>{this.root.remove(m);m.geometry.dispose();m.material.dispose()}})}
  // ---- sparks: one instanced mesh of tiny streaks
  initParts(){const N=this.N=220,g=new THREE.BoxGeometry(1,1,1);this.sp3=new THREE.InstancedMesh(g,new THREE.MeshBasicMaterial({blending:ADD,transparent:true,depthWrite:false}),N);this.sp3.frustumCulled=false;this.sp3.renderOrder=10;this.parts=Array.from({length:N},()=>({t:1,l:0,p:V(),v:V(),c:new THREE.Color()}));this.pi=0;const c=new THREE.Color(0);for(let i=0;i<N;i++)this.sp3.setColorAt(i,c);this.root.add(this.sp3)}
  spark(o,n,pow){for(let i=0;i<n;i++){const s=this.parts[this.pi++%this.N];s.t=0;s.l=.22+Math.random()*.4;s.p.set(o.x+(Math.random()-.5)*Math.min(o.w,.05),o.y,.002);s.v.set((Math.random()-.5)*.62,.12+Math.random()*.55,(Math.random()-.35)*.5).multiplyScalar(pow);s.c.copy(o.hue).lerp(new THREE.Color(1,.93,.8),Math.random()*.8)}}
  clear(){for(const o of this.notes){for(const m of[o.g,o.ring,o.trail])if(m)this.root.remove(m)}this.notes=[];for(const f of this.fx)f.end();this.fx=[];this.lane.forEach(l=>l.g=0)}
  // want: Map fret -> {v,s}; focus: [lo,hi] frets to light up
  update(dt,time,beat,want,focus){
    if(!this.u) return; const u=this.u,e=1-Math.exp(-dt*5); u.now.value+=dt; u.t.value=time; u.beat.value=beat;
    if(focus){this.win[0]+=(focus[0]-this.win[0])*e;this.win[1]+=(focus[1]-this.win[1])*e}
    u.win.value.set(...this.win); this.rails.forEach((r,i)=>r.position.x=this.fretX(this.win[i]));
    for(let f=1;f<=22;f++){const l=this.lane[f],w=want?.get(f);if(w)l.c.setHex(COLORS[w.s],THREE.LinearSRGBColorSpace);l.g+=((w?w.v:0)-l.g)*(1-Math.exp(-dt*9));u.g.value[f]=l.g;
      const inn=f>this.win[0]+.5&&f<this.win[1]+.5,m=this.nums[f-1],mark=[3,5,7,9,12,15,17,19,21].includes(f);m.userData.s+=((inn?1:0)-m.userData.s)*e;const k=m.userData.s,s0=.014+k*.010+Math.min(l.g,1)*.004,mx=Math.min(1,(this.fretX(f)-this.fretX(f-1))*(k>.5?.92:2)/(s0*m.geometry.parameters.width*.72)),s=s0*mx;m.scale.set(s*this.mir,s,1);m.material.opacity=(mark?.5:.0)*(1-k)+k*(.72+.28*Math.min(l.g,1))}
    for(let i=0;i<6;i++){this.vib[i]*=Math.exp(-dt*4.5);u.vib.value[i]=this.vib[i]}
    for(let i=this.fx.length;i--;){const f=this.fx[i];f.t+=dt;if(f.t>=f.life){f.end();this.fx.splice(i,1)}else f.step(f.t/f.life,dt)}
    const M=new THREE.Matrix4(),Q=new THREE.Quaternion(),X=V(1,0,0),D=V(),C=new THREE.Color();
    this.parts.forEach((s,i)=>{s.t+=dt;const k=1-s.t/s.l;if(k<=0){M.makeScale(0,0,0)}else{s.v.y-=1.5*dt;s.v.multiplyScalar(1-dt*1.6);s.p.addScaledVector(s.v,dt);D.copy(s.v).normalize();Q.setFromUnitVectors(X,D);M.compose(s.p,Q,V(.002+s.v.length()*.015,.0007,.0007));this.sp3.setColorAt(i,C.copy(s.c).multiplyScalar(k))}this.sp3.setMatrixAt(i,M)});
    this.sp3.instanceMatrix.needsUpdate=this.sp3.instanceColor.needsUpdate=true;
  }
}
// A guitar neck to stand in for your real one on a phone or computer
export function fakeNeck({nut,neck,face,L}){
  const g=new THREE.Group(); g.matrixAutoUpdate=false; g.matrix.makeBasis(neck,face.clone().cross(neck).normalize(),face).setPosition(nut);
  const M=(c,r=.5,m=0)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m}), add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m}, d=f=>L*(1-2**(-f/12));
  const taper=(len,a,b,t)=>{const s=new THREE.Shape();s.moveTo(0,-a/2);s.lineTo(len,-b/2);s.lineTo(len,b/2);s.lineTo(0,a/2);const e=new THREE.ExtrudeGeometry(s,{depth:t,bevelEnabled:true,bevelSize:.0015,bevelThickness:.0015,bevelSegments:3});return e};
  add(taper(d(22)+.01,.043,.056,.006),M(0x3a2217,.55),0,0,.001); add(taper(d(22),.040,.052,.015),M(0xb98247,.35),0,0,-.016);
  for(let f=1;f<=22;f++)add(new THREE.CylinderGeometry(.0011,.0011,.044+.012*d(f)/d(22),6),M(0xd8d8d0,.25,.9),d(f),0,.009);
  add(new THREE.BoxGeometry(.004,.044,.006),M(0xf0e8d8),0,0,.009);
  for(const f of[3,5,7,9,12,15,17,19,21])for(const y of f===12?[-.012,.012]:[0]){const c=add(new THREE.CircleGeometry(.0032,20),M(0xf3ead6),(d(f)+d(f-1))/2,y,.0090)}
  for(let i=0;i<6;i++){const m=add(new THREE.CylinderGeometry(.0006-.00006*i,.0006-.00006*i,L+.1,5),M(0xe6dccb,.3,.8),L/2-.05,-.0175+.007*i,.0115);m.rotation.z=Math.PI/2}
  const hs=new THREE.Shape();hs.moveTo(0,-.022);hs.bezierCurveTo(-.03,-.03,-.05,-.036,-.17,-.030);hs.quadraticCurveTo(-.19,0,-.175,.022);hs.bezierCurveTo(-.10,.05,-.04,.042,0,.022);add(new THREE.ExtrudeGeometry(hs,{depth:.012,bevelEnabled:true,bevelSize:.002,bevelThickness:.002}),M(0xc08a4c,.35),0,0,-.012);
  for(let i=0;i<6;i++)add(new THREE.CylinderGeometry(.004,.004,.012,14),M(0xdddddd,.2,1),-.035-i*.023,.026-(i>3?(i-3)*.004:0),.006).rotation.x=Math.PI/2;
  return g;
}
