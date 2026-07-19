import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.169.0/+esm';
import {EffectComposer} from 'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/postprocessing/EffectComposer.js/+esm';
import {RenderPass} from 'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/postprocessing/RenderPass.js/+esm';
import {UnrealBloomPass} from 'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/postprocessing/UnrealBloomPass.js/+esm';
import {OutputPass} from 'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/postprocessing/OutputPass.js/+esm';

const BG=0x04070c, CY=0x67e8f9, CY2=0x2f9ab8, AMBER=0xffb454, VIOLET=0xa78bfa, DIM=0x51626e;
const REDUCED=matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOBILE=matchMedia('(pointer: coarse)').matches||innerWidth<760;
let seed=7; const rnd=()=> (seed=seed*16807%2147483647)/2147483647;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=t=>t*t*(3-2*t);

function wallR(z){
  if(z<0){const t=clamp(-z/2.2,0,1);return 1+1.2*(1-Math.cos(Math.PI*t))/2;}
  const t=clamp(z/8,0,1);return 1+1.7*Math.pow(t,0.72);
}
function nozzleStrips(zmin=-2.2,zmax=8,rings=22,ribs=14){
  const strips=[];
  for(let i=0;i<rings;i++){const z=zmin+(zmax-zmin)*i/(rings-1),r=wallR(z),s=[];
    for(let a=0;a<=48;a++){const t=a/48*Math.PI*2;s.push([Math.cos(t)*r,Math.sin(t)*r,z]);}strips.push(s);}
  for(let j=0;j<ribs;j++){const t=j/ribs*Math.PI*2,s=[];
    for(let i=0;i<=40;i++){const z=zmin+(zmax-zmin)*i/40,r=wallR(z);s.push([Math.cos(t)*r,Math.sin(t)*r,z]);}strips.push(s);}
  return strips;
}
// 2D meridional section: wall contours + characteristic fan from the throat corner
function sectionStrips(){
  const wall=[],fan=[];
  const top=[],bot=[];
  for(let i=0;i<=70;i++){const z=-2.2+10.2*i/70,r=wallR(z);top.push([z,r]);bot.push([z,-r]);}
  wall.push(top,bot);
  const N=10;
  for(let i=0;i<N;i++){
    const a=(75-i*65/(N-1))*Math.PI/180,s=[];
    const L=1/Math.sin(a),dx=Math.cos(a),dy=-Math.sin(a);
    for(let k=0;k<=12;k++)s.push([dx*L*k/12,1+dy*L*k/12]);
    let px=dx*L,py=0;const b=a*0.75,ux=Math.cos(b),uy=Math.sin(b);
    for(let k=0;k<46;k++){px+=ux*0.17;py+=uy*0.17;if(px>8||py>wallR(Math.min(px,8)))break;s.push([px,py]);}
    fan.push(s);
  }
  return {wall,fan};
}
function segsFromStrips(strips,map){
  const out=[];
  for(const s of strips)for(let i=0;i<s.length-1;i++)out.push(...map(s[i]),...map(s[i+1]));
  return new Float32Array(out);
}
function lines(pos,color,opacity=0.85){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  const m=new THREE.LineBasicMaterial({color,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false});
  return new THREE.LineSegments(g,m);
}
function arcStrip(cx,cy,cz,R,a0,a1,n=40){
  const s=[];for(let k=0;k<=n;k++){const a=a0+(a1-a0)*k/n;s.push([cx+Math.cos(a)*R,cy+Math.sin(a)*R,cz]);}return s;
}

function init(canvas){
  let dead=false;
  let renderer;
  try{renderer=new THREE.WebGLRenderer({canvas,antialias:true});}catch(e){return;}
  renderer.setPixelRatio(Math.min(devicePixelRatio,MOBILE?1.5:2));
  renderer.setClearColor(BG,1);
  const scene=new THREE.Scene();
  scene.fog=new THREE.FogExp2(BG,0.026);
  const camera=new THREE.PerspectiveCamera(55,innerWidth/innerHeight,0.1,300);
  renderer.setSize(innerWidth,innerHeight);
  let composer=null,bloomPass=null;
  try{
    composer=new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene,camera));
    bloomPass=new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),0.55,0.45,0.2);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
    composer.setSize(innerWidth,innerHeight);
  }catch(e){composer=null;}

  const accentMats=[];
  const acc=(m)=>{accentMats.push(m.material);return m;};

  // ---- starfield ----
  const MAXSTARS=MOBILE?1400:3200, BASESTARS=MAXSTARS/2;
  const sp=new Float32Array(MAXSTARS*3);
  for(let i=0;i<MAXSTARS;i++){sp[i*3]=(rnd()-0.5)*90;sp[i*3+1]=(rnd()-0.5)*56;sp[i*3+2]=10-rnd()*138;}
  const starsG=new THREE.BufferGeometry();
  starsG.setAttribute('position',new THREE.BufferAttribute(sp,3));
  const stars=new THREE.Points(starsG,new THREE.PointsMaterial({color:0x9fc4d8,size:0.06,transparent:true,opacity:0.7,blending:THREE.AdditiveBlending,depthWrite:false}));
  starsG.setDrawRange(0,BASESTARS);
  scene.add(stars);

  // ---- ch1: hero bell + characteristic net ----
  const bell=acc(lines(segsFromStrips(nozzleStrips(),p=>p),CY2,0.45));
  scene.add(bell);
  const sec=sectionStrips();
  const netStrips=[];
  for(const phi of [0,Math.PI/3,2*Math.PI/3])for(const sgn of [1,-1])
    for(const s of sec.fan)netStrips.push(s.map(([x,y])=>[y*sgn*Math.cos(phi),y*sgn*Math.sin(phi),x]));
  const net=acc(lines(segsFromStrips(netStrips,p=>p),CY,0.9));
  scene.add(net);
  const netVerts=net.geometry.attributes.position.count;

  // ---- ch2: 2D cross-section ----
  const csFan=acc(lines(segsFromStrips(sec.fan,([x,y])=>[(x-2.9)*0.9,y*0.9,0]),CY,0.95));
  const csFan2=acc(lines(segsFromStrips(sec.fan,([x,y])=>[(x-2.9)*0.9,-y*0.9,0]),CY,0.95));
  const csWall=lines(segsFromStrips(sec.wall,([x,y])=>[(x-2.9)*0.9,y*0.9,0]),0xd7ecf5,0.9);
  const csAxis=lines(segsFromStrips([[[-2.2,0],[8,0]]],([x,y])=>[(x-2.9)*0.9,0,0]),DIM,0.4);
  const cs=new THREE.Group();cs.add(csFan,csFan2,csWall,csAxis);cs.position.set(0,0,-14);
  scene.add(cs);
  const csParts=[csFan,csFan2,csWall];
  const csCounts=csParts.map(o=>o.geometry.attributes.position.count);

  // ---- ch3: faint drifting net clone ----
  const drift=acc(lines(segsFromStrips(netStrips,p=>p),CY,0.28));
  drift.position.set(0,0.4,-31);drift.scale.setScalar(1.6);drift.rotation.z=0.5;
  scene.add(drift);

  // ---- ch4: planar vs axisymmetric ----
  const planar=new THREE.Group();
  planar.add(acc(lines(segsFromStrips([...sec.wall,...sec.fan,...sec.fan.map(s=>s.map(([x,y])=>[x,-y]))],([x,y])=>[x,y,0]),CY,0.7)));
  planar.scale.setScalar(0.45);planar.position.set(-5.6,-0.6,-47.5);
  const axi=new THREE.Group();
  axi.add(acc(lines(segsFromStrips(nozzleStrips(),p=>p),CY,0.55)));
  axi.rotation.y=Math.PI/2;axi.scale.setScalar(0.45);axi.position.set(3.6,-0.6,-47.5);
  scene.add(planar,axi);
  const A0=0.10,A1=0.95;
  const arcP=lines(segsFromStrips([arcStrip(0,0,0,1.7,A0,A1,50)],p=>p),0xffffff,0.95);
  arcP.position.set(-5.6,-0.15,-47.5);
  const arcAB=lines(segsFromStrips([arcStrip(0,0,0,1.7,A0,A0+(A1-A0)*0.55,50)],p=>p),0xffffff,0.95);
  arcAB.position.set(3.6,-0.15,-47.5);
  const arcAD=lines(segsFromStrips([arcStrip(0,0,0,1.7,A0+(A1-A0)*0.55,A1,30)],p=>p),DIM,0.35);
  arcAD.position.set(3.6,-0.15,-47.5);
  scene.add(arcP,arcAB,arcAD);
  const arcPN=arcP.geometry.attributes.position.count, arcABN=arcAB.geometry.attributes.position.count;

  // ---- ch5: stability surface + shattering nozzle ----
  function buildGrid(nx,ny){
    const P=(i,j)=>j*(nx+1)+i, segs=[];
    for(let j=0;j<=ny;j++)for(let i=0;i<nx;i++)segs.push([P(i,j),P(i+1,j)]);
    for(let i=0;i<=nx;i++)for(let j=0;j<ny;j++)segs.push([P(i,j),P(i,j+1)]);
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(segs.length*6),3));
    return {g,segs,pts:new Float32Array((nx+1)*(ny+1)*3),nx,ny};
  }
  const G=buildGrid(MOBILE?30:44,MOBILE?20:30);
  function updateGrid(p){
    const {nx,ny}=G;
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const u=i/nx,v=j/ny,o=(j*(nx+1)+i)*3;
      const w=(0.34-0.20*p)*(1.25-0.75*u);
      G.pts[o]=(u-0.5)*22;
      G.pts[o+1]=2.6*Math.exp(-Math.pow((v-0.5)/w,2))*(0.85+0.15*Math.sin(u*9));
      G.pts[o+2]=(v-0.5)*13;
    }
    const a=G.g.attributes.position.array;
    G.segs.forEach((s,k)=>{const o=k*6;
      for(let m=0;m<2;m++){const q=s[m]*3;a[o+m*3]=G.pts[q];a[o+m*3+1]=G.pts[q+1];a[o+m*3+2]=G.pts[q+2];}});
    G.g.attributes.position.needsUpdate=true;
  }
  updateGrid(0);
  const surf=new THREE.LineSegments(G.g,new THREE.LineBasicMaterial({color:AMBER,transparent:true,opacity:0.4,blending:THREE.AdditiveBlending,depthWrite:false}));
  surf.position.set(0,0,-63);scene.add(surf);
  const shards=acc(lines(segsFromStrips(nozzleStrips(0,8,14,10),p=>p),CY,0.7));
  shards.scale.setScalar(0.45);shards.position.set(8.5,2.2,-58);shards.rotation.y=1.2;
  scene.add(shards);
  const shardBase=shards.geometry.attributes.position.array.slice();
  const shardN=shardBase.length/6, shardDirs=new Float32Array(shardN*3);
  for(let i=0;i<shardN*3;i++)shardDirs[i]=(rnd()-0.5)*2;

  // ---- ch6: pareto atlas ----
  const fams=[
    {c:new THREE.Color(CY),f:L=>1.86-0.55*Math.exp(-(L-1)/2.4),lo:2.2,hi:9},
    {c:new THREE.Color(AMBER),f:L=>1.82-0.50*Math.exp(-(L-1)/2.0),lo:1.8,hi:8.4},
    {c:new THREE.Color(VIOLET),f:L=>1.74-0.34*Math.exp(-(L-1)/1.6),lo:1.2,hi:4.4},
  ];
  const cand=[];
  for(const fm of fams)for(let i=0;i<44;i++){
    const L=fm.lo+rnd()*(fm.hi-fm.lo),Cf=fm.f(L)+(rnd()-0.5)*0.03;
    cand.push({L,Cf,c:fm.c});
  }
  cand.forEach(a=>{a.dom=cand.some(b=>b!==a&&b.L<=a.L&&b.Cf>=a.Cf&&(b.L<a.L||b.Cf>a.Cf));});
  const toXZ=c=>[(c.L-5)*1.4,0,-(c.Cf-1.6)*30];
  function ptsObj(list,size,op){
    const pos=new Float32Array(list.length*3),col=new Float32Array(list.length*3);
    list.forEach((c,i)=>{const q=toXZ(c);pos[i*3]=q[0];pos[i*3+1]=0.05;pos[i*3+2]=q[2];col[i*3]=c.c.r;col[i*3+1]=c.c.g;col[i*3+2]=c.c.b;});
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.BufferAttribute(col,3));
    return new THREE.Points(g,new THREE.PointsMaterial({size,vertexColors:true,transparent:true,opacity:op,blending:THREE.AdditiveBlending,depthWrite:false}));
  }
  const atlas=new THREE.Group();
  atlas.add(ptsObj(cand.filter(c=>c.dom),0.22,0.4));
  atlas.add(ptsObj(cand.filter(c=>!c.dom),0.4,1));
  const front=cand.filter(c=>!c.dom).sort((a,b)=>a.L-b.L);
  const rg=new THREE.BufferGeometry();
  rg.setAttribute('position',new THREE.BufferAttribute(new Float32Array(front.flatMap(c=>{const q=toXZ(c);return [q[0],0.12,q[2]];})),3));
  const ridge=new THREE.Line(rg,new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:0.95,blending:THREE.AdditiveBlending,depthWrite:false}));
  atlas.add(ridge);
  atlas.add(lines(segsFromStrips([[[-6.4,0.01,9],[7,0.01,9]],[[-6.4,0.01,9],[-6.4,0.01,-9.5]]],p=>p),DIM,0.5));
  atlas.position.set(0,0,-78);
  scene.add(atlas);
  const ridgeN=front.length;

  // ---- ch7: boundary layer skin + sensitivity bars ----
  const ch7=new THREE.Group();ch7.position.set(0,-0.5,-97);ch7.scale.setScalar(0.8);
  ch7.add(acc(lines(segsFromStrips(nozzleStrips(),p=>p),CY2,0.5)));
  const SK={rings:22,seg:36};
  const skg=new THREE.BufferGeometry();
  {const idx=[];
   for(let i=0;i<SK.rings-1;i++)for(let j=0;j<SK.seg;j++){const a=i*(SK.seg+1)+j;idx.push(a,a+1,a+SK.seg+1,a+1,a+SK.seg+2,a+SK.seg+1);}
   skg.setIndex(idx);
   skg.setAttribute('position',new THREE.BufferAttribute(new Float32Array(SK.rings*(SK.seg+1)*3),3));}
  const skin=new THREE.Mesh(skg,new THREE.MeshBasicMaterial({color:AMBER,transparent:true,opacity:0.13,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,depthWrite:false}));
  ch7.add(skin);
  function updateSkin(p){
    const a=skg.attributes.position.array;let k=0;
    for(let i=0;i<SK.rings;i++){const z=8*i/(SK.rings-1),r=wallR(z)*(0.985-0.22*p*Math.pow(z/8,1.25));
      for(let j=0;j<=SK.seg;j++){const t=j/SK.seg*Math.PI*2;a[k++]=Math.cos(t)*r;a[k++]=Math.sin(t)*r;a[k++]=z;}}
    skg.attributes.position.needsUpdate=true;
  }
  updateSkin(0);
  const barH=[2.0,1.6,0.55,0.4,0.3,0.22,0.15,0.1],barObjs=[];
  barH.forEach((h,i)=>{
    const e=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.55,1,0.55)),
      new THREE.LineBasicMaterial({color:i<2?AMBER:CY2,transparent:true,opacity:i<2?0.9:0.45,blending:THREE.AdditiveBlending,depthWrite:false}));
    e.position.set(-4.2,0.01,10.5-i*1.1);
    ch7.add(e);barObjs.push({e,h});
  });
  scene.add(ch7);

  // ---- camera keys ----
  const K=(px,py,pz,tx,ty,tz)=>({p:new THREE.Vector3(px,py,pz),t:new THREE.Vector3(tx,ty,tz)});
  const keys=[
    K(0,0.3,1.6, 0,0,11),
    K(0,0.45,-6.5, 0,0,-14),
    K(0.3,0.1,-9, -0.2,0,-14),
    K(2.2,1.2,-20, 0,0.4,-30),
    K(-1,0.6,-38, -1,-0.1,-47.5),
    K(0,6.5,-51, 0,0.8,-63),
    K(0,15,-67, 0,0,-79),
    K(6.5,1.8,-84, 0,-0.5,-93),
    K(0,3.5,-114, 0,0.5,-90),
  ];
  const camPos=new THREE.Vector3(),camTgt=new THREE.Vector3();

  // ---- interaction / state ----
  let prog=0,tmx=0,tmy=0,mx=0,my=0;
  addEventListener('mousemove',e=>{tmx=e.clientX/innerWidth*2-1;tmy=-(e.clientY/innerHeight*2-1);},{passive:true});
  addEventListener('resize',()=>{
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
    renderer.setSize(innerWidth,innerHeight);
    if(composer)composer.setSize(innerWidth,innerHeight);
  });
  const scrollProg=()=>{const h=document.documentElement.scrollHeight-innerHeight;return h>0?clamp(scrollY/h,0,1):0;};
  const pc=i=>clamp(prog*8-i,0,1);
  const setRange=(obj,total,p)=>obj.geometry.setDrawRange(0,Math.floor(total*p/2)*2);
  let lastSurf=-1,lastSkin=-1,lastShard=-1;

  function tick(tms){
    if(dead)return;
    if(!canvas.isConnected){
      dead=true;
      try{renderer.dispose();}catch(e){}
      restart();
      return;
    }
    requestAnimationFrame(tick);
    const time=tms/1000,target=scrollProg();
    prog=REDUCED?target:prog+(target-prog)*0.075;
    const x=clamp(prog,0,0.99999)*8,i=Math.floor(x),f=smooth(x-i);
    camPos.lerpVectors(keys[i].p,keys[i+1].p,f);
    camTgt.lerpVectors(keys[i].t,keys[i+1].t,f);
    if(!REDUCED){mx+=(tmx-mx)*0.05;my+=(tmy-my)*0.05;}
    camera.position.set(camPos.x+mx*0.45,camPos.y+my*0.28,camPos.z);
    camera.lookAt(camTgt);
    // timelines
    setRange(net,netVerts,REDUCED?1:Math.min(1,0.1+time/6));
    const p1=smooth(pc(1));
    let acc2=0;csParts.forEach((o,k)=>{const share=csCounts[k];setRange(o,share,clamp(p1*3-k,0,1));acc2+=share;});
    const p3=smooth(pc(3));
    setRange(arcP,arcPN,p3);setRange(arcAB,arcABN,p3);
    arcAD.visible=p3>0.85;
    const p4=pc(4);
    if(Math.abs(p4-lastSurf)>0.004){updateGrid(smooth(p4));lastSurf=p4;}
    if(Math.abs(p4-lastShard)>0.004){
      const j=clamp((p4-0.62)/0.38,0,1),amt=j*j*1.6,a=shards.geometry.attributes.position.array;
      for(let s=0;s<shardN;s++){const o=s*6;
        for(let m=0;m<2;m++)for(let c=0;c<3;c++)a[o+m*3+c]=shardBase[o+m*3+c]+shardDirs[s*3+c]*amt;}
      shards.geometry.attributes.position.needsUpdate=true;lastShard=p4;
    }
    ridge.geometry.setDrawRange(0,Math.max(2,Math.floor(ridgeN*smooth(pc(5)))));
    const p6=smooth(pc(6));
    if(Math.abs(p6-lastSkin)>0.004){updateSkin(p6);lastSkin=p6;}
    barObjs.forEach(({e,h},k)=>{const s=0.05+h*clamp(p6*2.2-k*0.12,0,1);e.scale.y=s;e.position.y=s/2;});
    if(!REDUCED){stars.rotation.z=time*0.004;drift.rotation.z=0.5+time*0.02;}
    if(composer&&bloomEnabled)composer.render();else renderer.render(scene,camera);
    // DOM
    if(!railFill||!railFill.isConnected)railFill=document.getElementById('noz-rail-fill');
    if(!chNum||!chNum.isConnected)chNum=document.getElementById('noz-chnum');
    if(railFill)railFill.style.height=(target*100).toFixed(2)+'%';
    if(chNum){const n=String(clamp(Math.floor(target*8)+1,1,8)).padStart(2,'0');if(chNum.textContent!==n)chNum.textContent=n;}
  }

  // ---- DOM bindings ----
  let railFill=null,chNum=null;
  const io=new IntersectionObserver(es=>es.forEach(e=>{
    if(e.isIntersecting){e.target.style.animation='none';void e.target.offsetWidth;e.target.style.animation='nozShimmer 0.9s cubic-bezier(0.22,0.61,0.36,1)';}
  }),{threshold:0.4});
  const cio=new IntersectionObserver(es=>es.forEach(e=>{
    if(!e.isIntersecting)return;
    const el=e.target;cio.unobserve(el);
    const val=parseFloat(el.dataset.count),dec=+(el.dataset.decimals||0);
    const pre=el.dataset.prefix||'',suf=el.dataset.suffix||'',t0=performance.now();
    (function step(){
      const t=clamp((performance.now()-t0)/1400,0,1),e2=1-Math.pow(1-t,3);
      el.textContent=pre+(val*e2).toFixed(dec)+suf;
      if(t<1&&!REDUCED)requestAnimationFrame(step);else el.textContent=pre+val.toFixed(dec)+suf;
    })();
  }),{threshold:0.5});
  function bindDom(){
    railFill=railFill||document.getElementById('noz-rail-fill');
    chNum=chNum||document.getElementById('noz-chnum');
    document.querySelectorAll('[data-shimmer]:not([data-b])').forEach(el=>{el.dataset.b=1;io.observe(el);});
    document.querySelectorAll('[data-count]:not([data-b])').forEach(el=>{el.dataset.b=1;cio.observe(el);});
  }
  bindDom();
  const bi=setInterval(bindDom,600);setTimeout(()=>clearInterval(bi),12000);

  // ---- tweaks ----
  let bloomEnabled=true;
  function applyTweaks(){
    const t=window.__NOZ_TWEAKS||{};
    const a=t.accent||'#67e8f9';
    accentMats.forEach(m=>m.color.set(a));
    document.querySelectorAll('[data-accent]').forEach(el=>{
      if(el.dataset.accent==='bg'){el.style.background=a;el.style.boxShadow='0 0 8px '+a;}
      else el.style.color=a;
    });
    starsG.setDrawRange(0,Math.floor(BASESTARS*(t.density??1)));
    bloomEnabled=t.bloom??true;
  }
  applyTweaks();
  addEventListener('noz-tweaks',applyTweaks);
  requestAnimationFrame(tick);
}
// Wait until the canvas exists and stays connected for several frames.
function restart(){
  let last=null,stable=0;
  (function wait(){
    const c=document.getElementById('noz-canvas');
    if(c&&c.isConnected&&c===last){stable++;}else{stable=0;last=c;}
    if(c&&stable>=8)init(c);else requestAnimationFrame(wait);
  })();
}
restart();
