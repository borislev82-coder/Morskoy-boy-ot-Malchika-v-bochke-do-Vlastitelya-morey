/* Battleship V8 renderer: textured hulls, orthographic camera and buoyancy. */
'use strict';
window.Naval3D=(()=>{
 const cv=document.createElement('canvas');let gl;try{gl=cv.getContext('webgl',{alpha:false,antialias:true,preserveDrawingBuffer:true});}catch(_){}const cpu=document.createElement('canvas'),cc=cpu.getContext('2d');
 const common=`uniform vec2 uView,uOrigin,uCameraYaw,uPivot;uniform float uScale,uSin,uCos,uDepth;vec4 camera(vec3 p){vec2 d=p.xy-uPivot;p.xy=vec2(dot(d,uCameraYaw),dot(d,vec2(-uCameraYaw.y,uCameraYaw.x)));return vec4(2.*(uOrigin.x+p.x*uScale)/uView.x-1.,1.-2.*(uOrigin.y+(p.y*uSin-p.z*uCos)*uScale)/uView.y,-(p.y*uCos+p.z*uSin)/uDepth,1.);}`;
 const waves=`uniform float uFlat;float sea(vec2 p,float t){return (1.-uFlat)*(.044*sin(dot(p,vec2(1.65,1.08))-t*1.35)+.027*sin(dot(p,vec2(-.91,2.75))-t*1.75)+.014*sin(dot(p,vec2(4.2,-2.15))-t*2.5)+.006*sin(dot(p,vec2(7.7,3.5))-t*3.1));}`;
 const WV=`attribute vec2 aXY;uniform float uTime;varying vec3 vP;${common}${waves}void main(){vec3 p=vec3(aXY,sea(aXY,uTime));vP=p;gl_Position=camera(p);}`;
 const WF=`precision mediump float;uniform float uTime,uSin,uCos,uGrid;uniform vec2 uBoard,uCameraYaw;uniform sampler2D uMask,uOcean;varying vec3 vP;${waves}
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
 float fine(vec2 p,float t){return .0028*sin(dot(p,vec2(23.1,9.7))-t*4.)+.0018*sin(dot(p,vec2(-13.3,27.2))-t*4.8)+.0012*sin(dot(p,vec2(39.4,-16.3))-t*5.4);}
 void main(){vec2 p=vP.xy;float h=sea(p,uTime),e=.015;float dx=(sea(p+vec2(e,0),uTime)-h+fine(p+vec2(e,0),uTime)-fine(p,uTime))/e;float dy=(sea(p+vec2(0,e),uTime)-h+fine(p+vec2(0,e),uTime)-fine(p,uTime))/e;vec3 n=normalize(vec3(-dx,-dy,1.));vec3 light=normalize(vec3(-.55,-.4,.85));vec3 view=vec3(-uCameraYaw.y*uCos,uCameraYaw.x*uCos,uSin);vec3 halfv=normalize(light+view);float fres=pow(1.-max(dot(n,view),0.),3.);float shade=max(dot(n,light),0.);vec3 col=mix(vec3(.025,.17,.235),vec3(.065,.32,.405),clamp(shade*.72+h*1.8,0.,1.));col=mix(col,vec3(.29,.49,.57),fres*.65);vec2 uv=1.-abs(mod(p/10.,2.)-1.);vec3 detail=texture2D(uOcean,uv).rgb;col=mix(col,detail*(.70+.55*shade),.53);col+=vec3(.76,.84,.81)*pow(max(dot(n,halfv),0.),48.)*.53;
 float coarse=noise(p*13.+vec2(uTime*.11,-uTime*.07));float crest=smoothstep(.044,.086,h)*smoothstep(.55,.82,coarse);float inside=step(0.,p.x)*step(0.,p.y)*step(p.x,uBoard.x)*step(p.y,uBoard.y);float d=mix(1.,texture2D(uMask,clamp(p/uBoard,vec2(0.001),vec2(.999))).r,inside);float edge=(1.-smoothstep(.02,.23,d))*step(.001,d);float ring=.5+.5*sin(d*65.-uTime*3.);float foam=clamp(crest*.55+edge*ring*smoothstep(.32,.78,noise(p*27.-uTime*.15))*.76,0.,.8);col=mix(col,vec3(.79,.91,.91),foam);if(uGrid>.5&&inside>.5){vec2 g=min(fract(p),1.-fract(p));col=mix(col,vec3(.65,.84,.87),.26*(1.-smoothstep(.008,.018,min(g.x,g.y))));}gl_FragColor=vec4(col,1.);}`;
 const MV=`attribute vec3 aP,aN,aC;attribute vec2 aUV,aRef;attribute float aConfidence;uniform vec2 uYaw,uTilt;uniform vec3 uCenter;varying vec3 vN,vC,vP;varying vec2 vUV,vRef;varying float vConfidence;${common}vec3 orient(vec3 v){v.xy=mat2(uYaw.x,uYaw.y,-uYaw.y,uYaw.x)*v.xy;float a=uTilt.x,b=uTilt.y;v.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*v.yz;v.xz=mat2(cos(b),-sin(b),sin(b),cos(b))*v.xz;return v;}void main(){vec3 p=orient(aP)+uCenter;vP=p;vN=orient(aN);vC=aC;vUV=aUV;vRef=aRef;vConfidence=aConfidence;gl_Position=camera(p);}`;
 const bumpExt=gl&&gl.getExtension("OES_standard_derivatives");
 const MF=(bumpExt?"#extension GL_OES_standard_derivatives : enable\n#define BUMP 1\n":"")+`precision mediump float;uniform sampler2D uAtlas,uProps,uReference;uniform float uReferenceReady;uniform float uAlpha,uTime,uSin,uCos;uniform vec2 uCameraYaw;varying vec3 vN,vC,vP;varying vec2 vUV,vRef;varying float vConfidence;${waves}
 void main(){if(vP.z<sea(vP.xy,uTime)-.018)discard;vec3 n=normalize(vN),light=normalize(vec3(-.55,-.4,.85)),view=vec3(-uCameraYaw.y*uCos,uCameraYaw.x*uCos,uSin);vec3 tex=vec3(1.);float rough=.85,spec=.08;
 if(vUV.x>=0.){tex=texture2D(uAtlas,vUV).rgb;vec3 mat=texture2D(uProps,vUV).rgb;rough=mat.g;spec=mat.b;
 #ifdef BUMP
 vec3 dp1=dFdx(vP),dp2=dFdy(vP);vec2 dt1=dFdx(vUV),dt2=dFdy(vUV);vec3 t=cross(dp2,n)*dt1.x+cross(n,dp1)*dt2.x;vec3 b=cross(dp2,n)*dt1.y+cross(n,dp1)*dt2.y;float tl=length(t),bl=length(b);if(tl>0.000001&&bl>0.000001){vec2 delta=vec2(1./2048.,0.);vec2 lo=floor(vUV*8.)/8.+vec2(1./2048.);vec2 hi=lo+vec2(1./8.-2./2048.);float dx=texture2D(uProps,clamp(vUV+delta,lo,hi)).r-texture2D(uProps,clamp(vUV-delta,lo,hi)).r;float dy=texture2D(uProps,clamp(vUV+delta.yx,lo,hi)).r-texture2D(uProps,clamp(vUV-delta.yx,lo,hi)).r;n=normalize(n-0.65*(dx*t/tl+dy*b/bl));}
 #endif
 }
 float lit=.67+.33*max(dot(n,light),0.);float shine=pow(max(dot(n,normalize(light+view)),0.),mix(78.,10.,rough))*spec*(1.-rough)*.16;vec3 base=tex*vC*lit+vec3(shine);if(vConfidence>0.001&&uReferenceReady>0.5){vec4 art=texture2D(uReference,vRef);base=mix(base,art.rgb*(.93+.07*max(dot(n,light),0.)),art.a*vConfidence);}gl_FragColor=vec4(base,uAlpha);}`;
 function prog(v,f){const p=gl.createProgram();for(const [type,src]of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));gl.attachShader(p,s);}gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p;}
 let wp,mp;if(gl)try{wp=prog(WV,WF);mp=prog(MV,MF);}catch(e){console.error(e);gl=null;}
 const un=(p,n)=>gl.getUniformLocation(p,n),attr=(p,n)=>gl.getAttribLocation(p,n);function f(p,n,v){gl.uniform1f(un(p,n),v);}function v2(p,n,x,y){gl.uniform2f(un(p,n),x,y);}function v3(p,n,x,y,z){gl.uniform3f(un(p,n),x,y,z);}
 const loading=[];
 function loadTexture(img, sources, apply) {
   const task=new Promise(resolve=>{
     let next=0;
     function attempt() {
       if(next>=sources.length) { resolve(false); return; }
       img.onload=()=>{
         try { apply(); resolve(true); } catch(error) { console.warn("Texture upload failed",error); attempt(); }
       };
       img.onerror=attempt;
       img.src=sources[next++];
     }
     attempt();
   });
   loading.push(task);
 }
 function uploadTexture(unit,texture,source) {
   if(!gl) return;
   const limit=gl.getParameter(gl.MAX_TEXTURE_SIZE);
   if(source.width>limit || source.height>limit) {
     const scaled=document.createElement("canvas");
     const ratio=Math.min(limit/source.width,limit/source.height);
     scaled.width=Math.round(source.width*ratio); scaled.height=Math.round(source.height*ratio);
     scaled.getContext("2d").drawImage(source,0,0,scaled.width,scaled.height);
     source=scaled;
   }
   gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D,texture);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
 }
 const atlas=gl?gl.createTexture():null;const aimg=new Image(),ac=document.createElement('canvas');ac.width=ac.height=MATERIAL_SIZE;const actx=ac.getContext('2d');let pixels=null;
 if(gl){gl.bindTexture(gl.TEXTURE_2D,atlas);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([165,128,83,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);}
 const materialFallback = new Image();
 loadTexture(materialFallback,[MATERIAL_PREVIEW],()=>{
   if(!pixels) {
     actx.drawImage(materialFallback,0,0,MATERIAL_SIZE,MATERIAL_SIZE);
     pixels=actx.getImageData(0,0,MATERIAL_SIZE,MATERIAL_SIZE).data;
     if(gl) uploadTexture(gl.TEXTURE0,atlas,materialFallback);
   }
 });
 loadTexture(aimg,[MATERIAL_IMAGE],()=>{
   actx.drawImage(aimg,0,0,MATERIAL_SIZE,MATERIAL_SIZE);
   pixels=actx.getImageData(0,0,MATERIAL_SIZE,MATERIAL_SIZE).data;
   if(gl) uploadTexture(gl.TEXTURE0,atlas,aimg);
 });
 const propsTex=gl?gl.createTexture():null,propsImg=new Image();if(gl){gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,propsTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([128,190,45,255]));for(const [key,value] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,key,value);loadTexture(propsImg,[MATERIAL_PROPERTIES],()=>uploadTexture(gl.TEXTURE3,propsTex,propsImg));}
 const oceanImg=new Image(),waterTex=gl?gl.createTexture():null,oc=document.createElement('canvas');oc.width=oc.height=512;const octx=oc.getContext('2d');let oceanPixels=null;
 if(gl){gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,waterTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([24,85,115,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);}
 loadTexture(oceanImg,['./assets/fleet3d/ocean.jpg'],()=>{octx.drawImage(oceanImg,0,0,512,512);oceanPixels=octx.getImageData(0,0,512,512).data;if(gl) uploadTexture(gl.TEXTURE2,waterTex,oc);});
 const wcanvas=document.createElement('canvas'),wc=wcanvas.getContext('2d');wcanvas.width=wcanvas.height=384;
 const maskTex=gl?gl.createTexture():null;let maskKey='';const waterBuffer=gl?gl.createBuffer():null,dynamic=gl?gl.createBuffer():null;let waterKey='',waterCount=0,cam=null;
 const white=[1,1,1],steel=[.54,.57,.59],brass=[.69,.48,.20],wood=[.65,.44,.26],dark=[.14,.19,.21],skin=[.78,.56,.39],navy=[.12,.21,.29],linen=[.76,.73,.61];
 const sub=(a,b)=>a.map((x,i)=>x-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>{let d=Math.hypot(...a)||1;return a.map(x=>x/d);};
 function uv(mat,u,v){if(!mat||!MATERIALS[mat])return[-1,-1];let [i,j]=MATERIALS[mat];return[(i+(.015+.97*u))/8,(j+(.015+.97*v))/8];}
 class Mesh{constructor(){this.a=[];}tri(a,b,c,mat,col=white,coords=[[0,0],[1,0],[1,1]]){const n=norm(cross(sub(b,a),sub(c,a)));for(let i=0;i<3;i++)this.a.push(...[a,b,c][i],...n,...col,...uv(mat,...coords[i]));}quad(a,b,c,d,mat,col=white,uvs=[[0,0],[1,0],[1,1],[0,1]]){this.tri(a,b,c,mat,col,[uvs[0],uvs[1],uvs[2]]);this.tri(a,c,d,mat,col,[uvs[0],uvs[2],uvs[3]]);}}
 function box(m,x,y,z,w,h,d,mat='metal',col=white,top=mat){const a=[x-w/2,y-h/2,z],b=[x+w/2,y-h/2,z],c=[x+w/2,y+h/2,z],e=[x-w/2,y+h/2,z],A=[a[0],a[1],z+d],B=[b[0],b[1],z+d],C=[c[0],c[1],z+d],E=[e[0],e[1],z+d];m.quad(A,B,C,E,top,col);m.quad(a,b,B,A,mat,col);m.quad(b,c,C,B,mat,col);m.quad(c,e,E,C,mat,col);m.quad(e,a,A,E,mat,col);}
 function cylinder(m,x,y,z,r,h,mat='metal',col=white,top=mat,n=16,ry=r,r2=r){const c=[x,y,z+h];for(let i=0;i<n;i++){let a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n;let p=[x+r*Math.cos(a),y+ry*Math.sin(a),z],q=[x+r*Math.cos(b),y+ry*Math.sin(b),z],P=[x+r2*Math.cos(a),y+ry*r2/r*Math.sin(a),z+h],Q=[x+r2*Math.cos(b),y+ry*r2/r*Math.sin(b),z+h];m.quad(p,q,Q,P,mat,col,[[i/n,1],[(i+1)/n,1],[(i+1)/n,0],[i/n,0]]);m.tri(c,P,Q,top,col,[[.5,.5],[.5+.48*Math.cos(a),.5+.48*Math.sin(a)],[.5+.48*Math.cos(b),.5+.48*Math.sin(b)]]);}}
 function tube(m,a,b,r,col=white,mat=null,n=10){let d=norm(sub(b,a)),e=norm(cross(d,Math.abs(d[2])>.9?[1,0,0]:[0,0,1])),f=norm(cross(d,e));function pt(p,t){return p.map((v,i)=>v+r*(Math.cos(t)*e[i]+Math.sin(t)*f[i]));}for(let i=0;i<n;i++){let t=i*Math.PI*2/n,s=(i+1)*Math.PI*2/n;m.quad(pt(a,t),pt(a,s),pt(b,s),pt(b,t),mat,col);m.tri(b,pt(b,t),pt(b,s),mat,col);}}
 function ellipsoid(m,x,y,z,rx,ry,rz,col,mat=null){const p=(a,b)=>[x+rx*Math.cos(a)*Math.sin(b),y+ry*Math.sin(a)*Math.sin(b),z+rz*Math.cos(b)];for(let j=0;j<5;j++)for(let i=0;i<9;i++){let a=i*2*Math.PI/9,b=(i+1)*2*Math.PI/9,t=j*Math.PI/5,s=(j+1)*Math.PI/5;m.quad(p(a,t),p(a,s),p(b,s),p(b,t),mat,col);}}
 function lathe(m,x,y,profile,mat,top,scale=1){const N=36;for(let j=0;j<profile.length-1;j++){let [r,z]=profile[j],[rr,zz]=profile[j+1];for(let i=0;i<N;i++){let a=2*Math.PI*i/N,b=2*Math.PI*(i+1)/N;const p=[x+r*Math.cos(a),y+r*Math.sin(a),z],q=[x+r*Math.cos(b),y+r*Math.sin(b),z],P=[x+rr*Math.cos(a),y+rr*Math.sin(a),zz],Q=[x+rr*Math.cos(b),y+rr*Math.sin(b),zz];const u=i/N,v=(i+1)/N;const M=j===profile.length-2?top:mat;m.tri(p,q,Q,M,white,[[u,j/(profile.length-1)],[v,j/(profile.length-1)],[v,(j+1)/(profile.length-1)]]);m.tri(p,Q,P,M,white,[[u,j/(profile.length-1)],[v,(j+1)/(profile.length-1)],[u,(j+1)/(profile.length-1)]]);}}}
 function barrel(m){
 const pr=[[.265,-.18],[.307,-.145],[.344,-.055],[.371,.075],[.378,.15],[.366,.235],[.342,.31],[.301,.378],[.289,.405]];
 lathe(m,0,0,pr,'barrelSide','barrelSide');
 function radius(z){for(let i=1;i<pr.length;i++)if(z<=pr[i][1]){const [a,h]=pr[i-1],[b,H]=pr[i];return a+(b-a)*(z-h)/(H-h);}return pr.at(-1)[0];}
 for(const z of [-.132,.015,.218,.352]){const lo=z-.016,hi=z+.016;lathe(m,0,0,[[radius(lo)+.001,lo],[radius(lo)+.009,lo+.003],[radius(hi)+.009,hi-.003],[radius(hi)+.001,hi]],'iron_rough','iron_rough');}
 // Inset wooden lid and a raised circular rim, no oversized metal plug.
 cylinder(m,0,0,.376,.279,.013,'barrelSide',white,'barrelTop',36);
 lathe(m,0,0,[[.301,.378],[.293,.405],[.268,.405],[.268,.389]],'barrelSide','barrelSide');
 cylinder(m,.075,-.045,.389,.032,.014,'barrelTop',white,'barrelTop',20);
 }
 function outlineBoat(w,h){let a=w/2-.065,b=h/2-.065,pts=[];for(let i=0;i<40;i++){let t=i*2*Math.PI/40;let sx=Math.cos(t),sy=Math.sin(t);if(w>h)pts.push([a*sx,b*sy*(.38+.62*Math.abs(sy)**.35)]);else pts.push([a*sx*(.38+.62*Math.abs(sx)**.35),b*sy]);}return pts;}
 function hullPoly(m,P,z=.13,mat='metal',deck='deck',open=false){const n=P.length,inner=P.map(([x,y])=>[x*.86,y*.86]),xs=P.map(p=>p[0]),ys=P.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),duv=p=>[(p[0]-x0)/(x1-x0),(p[1]-y0)/(y1-y0)];for(let i=0;i<n;i++){let j=(i+1)%n;let a=P[i],b=P[j],c=inner[j],d=inner[i];m.quad([a[0]*.82,a[1]*.82,-.11],[b[0]*.82,b[1]*.82,-.11],[b[0],b[1],z],[a[0],a[1],z],mat,white,[[i/n,1],[(i+1)/n,1],[(i+1)/n,0],[i/n,0]]);if(open){m.quad([a[0],a[1],z],[b[0],b[1],z],[c[0],c[1],z],[d[0],d[1],z],'trim');m.quad([d[0],d[1],z],[c[0],c[1],z],[c[0],c[1],.035],[d[0],d[1],.035],'boatWood',white,[[i/n,0],[(i+1)/n,0],[(i+1)/n,1],[i/n,1]]);m.tri([0,0,.036],[d[0],d[1],.036],[c[0],c[1],.036],deck,white,[duv([0,0]),duv(d),duv(c)]);}else m.tri([0,0,z],[a[0],a[1],z],[b[0],b[1],z],deck,white,[duv([0,0]),duv(a),duv(b)]);}}
 function maskHull(m,s,z=.17,mat='metal',deck='deck') {
   const {grid,width,height}=s;
   for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
     if(grid[y][x]!=='1') continue;
     const west=grid[y][x-1]!=='1',east=grid[y][x+1]!=='1';
     const north=grid[y-1]?.[x]!=='1',south=grid[y+1]?.[x]!=='1';
     const l=x-width/2+(west?.055:0),r=x+1-width/2-(east?.055:0);
     const t=y-height/2+(north?.055:0),b=y+1-height/2-(south?.055:0);
     const corners=[[l,t],[r,t],[r,b],[l,b]];
     m.quad(...corners.map(p=>[...p,z]),deck);
     for(const [i,exposed] of [north,east,south,west].entries()) {
       if(!exposed) continue;
       const a=corners[i],q=corners[(i+1)%4];
       const inward=[[0,1],[-1,0],[0,-1],[1,0]][i];
       const at=(p,inset,level)=>[p[0]+inward[0]*inset,p[1]+inward[1]*inset,level];
       m.quad(at(a,.13,-.14),at(q,.13,-.14),at(q,.018,-.025),at(a,.018,-.025),'redHull');
       m.quad(at(a,.018,-.025),at(q,.018,-.025),at(q,0,z-.045),at(a,0,z-.045),mat);
       m.quad(at(a,0,z-.045),at(q,0,z-.045),[...q,z],[...a,z],'iron_cast');
       tube(m,[...a,z+.015],[...q,z+.015],.013,brass);
     }
   }
 }

 // Cross-sections are in hull space. The keel stays below the positive-Z deck.
 function layeredHull(m, outline, pivot, top, side, deck, trim, cabinStripe=false) {
   const levels=[[-.17,.66,'redHull'],[.015,.89,side]];
   if(cabinStripe) levels.push([top*.42,.97,trim],[top*.61,1,side],[top*.82,1,trim]);
   else levels.push([top-.061,1,trim]);
   levels.push([top,1,side]);
   const at=(p,k,z)=>[pivot[0]+(p[0]-pivot[0])*k,pivot[1]+(p[1]-pivot[1])*k,z];
   const x0=Math.min(...outline.map(p=>p[0])),x1=Math.max(...outline.map(p=>p[0]));
   const y0=Math.min(...outline.map(p=>p[1])),y1=Math.max(...outline.map(p=>p[1]));
   const uvDeck=p=>[(p[0]-x0)/(x1-x0),(p[1]-y0)/(y1-y0)];
   for(const [i,a] of outline.entries()) {
     const b=outline[(i+1)%outline.length];
     for(let j=0;j<levels.length-1;j++) {
       const [z,k,material]=levels[j],[nextZ,nextK]=levels[j+1];
       m.quad(at(a,k,z),at(b,k,z),at(b,nextK,nextZ),at(a,nextK,nextZ),material);
     }
     m.tri([...pivot,top],[...a,top],[...b,top],deck,white,[uvDeck(pivot),uvDeck(a),uvDeck(b)]);
     m.tri([...pivot,-.17],at(b,.68,-.17),at(a,.68,-.17),'redHull');
     tube(m,[...a,top+.022],[...b,top+.022],.019,brass,trim,8);
   }
 }

 function fittedHull(length,beam) {
   const stations=[[-.50,.025],[-.43,.42],[-.30,.76],[-.15,.94],[.07,1],[.25,.94],[.39,.76],[.48,.40],[.50,.14]];
   const right=stations.map(([station,fullness])=>[beam/2*fullness,length*station]);
   return right.concat(right.slice().reverse().map(([x,y])=>[-x,y]));
 }

 function squareCanvas(m,y,z,span,height,material,brace) {
   const c=Math.cos(brace),s=Math.sin(brace);
   const turn=(x,depth,level)=>[x*c+depth*s,y-x*s+depth*c,level];
   function point(u,v) {
     const belly=Math.sin(u*Math.PI)*Math.sin(v*Math.PI);
     return turn((u-.5)*span*(.83+.17*v),-(.19+.10*span)*belly-.06*v,z-height*v+.06*Math.sin(u*Math.PI)*v);
   }
   for(let i=0;i<8;i++) for(let j=0;j<4;j++) {
     const u=i/8,v=j/4,U=(i+1)/8,V=(j+1)/4;
     m.quad(point(u,v),point(u,V),point(U,V),point(U,v),material,white,[[u,v],[u,V],[U,V],[U,v]]);
   }
   tube(m,turn(-span*.45,0,z),turn(span*.45,0,z),.016,wood,'oak_warm',8);
 }

 const sailingStyles={
   12:{deck:.16,rig:'viking',height:.96,brace:.63,side:'oak_warm',stripe:'oak_dark',canvas:'archiveDrakkar'},
   13:{deck:.44,height:1.45,brace:.96,side:'oak_black',stripe:'brass',gallery:.26,canvas:'archiveFrigate'},
   14:{deck:.42,rig:'turtle',height:1.10,brace:.77,side:'oak_warm',stripe:'oak_black',canvas:'archiveTurtle'},
   16:{deck:.17,rig:'canoe',height:.8,brace:.5,side:'oak_warm',stripe:'brass'},
   21:{deck:.30,rig:'lateen',height:1.32,brace:.72,side:'oak_dark',stripe:'brass',gallery:.18},
   22:{deck:.32,rig:'lateen',height:1.10,brace:.66,side:'oak_warm',stripe:'redHull',gallery:.19},
   23:{deck:.29,height:1.60,brace:.81,side:'oak_black',stripe:'paint_white',gallery:.095,canvas:'archiveClipper'},
   24:{deck:.46,rig:'carrack',height:1.63,brace:.92,side:'oak_dark',stripe:'brass',gallery:.50,canvas:'archiveCarrack'},
   26:{deck:.40,height:1.39,brace:.85,side:'oak_warm',stripe:'oak_black',gallery:.34},
   27:{deck:.39,height:1.40,brace:.88,side:'oak_tar',stripe:'brass',gallery:.21},
   28:{deck:.44,height:1.50,brace:.90,side:'navy',stripe:'redHull',gallery:.26},
   32:{deck:.46,rig:'carrack',height:1.56,brace:.88,side:'oak_dark',stripe:'redHull',gallery:.41},
   36:{deck:.50,rig:'carrack',height:1.55,brace:.91,side:'oak_tar',stripe:'brass',gallery:.44},
   38:{deck:.52,rig:'carrack',height:1.64,brace:.90,side:'oak_dark',stripe:'brass',gallery:.52}
 };

 function pennant(m,y,z,color,x=0) {
   m.tri([x,y,z],[x+.22,y+.04,z-.055],[x,y,z-.112],null,color);
   m.tri([x+.22,y+.04,z-.055],[x+.36,y+.09,z-.078],[x+.09,y+.005,z-.10],null,color);
 }

 function lateenCanvas(m, y, deck, height, span) {
   const peak=[0,y-.36*span,deck+height], clew=[span*.56,y+.41*span,deck+height*.27];
   const tack=[-span*.23,y-.47*span,deck+height*.23];
   const middle=[span*.18,y-.06*span,deck+height*.51];
   m.tri(peak,tack,middle,'canvas_aged',white,[[.1,0],[0,1],[.5,.59]]);
   m.tri(peak,middle,clew,'canvas_aged',white,[[.1,0],[.5,.59],[1,1]]);
   m.tri(tack,clew,middle,'canvas_aged',white,[[0,1],[1,1],[.5,.59]]);
   tube(m,peak,clew,.016,wood,'oak_warm',8);
 }

 function placeHull(target,source,alongRow,x=0,y=0) {
   for(let i=0;i<source.a.length;i+=11) {
     const p=source.a.slice(i,i+11);
     if(alongRow) {
       [p[0],p[1]]=[p[1],-p[0]];
       [p[3],p[4]]=[p[4],-p[3]];
     }
     p[0]+=x;
     p[1]+=y;
     target.a.push(...p);
   }
 }

 function sailingHull(m,s) {
   const style=sailingStyles[s.number];
   const longship=['viking','canoe'].includes(style.rig);
   const length=Math.max(s.width,s.height)-.16;
   const beam=Math.max(.84,Math.min(Math.min(s.width,s.height)-.16,length*(longship?.27:.51)));
   const deck=style.deck;
   const hull=new Mesh();
   const outline=fittedHull(length,beam);
   layeredHull(hull,outline,[0,0],deck,style.side,'deck_honey',style.stripe,!longship);
   const masts=longship||style.rig==='turtle'?[[-.06,1]]:style.rig==='lateen'?[[-.21,1],[.23,.72]]:[[-.27,.86],[-.035,1],[.24,.72]];
   for(const [offset,relativeHeight] of masts) {
     const y=offset*length;
     const mastHeight=style.height*relativeHeight;
     if(style.rig==='canoe') break;
     tube(hull,[0,y,deck],[0,y,deck+mastHeight],.027,wood,'oak_warm');
     if(longship) {
       squareCanvas(hull,y-.028,deck+mastHeight*.94,beam*1.56,mastHeight*.61,style.canvas,style.brace);
     } else if(style.rig==='turtle') {
       squareCanvas(hull,y-.028,deck+mastHeight*.94,beam*.75,mastHeight*.72,style.canvas,style.brace);
     } else if(style.rig==='lateen') {
       lateenCanvas(hull,y,deck,mastHeight,beam*1.4);
       pennant(hull,y,deck+mastHeight+.09,[.70,.13,.09]);
     } else {
       const sailWidth=Math.min(beam*1.84,length*.42);
       const material=style.rig==='carrack'&&offset!==-.035?'canvas_aged':style.canvas??'canvas_aged';
       squareCanvas(hull,y-.028,deck+mastHeight*.62,sailWidth,mastHeight*.40,material,style.brace);
       squareCanvas(hull,y-.062,deck+mastHeight*.85,sailWidth*.81,mastHeight*.25,'canvas_plain',style.brace);
       squareCanvas(hull,y-.108,deck+mastHeight*.99,sailWidth*.59,mastHeight*.16,'canvas_plain',style.brace);
       pennant(hull,y,deck+mastHeight+.11,style.rig==='carrack'?[.73,.12,.07]:[.16,.31,.51]);
       tube(hull,[0,y,deck+mastHeight*.89],[0,y+length*.17,deck+.025],.009,wood,'rope_hemp',6);
       for(const side of [-1,1]) tube(hull,[0,y,deck+mastHeight*.82],[side*beam*.42,y+length*.08,deck],.009,wood,'rope_hemp',6);
     }
     box(hull,0,y+length*.07,deck,beam*.33,length*.055,.035,'wood_braced');
   }
   if(longship) {
     for(const sign of [-1,1]) {
       tube(hull,[0,sign*length*.42,deck],[0,sign*length*.50,deck+.27],.048,wood,'oak_warm');
       tube(hull,[0,sign*length*.50,deck+.27],[0,sign*length*.49,deck+.38],.042,wood,'oak_warm');
     }
     for(let i=-4;i<=4;i++) {
       const y=i*length*.083;
       box(hull,0,y,deck,.68*beam,.073,.045,'wood_braced');
       for(const side of [-1,1]) {
         const x=side*beam*.41;
         tube(hull,[x,y,deck+.04],[x+side*.32,y+.25,.07],.014,wood,'oak_warm',6);
         if(style.rig==='viking') tube(hull,[x,y,deck+.065],[x+side*.035,y,deck+.065],.085,
           i%2?[.64,.17,.11]:[.83,.68,.34],'oak_warm',12);
       }
     }
   } else if(style.rig==='turtle') {
     const plates=8;
     for(let i=0;i<plates;i++) {
       const y=((i+.5)/plates-.5)*length*.74;
       box(hull,0,y,deck,beam*.74,length*.085,.20,'armor_steel');
       for(const x of [-beam*.24,0,beam*.24]) cylinder(hull,x,y,deck+.20,.031,.055,'iron_cast',white,'brass',8);
     }
     for(const side of [-1,1]) tube(hull,[side*beam*.38,-length*.20,deck],[side*beam*.42,-length*.46,deck+.24],.054,wood,'brass');
   } else {
     const aft=length*.365;
     const gallery=style.gallery;
     box(hull,0,aft,deck,beam*.68,length*.17,gallery,'oak_warm',white,'deck_honey');
     rail(hull,0,aft,deck+gallery,beam*.70,length*.15);
     if(style.rig==='carrack') box(hull,0,-length*.34,deck,beam*.54,length*.13,gallery*.74,'oak_dark',white,'deck_honey');
     for(const x of [-beam*.23,0,beam*.23]) {
       box(hull,x,aft+length*.086,deck+gallery*.28,beam*.13,.022,gallery*.43,'brass');
       box(hull,x,aft+length*.088,deck+gallery*.34,beam*.085,.026,gallery*.28,null,[.19,.27,.34]);
     }
     const tip=[0,-length*.51,deck+.17];
     tube(hull,[0,-length*.39,deck],tip,.024,wood,'oak_warm');
     hull.tri([0,-length*.26,deck+.91],[0,-length*.33,deck+.25],tip,'canvas_aged');
     const ports=Math.max(3,Math.min(7,Math.floor(length*1.3)));
     for(const side of [-1,1]) for(let j=-ports;j<=ports;j++) {
       const y=(j/ports)*length*.32,beamAtPort=beam*.5*(1-.28*(Math.abs(j)/ports)**1.7);
       const x=side*beamAtPort;
       box(hull,x,y,deck*.48,.031,.114,.106,style.stripe);
       box(hull,x+side*.019,y,deck*.53,.016,.077,.063,'oak_black');
       if(style.rig==='lateen') tube(hull,[x,y,deck*.91],[x+side*.31,y+.26,.05],.012,wood,'oak_warm',6);
     }
   }
   placeHull(m,hull,s.width>s.height);
 }

 const steelShips={
   5:{deck:.31,length:1.88,beam:1.73,towers:2,stack:1,side:'armor_rust'},
   35:{deck:.37,towers:1,stack:2,side:'armor_steel'},
   37:{deck:.37,towers:2,stack:2,side:'steel_riveted'},
   40:{deck:.39,towers:2,stack:2,side:'armor_steel'}
 };

 function wheelhouse(m,x,y,z,w,h) {
   box(m,x,y,z,w,h,.17,'navy',white,'deck_weathered');
   box(m,x,y,z+.17,w*.79,h*.67,.24,'steel_light',white,'steel_riveted');
   box(m,x,y,z+.41,w*.87,h*.72,.042,'armor_steel');
   for(const i of [-2,-1,0,1,2]) {
     box(m,x+i*w*.137,y-h*.343,z+.285,w*.10,.019,.068,'iron_cast');
     box(m,x+i*w*.137,y-h*.357,z+.30,w*.08,.012,.045,null,[.20,.35,.39]);
   }
   tube(m,[x,y,z+.45],[x,y,z+.75],.019,steel,'steel_riveted',8);
   tube(m,[x-w*.29,y,z+.67],[x+w*.29,y,z+.67],.011,steel,'steel_riveted',8);
 }

 function steamship(m,s) {
   const style=steelShips[s.number],hull=new Mesh();
   const length=style.length??Math.max(s.width,s.height)-.13;
   const beam=style.beam??Math.min(s.width,s.height)*.85;
   const deck=style.deck;
   layeredHull(hull,fittedHull(length,beam),[0,0],deck,style.side,'deck_honey','iron_cast',true);
   wheelhouse(hull,0,-length*.16,deck,beam*.49,length*.18);
   for(let i=0;i<style.stack;i++) {
     const y=length*(.03+i*.13), radius=Math.min(.15,beam*.115);
     cylinder(hull,0,y,deck,radius*.93,.42,'brass',white,'iron_cast',16,.94*radius,radius*1.03);
     cylinder(hull,0,y,deck+.392,radius*1.05,.055,'iron_cast',white,'iron_cast',16);
     cylinder(hull,0,y,deck+.448,radius*.76,.006,null,[.095,.089,.085],null,16);
   }
   const mounts=s.number===5?[[-beam*.25,length*.21],[beam*.25,length*.21]]:
     style.towers===2?[[0,-length*.35],[0,length*.34]]:[[0,-length*.35]];
   for(const [x,y] of mounts) {
     const size=Math.min(.26,beam*.16);
     cylinder(hull,x,y,deck,size*1.13,.045,'armor_steel');
     turret(hull,x,y,deck+.04,size,y<0?-1:1);
   }
   for(const side of [-1,1]) {
     const x=side*beam*.39;
     rail(hull,x,0,deck,beam*.18,length*.62);
     box(hull,x,length*.18,deck,beam*.13,length*.18,.13,'deck_honey',white,'oak_dark');
     for(let i=-5;i<=5;i++) {
       const y=i*length*.057, outerX=side*beam*(.46-.09*(Math.abs(i)/5)**2);
       box(hull,outerX,y,deck*.45,.024,.051,.045,'iron_cast');
     }
   }
   placeHull(m,hull,s.width>s.height);
 }

 function dividedHull(m,s) {
   const n=s.number,engine=[9,33].includes(n),double=[25,33,45].includes(n);
   const alongRow=[1,15,33,45].includes(n);
   const length=(alongRow?s.width:s.height)-.16;
   const width=(alongRow?s.height:s.width)-.13;
   const z=engine?.26:.30;
   const local=new Mesh(),center=double?width*.28:0;
   const jets=double?[-center,center]:[0];
   for(const x of jets) {
     const hull=new Mesh(),beam=double?width*.39:width*.40;
     layeredHull(hull,fittedHull(length,beam),[0,0],z,engine?'armor_steel':'oak_warm',engine?'steel_light':'deck_honey',engine?'iron_cast':'brass',!engine);
     if(engine) {
       wheelhouse(hull,0,-length*.06,z,beam*.6,length*.24);
       box(hull,0,length*.23,z,beam*.48,length*.23,.12,'armor_steel');
     } else if(n===1||n===15||n===25) {
       tube(hull,[0,-length*.03,z],[0,-length*.03,z+1.02],.028,wood,'oak_warm',8);
       lateenCanvas(hull,-length*.03,z,1.05,Math.min(1.65,length*.52));
       if(n===15) lateenCanvas(hull,length*.23,z,.78,Math.min(1.2,length*.40));
     } else {
       tube(hull,[0,length*.06,z],[0,length*.06,z+.92],.026,wood,'oak_warm',8);
       squareCanvas(hull,length*.06,z+.84,Math.min(1.26,length*.38),.59,'canvas_aged',.82);
     }
     placeHull(local,hull,false,x,0);
   }
   if(double) {
     box(local,0,0,z-.05,width*.43,length*.28,.10,engine?'armor_steel':'oak_warm',white,'deck_honey');
   } else {
     const sides=n===1?[1]:[-1,1];
     for(const side of sides) {
       const x=side*width*.36, hull=new Mesh();
       layeredHull(hull,fittedHull(length*(n===9?.66:.54),width*.15),[0,0],.13,engine?'steel_riveted':'oak_dark','deck_honey','brass');
       placeHull(local,hull,false,x,0);
       for(const y of [-length*.15,length*.15])
         tube(local,[0,y,z],[x,y,.145],.035,wood,engine?'armor_steel':'wood_braced',8);
     }
   }
   placeHull(m,local,alongRow);
 }

 function ekranoplan(m) {
   const z=.21;
   layeredHull(m,fittedHull(1.88,.56),[0,0],z,'paint_white','paint_white','navy');
   const canopy=[[0,-.73,.29],[.22,-.48,.32],[.19,-.17,.43],[0,-.13,.48],[-.19,-.17,.43],[-.22,-.48,.32]];
   for(let i=0;i<canopy.length;i++) m.tri([0,-.39,.48],canopy[i],canopy[(i+1)%canopy.length],null,[.15,.27,.32]);
   for(const side of [-1,1]) {
     const inner=side*.21,tip=side*1.40;
     m.quad([inner,-.67,.28],[tip,-.51,.20],[tip,-.09,.19],[inner,.20,.24],'paint_white');
     m.quad([inner,-.67,.20],[inner,.20,.16],[tip,-.09,.14],[tip,-.51,.13],'navy');
     box(m,side*.53,-.33,.30,.24,.55,.16,'paint_white');
     tube(m,[side*.53,-.68,.39],[side*.53,-.52,.39],.086,steel,'iron_cast',14);
     tube(m,[side*.64,-.70,.39],[side*.42,-.70,.39],.017,steel,null,8);
     box(m,tip,-.31,.20,.068,.34,.25,'navy');
   }
 }

 function flightDeck(m) {
   const deck=.32;
   const contour=[[-1.43,-.82],[-1.22,-.95],[.36,-.95],[.45,-.13],[1.20,-.09],
     [1.45,.24],[1.37,.62],[1.04,.92],[-1.19,.92],[-1.43,.75]];
   layeredHull(m,contour,[-.52,.06],deck,'armor_steel','iron_rough','navy');
   wheelhouse(m,-.89,-.52,deck,.77,.51);
   for(let x=-.58;x<=1.13;x+=.23) box(m,x,.38,deck,.12,.023,.003,null,[.87,.82,.67]);
   m.tri([1.15,.25,deck+.004],[1.37,.38,deck+.004],[1.15,.50,deck+.004],null,[.88,.84,.70]);
   for(const x of [-1.11,-.73]) for(const y of [.27,.64]) box(m,x,y,deck,.32,.22,.136,'armor_steel',white,'steel_light');
 }

 function fortifiedHull(m,s,cells) {
   const n=s.number,wall=.27;
   maskHull(m,s,wall,'armor_rust','deck_honey');
   const station=cells.slice().sort((a,b)=>Math.hypot(...a)-Math.hypot(...b));
   if(n===34) {
     for(const [x,y] of cells) {
       box(m,x,y,wall,.70,.73,.24,'steel_riveted',white,'wood_braced');
       for(const d of [-.16,.16]) box(m,x+d,y,wall+.235,.043,.75,.026,'iron_cast');
     }
     return;
   }
   if(n===42) {
     for(const y of [-1.25,0,1.25]) {
       box(m,0,y,wall,1.86,1.03,.27,'armor_steel',white,'steel_light');
       box(m,0,y,wall+.27,1.58,.78,.07,'iron_cast',white,'deck_nails');
     }
   } else if(n!==48&&n!==49) {
     const [x,y]=station[0];
     cylinder(m,x,y,wall,.38,.33,'armor_rust',white,'steel_light',12);
     cylinder(m,x,y,wall+.29,.33,.27,'armor_rust',white,'steel_light',12);
     for(let i=0;i<8;i++) {
       const theta=i*Math.PI/4;
       box(m,x+.29*Math.cos(theta),y+.29*Math.sin(theta),wall+.55,.094,.094,.086,'iron_cast');
     }
     tube(m,[x,y,wall+.55],[x,y,wall+.95],.014,steel,null,8);
     pennant(m,y,wall+.95,[.17,.32,.52],x);
   }
   const extremes=cells.filter(([x,y])=>!cells.some(([a,b])=>Math.abs(a-x)+Math.abs(b-y)===1&&Math.hypot(a,b)>Math.hypot(x,y)));
   for(const [x,y] of extremes.filter((_,i)=>i%2===0||extremes.length<5)) {
     cylinder(m,x,y,wall,.30,.18,'armor_steel',white,'deck_weathered',12);
     if(n===48) box(m,x,y,wall+.13,.49,.52,.11,'navy',white,'iron_cast');
     else turret(m,x,y,wall+.17,.18,y>=0?1:-1);
     box(m,x,y+.235,wall+.03,.34,.06,.094,'brass');
   }
   for(const [x,y] of cells.filter((_,i)=>i%3===0)) {
     for(const d of [-.31,.31]) box(m,x+d,y,wall,.09,.58,.10,'steel_riveted');
   }
 }

 function scissorsHull(m) {
   const contour=[[-.94,-.62],[-.80,-.87],[-.44,-.93],[.48,-.85],[.75,-.72],[.96,-.52],
     [.73,-.32],[.45,-.21],[-.13,-.18],[-.19,.38],[-.31,.72],[-.52,.96],[-.74,.70],[-.88,.39]];
   layeredHull(m,contour,[-.53,-.51],.22,'steel_riveted','deck_weathered','oak_tar');
   bridge(m,-.56,-.57,.22,.49,.53);
   box(m,-.57,-.59,.48,.31,.24,.09,'steel_light',white,'armor_steel');
   for(const dx of [-.095,0,.095]) box(m,-.57+dx,-.716,.495,.051,.018,.036,'iron_cast');
   for(const [x,y] of [[.32,-.52],[-.53,.34]]) {
     cylinder(m,x,y,.22,.125,.052,'armor_steel');
     box(m,x,y,.276,.125,.14,.060,'steel_light');
     box(m,x,y+.16,.22,.19,.085,.041,'wood_braced');
   }
   for(const [x,y] of [[.66,-.53],[-.52,.65]]) {
     cylinder(m,x,y,.22,.037,.074,'iron_cast');
     cylinder(m,x,y,.288,.047,.019,'trim');
   }
   rail(m,.24,-.53,.22,.83,.48);
   rail(m,-.53,.21,.22,.46,.87);
 }

 function dockHull(m,s,cells) {
   maskHull(m,s,.28,'navy','steel_light');
   for(const [x,y] of cells) {
     box(m,x,y,.28,.70,.65,.055,'armor_steel',white,'steel_light');
     for(const dx of [-.32,.32]) cylinder(m,x+dx,y+.29,.32,.057,.075,'brass');
     rail(m,x,y,.34,.82,.66);
     if(y<0) {
       box(m,x,y+.18,.34,.31,.19,.16,'iron_cast',white,'brass');
       cylinder(m,x,y-.17,.34,.13,.16,'iron_cast',white,'brass');
     }
   }
 }

 function shipyardHull(m,s,cells) {
   const deck=.17;
   maskHull(m,s,deck,'armor_steel','deck_weathered');
   const alongX=s.width>s.height;
   const point=(across,along,z)=>alongX?[along,across,z]:[across,along,z];
   const halfSpan=Math.min(s.width,s.height)/2;
   const run=Math.max(s.width,s.height);
   for(const [x,y] of cells) {
     const across=alongX?y:x;
     if(Math.abs(across)>halfSpan-.8) {
       box(m,x,y,deck,alongX?.89:.42,alongX?.42:.89,.30,'armor_rust',white,'deck_nails');
       if(alongX) rail(m,x,y,.47,.89,.39);
       else rail(m,x,y,.47,.39,.89);
     } else box(m,x,y,deck,alongX?.13:.78,alongX?.78:.13,.045,'wood_braced');
   }
   for(const along of [-run*.29,run*.24]) {
     const track=halfSpan-.28;
     const supports=[[-1,-1],[-1,1],[1,-1],[1,1]];
     for(const [side,direction] of supports) {
       const across=side*track, base=along+direction*.27;
       tube(m,point(across,base,.33),point(side*(track-.08),along,.82),.04,steel,'steel_riveted',8);
     }
     tube(m,point(-track,along,.82),point(track,along,.82),.046,steel,'armor_steel',8);
     tube(m,point(0,along,.82),point(0,along,.54),.013,steel,'rope_hemp',6);
   }
 }
 function turret(m,x,y,z,r=.23,dir=1){cylinder(m,x,y,z,r,.10,'turret',white,'turret',18,r,r*.91);for(const d of [-.055,.055])tube(m,[x+d,y+dir*r*.35,z+.055],[x+d,y+dir*r*1.65,z+.045],.031,[.65,.67,.65],'metal');cylinder(m,x,y,z+.10,r*.26,.012,'metal');}
 function bridge(m,x,y,z,w,h){box(m,x,y,z,w,h,.14,'bridge',white,'turret');box(m,x,y,z+.14,w*.72,h*.75,.15,'bridge',white,'turret');box(m,x,y,z+.29,w*.46,h*.48,.10,'bridge');tube(m,[x,y,z+.38],[x,y,z+.65],.012,steel);tube(m,[x-w*.42,y,z+.53],[x+w*.42,y,z+.53],.009,steel);}
 function sail(m,x,y,z,height,width,axis='y'){tube(m,[x,y,z],[x,y,z+height],.016,wood,'boatWood');let a=axis==='y'?[x,y+width/2,z+height*.23]:[x+width/2,y,z+height*.23],b=axis==='y'?[x,y-width/2,z+height*.23]:[x-width/2,y,z+height*.23];let top=[x,y,z+height*.94],mid=[(a[0]+b[0])/2+.04,(a[1]+b[1])/2+.04,z+height*.54];m.tri(top,a,mid,'sail',white,[[.5,0],[0,1],[.5,.55]]);m.tri(top,mid,b,'sail',white,[[.5,0],[.5,.55],[1,1]]);m.tri(mid,a,b,'sail',white,[[.5,.55],[0,1],[1,1]]);tube(m,a,b,.012,wood,'boatWood');}
 function rail(m,x,y,z,w,h){for(let i=0;i<4;i++){let a=x-w/2+i*w/3;for(let b of [y-h/2,y+h/2])tube(m,[a,b,z],[a,b,z+.07],.007,steel);}for(let b of [y-h/2,y+h/2])tube(m,[x-w/2,b,z+.065],[x+w/2,b,z+.065],.008,brass);}

 const REFERENCE_MODELS={"1":{"tile":[0,0],"angle":35},"3":{"tile":[2,0],"angle":65},"5":{"tile":[4,0],"angle":55},"7":{"tile":[6,0],"angle":65},"8":{"tile":[7,0],"angle":80},"9":{"tile":[0,1],"angle":75},"10":{"tile":[1,1],"angle":65},"11":{"tile":[2,1],"angle":65},"12":{"tile":[3,1],"angle":20},"13":{"tile":[4,1],"angle":25},"14":{"tile":[5,1],"angle":25},"15":{"tile":[6,1],"angle":65},"16":{"tile":[7,1],"angle":15},"17":{"tile":[0,2],"angle":30},"21":{"tile":[1,2],"angle":20},"22":{"tile":[2,2],"angle":80},"23":{"tile":[3,2],"angle":15},"24":{"tile":[4,2],"angle":25},"25":{"tile":[5,2],"angle":40},"26":{"tile":[6,2],"angle":20},"27":{"tile":[7,2],"angle":20},"28":{"tile":[0,3],"angle":25},"29":{"tile":[1,3],"angle":65},"30":{"tile":[2,3],"angle":60},"31":{"tile":[3,3],"angle":80},"32":{"tile":[4,3],"angle":25},"33":{"tile":[5,3],"angle":80},"34":{"tile":[6,3],"angle":80},"35":{"tile":[7,3],"angle":25},"36":{"tile":[0,4],"angle":30},"37":{"tile":[1,4],"angle":15},"38":{"tile":[2,4],"angle":30},"39":{"tile":[3,4],"angle":60},"40":{"tile":[4,4],"angle":12},"41":{"tile":[5,4],"angle":75},"42":{"tile":[6,4],"angle":80},"43":{"tile":[7,4],"angle":65},"44":{"tile":[0,5],"angle":80},"45":{"tile":[1,5],"angle":50},"46":{"tile":[2,5],"angle":80},"47":{"tile":[3,5],"angle":65},"48":{"tile":[4,5],"angle":70},"49":{"tile":[5,5],"angle":70},"50":{"tile":[6,5],"angle":65}};
 const refImage=new Image(),refCanvas=document.createElement('canvas'),refCtx=refCanvas.getContext('2d');let refReady=false,refTex=gl?gl.createTexture():null;
 if(gl){gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,refTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,0]));for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);}
 loadTexture(refImage,['./assets/fleet3d/reference.webp','./assets/fleet3d/reference-v8.png'],()=>{
   const size=gl?Math.min(4096,gl.getParameter(gl.MAX_TEXTURE_SIZE)):4096;
   refCanvas.width=refCanvas.height=size;
   refCtx.drawImage(refImage,0,0,size,size);
   if(gl) uploadTexture(gl.TEXTURE4,refTex,refCanvas);
   refReady=true;
 });
 // A source-camera projection is baked into the actual model's local vertices, never into the screen.
 // Visibility is calculated by a small software depth buffer, so hidden sides retain the material UV.
 function referenceUV(s,v){const ref=REFERENCE_MODELS[s.number],res=128;if(!ref)return noRef(v);let a=ref.angle*Math.PI/180,sa=Math.sin(a),ca=Math.cos(a),rot=(s.artRotation||0)*Math.PI/2,c=Math.cos(rot),q=Math.sin(rot);
 function proj(x,y,z){let X=x*c-y*q,Y=x*q+y*c;return [X,Y*sa-z*ca,Y*ca+z*sa];}
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(let j=0;j<v.length;j+=11){if(v[j+2]<-.025)continue;let [x,y]=proj(v[j],v[j+1],v[j+2]);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
 const dx=Math.max(.01,x1-x0),dy=Math.max(.01,y1-y0);function pt(j){let [x,y,d]=proj(v[j],v[j+1],v[j+2]);return [(x-x0)/dx,(y-y0)/dy,d];}
 let depth=new Float32Array(res*res);depth.fill(-1e6);let faces=[];
 for(let k=0;k<v.length;k+=33){let A=pt(k),B=pt(k+11),C=pt(k+22),det=(B[1]-C[1])*(A[0]-C[0])+(C[0]-B[0])*(A[1]-C[1]);faces.push([A,B,C,det]);if(Math.abs(det)<1e-9)continue;let l=Math.max(0,Math.floor(Math.min(A[0],B[0],C[0])*res)),r=Math.min(res-1,Math.ceil(Math.max(A[0],B[0],C[0])*res)),t=Math.max(0,Math.floor(Math.min(A[1],B[1],C[1])*res)),b=Math.min(res-1,Math.ceil(Math.max(A[1],B[1],C[1])*res));for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){let X=(x+.5)/res,Y=(y+.5)/res,u=((B[1]-C[1])*(X-C[0])+(C[0]-B[0])*(Y-C[1]))/det,w=((C[1]-A[1])*(X-C[0])+(A[0]-C[0])*(Y-C[1]))/det,k=1-u-w;if(Math.min(u,w,k)>=-.015)depth[y*res+x]=Math.max(depth[y*res+x],u*A[2]+w*B[2]+k*C[2]);}}
 let out=[];for(let i=0;i<faces.length;i++){let [A,B,C,det]=faces[i],visible=0,total=0;for(const [u,w,k] of [[1/3,1/3,1/3],[.6,.2,.2],[.2,.6,.2],[.2,.2,.6]]){let x=u*A[0]+w*B[0]+k*C[0],y=u*A[1]+w*B[1]+k*C[1],d=u*A[2]+w*B[2]+k*C[2];if(x<0||x>1||y<0||y>1)continue;let D=depth[Math.min(res-1,Math.floor(y*res))*res+Math.min(res-1,Math.floor(x*res))];total++;if(d>=D-Math.max(.025,Math.max(dx,dy)*.012))visible++;}
 let confidence=total&&Math.abs(det)>1e-7?(.90*visible/total):0;if(visible<2)confidence=0;
 for(let j=0;j<3;j++){let off=i*33+j*11,P=[A,B,C][j];for(let l=0;l<11;l++)out.push(v[off+l]);out.push((ref.tile[0]+(4+504*Math.max(0,Math.min(1,P[0])))/512)/8,(ref.tile[1]+(4+504*Math.max(0,Math.min(1,P[1])))/512)/8,confidence);}}
 return new Float32Array(out);}
 function noRef(v){let out=[];for(let j=0;j<v.length;j+=11){for(let i=0;i<11;i++)out.push(v[j+i]);out.push(0,0,0);}return new Float32Array(out);}

 const cache=new Map();
 const dividedNumbers=new Set([1,9,15,25,33,45]);
 const fortNumbers=new Set([11,29,30,34,39,41,42,43,47,48,49,50]);
 const shipyardNumbers=new Set([31,44,46]);
 function build(s){if(cache.has(s))return cache.get(s);const m=new Mesh(),n=s.number,w=s.width,h=s.height;const cellCenters=s.cells.map(([x,y])=>[x+.5-w/2,y+.5-h/2]);let deckZ=.17;
 if(n===17)barrel(m);
 else if([2,4,6].includes(n)){const z=.13;hullPoly(m,outlineBoat(w,h),z,n===6?'metal':'boatWood','deck',true);const long=w>h;for(let i=-1;i<=1;i++){let x=long?i*w*.22:0,y=long?0:i*h*.22;box(m,x,y,.05,long?.08:w*.59,long?h*.57:.08,.035,'boatWood');}if(n===4)sail(m,0,-.26,.09,.63,1.12,'y');if(n===6){box(m,0,-h*.18,.06,w*.54,.35,.16,'bridge');cylinder(m,0,h*.34,.05,.12,.10,'metal');}
 }
 else if(s.reference && steelShips[n])steamship(m,s);
 else if(s.reference && n===3)scissorsHull(m);
 else if(s.reference && n===7)dockHull(m,s,cellCenters);
 else if(s.reference && n===8)ekranoplan(m);
 else if(s.reference && n===10)flightDeck(m);
 else if(s.reference && shipyardNumbers.has(n))shipyardHull(m,s,cellCenters);
 else if(s.reference && sailingStyles[n])sailingHull(m,s);
 else if(s.reference && dividedNumbers.has(n))dividedHull(m,s);
 else if(s.reference && fortNumbers.has(n))fortifiedHull(m,s,cellCenters);
 else {const sails=[1,9,12,13,14,15,16,21,22,23,24,25,26,27,28,32,33,36,38,45].includes(n);const fort=[7,10,11,29,30,31,34,39,41,42,43,44,46,47,48,49,50].includes(n);const rect=s.cell_count===w*h;let mat=sails?([12,16,25].includes(n)?'oak_warm':[13,23,27,36].includes(n)?'oak_tar':'oak_dark'):(fort?'armor_rust':([35,37,40].includes(n)?'armor_steel':'steel_riveted'));if(rect&&!fort&&Math.max(w,h)>=Math.min(w,h)*2){hullPoly(m,outlineBoat(w,h),deckZ,mat,'deck');}else maskHull(m,s,deckZ,mat,'deck');
 // Existing reference materials are used on distinct three-dimensional superstructure surfaces.
 const middle=cellCenters.slice().sort((a,b)=>Math.hypot(...a)-Math.hypot(...b));const used=[];if(sails){let mastCount=Math.min(3,Math.max(1,Math.floor(s.cell_count/4)));const ordered=cellCenters.slice().sort((a,b)=>w>=h?a[0]-b[0]:a[1]-b[1]);for(let i=0;i<mastCount;i++){let p=ordered[Math.floor((i+.5)*ordered.length/mastCount)];sail(m,p[0],p[1],deckZ,.54+Math.min(.32,s.cell_count*.015),.68,w>=h?'y':'x');used.push(p);}let p=ordered[0];box(m,p[0],p[1],deckZ,.55,.55,.19,'ref'+n,white,'boatWood');used.push(p);}else if(fort){let p=middle[0];if(n===31||n===44||n===46||n===7){for(let q of cellCenters.filter((_,i)=>i%2===0)){box(m,q[0],q[1],deckZ,.68,.15,.085,'boatWood');}}else if(n===42||n===34||n===10){for(let q of middle.slice(0,Math.max(2,Math.floor(s.cell_count/3)))){box(m,q[0],q[1],deckZ,.66,.68,.22,'ref'+n,white,'turret');used.push(q);}}else{if(n!==48&&n!==49){bridge(m,p[0],p[1],deckZ,.62,.62);used.push(p);}for(let q of cellCenters.filter((_,i)=>i===0||i===cellCenters.length-1||i===Math.floor(cellCenters.length*.30)||i===Math.floor(cellCenters.length*.70))){if(used.some(a=>Math.hypot(q[0]-a[0],q[1]-a[1])<.5))continue;if(n===48)box(m,q[0],q[1],deckZ,.65,.65,.22,'ref'+n,white,'boatWood');else turret(m,q[0],q[1],deckZ,.19,q[1]>0?1:-1);used.push(q);}}}else {let p=middle[0];bridge(m,p[0],p[1],deckZ,.48,.46);used.push(p);for(let q of [cellCenters[0],cellCenters[cellCenters.length-1]]){turret(m,q[0],q[1],deckZ,.18,q[1]>=0?1:-1);used.push(q);}if(s.cell_count>5){let q=middle[1];cylinder(m,q[0],q[1],deckZ,.10,.28,'metal');used.push(q);}}
 }
 const photoDeck=n===17||n===7||shipyardNumbers.has(n)||fortNumbers.has(n);
 const verts=s.reference&&photoDeck?referenceUV(s,m.a):noRef(m.a);
 // Some deck fittings share details with the supplied pictures. Hulls and sails keep their own UVs.
 for(let i=0;i<verts.length;i+=14) verts[i+13]*=verts[i+5]>.75?(n===17?.45:.21):0;
 let buffer=null;
 if(gl){buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,verts,gl.STATIC_DRAW);}
 const model={buffer,count:verts.length/14,verts};
 cache.set(s,model);
 return model;
 }
 function wave(x,y,t){return .044*Math.sin(1.65*x+1.08*y-t*1.35)+.027*Math.sin(-.91*x+2.75*y-t*1.75)+.014*Math.sin(4.2*x-2.15*y-t*2.5)+.006*Math.sin(7.7*x+3.5*y-t*3.1);}

 // Draft is the fraction of hull height below mean water level. All lengths in cell units.
 const buoyancyProfiles={barrel:[.30,1,1,.70,.80,-.18,.405],boat:[.20,.85,.70,.65,.35,-.11,.13],sail:[.30,.60,.50,.55,.20,-.11,.13],whaleboat:[.25,.65,.55,.60,.20,-.11,.13],medium:[.35,.45,.35,.40,.12,-.14,.17],heavy:[.50,.20,.15,.20,.05,-.14,.17],platform:[.55,.08,.04,.05,.02,-.14,.17]};
 const platforms=new Set([7,11,30,31,39,41,42,43,44,46,47,48,49,50]);
 const heavies=new Set([5,10,29,34,35,37,40]);
 function buoyancyClass(s){return s.number===17?'barrel':s.number===2?'boat':s.number===4?'sail':s.number===6?'whaleboat':platforms.has(s.number)?'platform':heavies.has(s.number)?'heavy':'medium';}
 function floatPose(s,p,t,animated,flat=false){
 if (p.anchored) { const ang=p.r*Math.PI/2; const cos=Math.cos(ang),sin=Math.sin(ang); return {cx:p.x+(p.r%2?s.height:s.width)/2,cy:p.y+(p.r%2?s.width:s.height)/2,z:p.foundationZ??0,ang,cs:cos,sn:sin,roll:0,pitch:0,type:"anchored",draft:0}; }
 const type=buoyancyClass(s),[draft,heave,kr,kp,,bottom,top0]=buoyancyProfiles[type];
 const number=s.number;
 const modeledDeck=sailingStyles[number]?.deck??steelShips[number]?.deck;
 const revisedDeck=modeledDeck??({3:.22,7:.28,8:.21,10:.32}[number])??(fortNumbers.has(number)?.27:null);
 const improvedDraft=revisedDeck===null?null:[fortNumbers.has(number)||number===7?-.14:-.17,revisedDeck];
 const top=improvedDraft?.[1]??(s.number===5?.18:top0);
 // Long rectangular hulls use hullPoly rather than maskHull in the original mesh.
 const b=improvedDraft?.[0]??(type==='medium'||type==='heavy'?((s.cell_count===s.width*s.height&&Math.max(s.width,s.height)>=2*Math.min(s.width,s.height)&&![10,29,34].includes(s.number))?-.11:bottom):bottom);
 const odd=p.r%2,w=odd?s.height:s.width,h=odd?s.width:s.height,cx=p.x+w/2,cy=p.y+h/2;
 const ang=p.r*Math.PI/2;
 const cs=Math.cos(ang),sn=Math.sin(ang);
 const rx=Math.max(.22,Math.min(s.width*.36,1.25)),ry=Math.max(.22,Math.min(s.height*.36,1.25));
 const surface = (x,y) => flat ? 0 : wave(cx+x*cs-y*sn,cy+x*sn+y*cs,t);
 const samples=[[0,0],[-rx,0],[rx,0],[0,-ry],[0,ry]];
 const seaMean=samples.reduce((sum,[x,y])=>sum+surface(x,y),0)/samples.length;
 const limit=(v,l)=>Math.max(-l,Math.min(l,v));
 const roll=animated?limit(Math.atan2(surface(0,ry)-surface(0,-ry),2*ry)*kr,.065):0;
 const pitch=animated?limit(-Math.atan2(surface(rx,0)-surface(-rx,0),2*rx)*kp,.065):0;
 let z=-(b+draft*(top-b))+(animated&&!flat?seaMean*heave:0);
 if(type==='boat'||type==='sail'||type==='whaleboat'){
 // Preserve dry cockpit in the small open hull. A safety freeboard is evaluated
 // on a grid of points INSIDE the inner hull, using the exact GPU/CPU pose.
 const points=outlineBoat(s.width,s.height).map(([x,y])=>[x*.86,y*.86]);
 points.push([0,0]); for(const [x,y] of points.slice(0,40))points.push([x*.5,y*.5]);
 let lift=0;for(const [X,Y]of points){let x=X*cs-Y*sn,y=X*sn+Y*cs,Z=.036;let y1=y*Math.cos(roll)-Z*Math.sin(roll),z1=y*Math.sin(roll)+Z*Math.cos(roll),x1=x*Math.cos(pitch)+z1*Math.sin(pitch),z2=-x*Math.sin(pitch)+z1*Math.cos(pitch);lift=Math.max(lift,(flat?0:wave(cx+x1,cy+y1,t))+.024-(z+z2));}
 z+=lift;
 }
 return {cx,cy,ang,cs,sn,z,roll,pitch,type,draft};
 }
 function setupCam(o) {
   const depth = Math.max(o.W,o.H)*5+12;
   const dims = { depth, w:o.width, h:o.height };
   if (o.alignedBoard) {
     const { scale, x, y, angle } = o.alignedBoard;
     const elevation=angle*Math.PI/180;
     cam={ ...dims, sn:Math.sin(elevation), cs:Math.cos(elevation), scale, ox:x, oy:y, yawC:1, yawS:0, px:0, py:0 };
     return cam;
   }
   if (o.flatOriginal) {
     cam = { ...dims, sn:1, cs:o.tactical?.48:0, scale:o.width/o.W, ox:0, oy:0, yawC:1, yawS:0, px:0, py:0 };
     return cam;
   }
   const elevation = o.angle * Math.PI/180;
   const sn = Math.sin(elevation), cs = Math.cos(elevation);
   const yaw = o.yaw || 0;
   const yawC = Math.cos(yaw), yawS = Math.sin(yaw);
   const spanX = Math.abs(yawC)*o.W + Math.abs(yawS)*o.H;
   const spanY = Math.abs(yawS)*o.W + Math.abs(yawC)*o.H;
   const fit = Math.min(o.width/(spanX+.5),o.height/(spanY*sn+2.05*cs+.65));
   const scale = (o.pixelsPerUnit || fit)*(o.zoom || 1);
   cam = { ...dims, sn, cs, scale, yawC, yawS, px:o.W/2, py:o.H/2,
     ox:o.width/2+(o.panX||0), oy:o.height/2+.36*cs*scale+(o.panY||0) };
   return cam;
 }
 function project(x,y,z=0,camera=cam) {
   if (!camera) return {x:0,y:0,depth:0};
   const dx=x-camera.px, dy=y-camera.py;
   const X=dx*camera.yawC+dy*camera.yawS, Y=dy*camera.yawC-dx*camera.yawS;
   return {x:camera.ox+X*camera.scale,y:camera.oy+(Y*camera.sn-z*camera.cs)*camera.scale,depth:Y*camera.cs+z*camera.sn};
 }
 function unproject(x,y) {
   const X=(x-cam.ox)/cam.scale, Y=(y-cam.oy)/(cam.scale*Math.max(.01,cam.sn));
   return {x:cam.px+X*cam.yawC-Y*cam.yawS,y:cam.py+X*cam.yawS+Y*cam.yawC};
 }
 function uniforms(p) {
   v2(p,'uView',cam.w,cam.h);v2(p,'uOrigin',cam.ox,cam.oy);
   v2(p,'uCameraYaw',cam.yawC,cam.yawS);v2(p,'uPivot',cam.px,cam.py);
   f(p,'uScale',cam.scale);f(p,'uSin',cam.sn);f(p,'uCos',cam.cs);f(p,'uDepth',cam.depth);
 }
 function seaDomain(o) {
   const points=[unproject(0,0),unproject(o.width,0),unproject(0,o.height),unproject(o.width,o.height)];
   return {x0:Math.floor(Math.min(...points.map(p=>p.x))-1),x1:Math.ceil(Math.max(...points.map(p=>p.x))+1),
     y0:Math.floor(Math.min(...points.map(p=>p.y))-1),y1:Math.ceil(Math.max(...points.map(p=>p.y))+1)};
 }
 function water(o){const d=seaDomain(o);let key=[d.x0,d.x1,d.y0,d.y1].join(':');if(waterKey===key)return;waterKey=key;let data=[],nx=Math.min(150,Math.max(20,o.W*13)),ny=Math.min(150,Math.max(20,o.H*13));for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){let x=d.x0+i*(d.x1-d.x0)/nx,y=d.y0+j*(d.y1-d.y0)/ny,X=d.x0+(i+1)*(d.x1-d.x0)/nx,Y=d.y0+(j+1)*(d.y1-d.y0)/ny;data.push(x,y,X,y,X,Y,x,y,X,Y,x,Y);}gl.bindBuffer(gl.ARRAY_BUFFER,waterBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);waterCount=data.length/2;}
 function mask(o){let key=JSON.stringify([o.W,o.H,o.ships.map(p=>[p.n,p.x,p.y,p.r])]);if(key===maskKey)return;maskKey=key;let k=8,w=o.W*k,h=o.H*k,occ=new Uint8Array(w*h),d=new Float32Array(w*h);d.fill(999);for(const p of o.ships){const s=o.fleet.get(p.n);for(let [x,y]of s.cells){let a=x,b=y,ww=s.width,hh=s.height;for(let r=0;r<p.r;r++){[a,b]=[hh-1-b,a];[ww,hh]=[hh,ww];}for(let j=1;j<k-1;j++)for(let i=1;i<k-1;i++){let xx=(p.x+a)*k+i,yy=(p.y+b)*k+j;if(xx>=0&&yy>=0&&xx<w&&yy<h){occ[yy*w+xx]=1;d[yy*w+xx]=0;}}}}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=y*w+x;if(x)d[i]=Math.min(d[i],d[i-1]+1);if(y)d[i]=Math.min(d[i],d[i-w]+1);if(x&&y)d[i]=Math.min(d[i],d[i-w-1]+1.414);if(x<w-1&&y)d[i]=Math.min(d[i],d[i-w+1]+1.414);}for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){let i=y*w+x;if(x<w-1)d[i]=Math.min(d[i],d[i+1]+1);if(y<h-1)d[i]=Math.min(d[i],d[i+w]+1);if(x<w-1&&y<h-1)d[i]=Math.min(d[i],d[i+w+1]+1.414);if(x&&y<h-1)d[i]=Math.min(d[i],d[i+w-1]+1.414);}let arr=new Uint8Array(w*h);for(let i=0;i<arr.length;i++)arr[i]=Math.min(255,Math.round(d[i]*255/k));gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,maskTex);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,w,h,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,arr);for(let [a,b]of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,a,b);}
 function bindModel(buffer,count){gl.bindBuffer(gl.ARRAY_BUFFER,buffer);for(const [name,n,offset]of [['aP',3,0],['aN',3,12],['aC',3,24],['aUV',2,36],['aRef',2,44],['aConfidence',1,52]]){let a=attr(mp,name);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,n,gl.FLOAT,false,56,offset);}gl.drawArrays(gl.TRIANGLES,0,count);}
 function render(o){if(!gl)return renderCPU(o);if(cv.width!==o.width||cv.height!==o.height){cv.width=o.width;cv.height=o.height;}setupCam(o);gl.viewport(0,0,o.width,o.height);gl.clearColor(.035,.095,.13,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);water(o);mask(o);gl.useProgram(wp);uniforms(wp);f(wp,'uTime',o.time);f(wp,'uFlat',(o.tactical||o.flatSea)?1:0);f(wp,'uGrid',o.grid?1:0);v2(wp,'uBoard',o.W,o.H);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,maskTex);gl.uniform1i(un(wp,'uMask'),1);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,waterTex);gl.uniform1i(un(wp,'uOcean'),2);gl.bindBuffer(gl.ARRAY_BUFFER,waterBuffer);let aa=attr(wp,'aXY');gl.enableVertexAttribArray(aa);gl.vertexAttribPointer(aa,2,gl.FLOAT,false,8,0);gl.drawArrays(gl.TRIANGLES,0,waterCount);
 gl.useProgram(mp);uniforms(mp);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,atlas);gl.uniform1i(un(mp,'uAtlas'),0);gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,propsTex);gl.uniform1i(un(mp,'uProps'),3);gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,refTex);gl.uniform1i(un(mp,'uReference'),4);f(mp,'uReferenceReady',refReady?1:0);f(mp,'uTime',o.time);f(mp,'uFlat',(o.tactical||o.flatSea)?1:0);const ships=o.ghost?[...o.ships,o.ghost]:o.ships;for(let p of ships){let s=o.fleet.get(p.n),model=build(s),t=o.time;const {cx,cy,ang,z,roll,pitch}=floatPose(s,p,t,o.animated,Boolean(o.tactical||o.flatSea));
 v2(mp,'uYaw',Math.cos(ang),Math.sin(ang));v2(mp,'uTilt',roll,pitch);v3(mp,'uCenter',cx,cy,z);f(mp,'uAlpha',1);bindModel(model.buffer,model.count);
 }
 return cv;}
 // Offline software renderer: same world coordinates, models, wave heights and camera.
 let flatSeaTile;
 function paintFlatSea(o) {
   if (!oceanPixels) return;
   if (!flatSeaTile) {
     flatSeaTile=document.createElement('canvas');
     const unit=oc.width;
     flatSeaTile.width=flatSeaTile.height=2*unit;
     const tile=flatSeaTile.getContext('2d');
     for (let row=0;row<2;row++) for (let col=0;col<2;col++) {
       tile.setTransform(col?-1:1,0,0,row?-1:1,col*2*unit,row*2*unit);
       tile.drawImage(oc,0,0);
     }
   }
   const origin=project(0,0), east=project(1,0), south=project(0,1);
   const pattern=cc.createPattern(flatSeaTile,"repeat");
   pattern.setTransform(new DOMMatrix().scale(36/flatSeaTile.width,36/flatSeaTile.height));
   const bounds=seaDomain(o);
   cc.save();
   cc.transform(east.x-origin.x,east.y-origin.y,south.x-origin.x,south.y-origin.y,origin.x,origin.y);
   cc.fillStyle=pattern;
   cc.fillRect(bounds.x0,bounds.y0,bounds.x1-bounds.x0,bounds.y1-bounds.y0);
   cc.restore();
 }
 function renderCPU(o){if(cpu.width!==o.width||cpu.height!==o.height){cpu.width=o.width;cpu.height=o.height;}setupCam(o);let t=o.time;cc.setTransform(1,0,0,1,0,0);cc.clearRect(0,0,o.width,o.height);if(!o.transparent){
 let bg=cc.createLinearGradient(0,0,0,o.height);if(o.angle===0){bg.addColorStop(0,'#516775');bg.addColorStop(Math.max(.01,cam.oy/o.height-.04),'#91a8b3');bg.addColorStop(Math.min(.99,cam.oy/o.height+.01),'#17415b');bg.addColorStop(1,'#062134');}else{bg.addColorStop(0,'#194960');bg.addColorStop(1,'#0c293c');}cc.fillStyle=bg;cc.fillRect(0,0,o.width,o.height);
 if(o.flatSea){paintFlatSea(o);}else{
 const domain=seaDomain(o),dw=domain.x1-domain.x0,dh=domain.y1-domain.y0,N=384,im=wc.createImageData(N,N),buf=im.data;let kx=[1.65,-.91,4.2,7.7],ky=[1.08,2.75,-2.15,3.5],amp=[.044,.027,.014,.006],speed=[1.35,1.75,2.5,3.1];
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){let x=domain.x0+(i+.5)*dw/N,y=domain.y0+(j+.5)*dh/N,h=0,gx=0,gy=0;for(let q=0;q<4;q++){let a=kx[q]*x+ky[q]*y-t*speed[q],c=amp[q]*Math.cos(a);h+=amp[q]*Math.sin(a);gx+=c*kx[q];gy+=c*ky[q];}gx+=.045*Math.cos(x*22+y*9-t*4);gy+=.05*Math.cos(y*21-x*13-t*4.5);let light=Math.max(0,Math.min(1,(.85+.55*gx+.4*gy)/Math.hypot(gx,gy,1)));let crest=Math.max(0,(h-.058)*8)*(.45+.55*Math.sin(x*31+y*17-t*3)**2);let shine=Math.pow(Math.max(0,1-Math.abs(gx-.16)*2.2-Math.abs(gy-.15)*2.2),7)*.25;
 let U=1-Math.abs(((x/10)%2+2)%2-1),V=1-Math.abs(((y/10)%2+2)%2-1),idx=(Math.min(511,Math.floor(V*512))*512+Math.min(511,Math.floor(U*512)))*4,jj=(j*N+i)*4;
 let col=oceanPixels?[oceanPixels[idx],oceanPixels[idx+1],oceanPixels[idx+2]]:[16,76,108];for(let k=0;k<3;k++){let dyn=[10,48,74][k]+light*[19,42,48][k];buf[jj+k]=Math.min(255,Math.max(0,col[k]*(.68+.44*light)*.70+dyn*.30+crest*135+shine*90));}buf[jj+3]=255;}wc.putImageData(im,0,0);
 let nx=Math.min(30,Math.max(8,o.W*2)),ny=Math.min(30,Math.max(8,o.H*2));function waterTri(a,b,c){let du=b.u-a.u,dv=b.v-a.v,eu=c.u-a.u,ev=c.v-a.v,det=du*ev-dv*eu;if(Math.abs(det)<1e-10)return;let A=((b.x-a.x)*ev-(c.x-a.x)*dv)/det,B=((b.y-a.y)*ev-(c.y-a.y)*dv)/det,C=((c.x-a.x)*du-(b.x-a.x)*eu)/det,D=((c.y-a.y)*du-(b.y-a.y)*eu)/det;let mx=(a.x+b.x+c.x)/3,my=(a.y+b.y+c.y)/3;cc.save();cc.beginPath();[a,b,c].forEach((p,i)=>{let dx=p.x-mx,dy=p.y-my,L=Math.hypot(dx,dy)||1;let x=p.x+.55*dx/L,y=p.y+.55*dy/L;i?cc.lineTo(x,y):cc.moveTo(x,y);});cc.closePath();cc.clip();cc.transform(A,B,C,D,a.x-A*a.u-C*a.v,a.y-B*a.u-D*a.v);cc.drawImage(wcanvas,0,0,1,1);cc.restore();}
 const points=[];for(let j=0;j<=ny;j++){let row=[];for(let i=0;i<=nx;i++){let u=i/nx,v=j/ny,x=domain.x0+u*dw,y=domain.y0+v*dh,p=project(x,y,(o.tactical||o.flatSea)?0:wave(x,y,t));row.push({...p,u,v});}points.push(row);}for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){let a=points[j][i],b=points[j][i+1],c=points[j+1][i+1],d=points[j+1][i];waterTri(a,b,c);waterTri(a,c,d);}
 // Local rings and foam drift around actual occupied footprints, without changing the logical positions.
 for(const p of o.ships){const s=o.fleet.get(p.n),odd=p.r%2,w=odd?s.height:s.width,h=odd?s.width:s.height,cx=p.x+w/2,cy=p.y+h/2;for(let k=0;k<3;k++){let phase=(t*.32+k/3+(p.id||0)*.13)%1,rx=(p.n===17?.37:w*.45)+phase*.19,ry=(p.n===17?.37:h*.45)+phase*.19;cc.strokeStyle=`rgba(185,225,226,${.20*(1-phase)})`;cc.lineWidth=Math.max(.5,cam.scale*.009);cc.beginPath();for(let i=0;i<=32;i++){let a=i*Math.PI/16,x=cx+rx*Math.cos(a),y=cy+ry*Math.sin(a),q=project(x,y,(o.tactical||o.flatSea)?0:wave(x,y,t));i?cc.lineTo(q.x,q.y):cc.moveTo(q.x,q.y);}cc.stroke();}}
 }
 if(o.grid&&o.angle>0){cc.strokeStyle='rgba(170,225,232,.24)';cc.lineWidth=.8;cc.beginPath();for(let x=0;x<=o.W;x++){let a=project(x,0),b=project(x,o.H);cc.moveTo(a.x,a.y);cc.lineTo(b.x,b.y);}for(let y=0;y<=o.H;y++){let a=project(0,y),b=project(o.W,y);cc.moveTo(a.x,a.y);cc.lineTo(b.x,b.y);}cc.stroke();}
 }
 const faces=[];let ships=o.ghost?[...o.ships,o.ghost]:o.ships;for(let p of ships){let s=o.fleet.get(p.n),model=build(s);const {cx,cy,ang,cs,sn,z,roll,pitch}=floatPose(s,p,t,o.animated,Boolean(o.tactical||o.flatSea));
 function orient(x,y,Z){let X=x*cs-y*sn,Y=x*sn+y*cs;let y1=Y*Math.cos(roll)-Z*Math.sin(roll),z1=Y*Math.sin(roll)+Z*Math.cos(roll),x1=X*Math.cos(pitch)+z1*Math.sin(pitch),z2=-X*Math.sin(pitch)+z1*Math.cos(pitch);return [x1,y1,z2];}
 function add(v){for(let k=0;k<v.length;k+=42){let poly=[];for(let i=0;i<3;i++){let j=k+i*14,a=orient(v[j],v[j+1],v[j+2]);a[0]+=cx;a[1]+=cy;a[2]+=z;poly.push({a,u:v[j+9],v:v[j+10],ru:v[j+11],rv:v[j+12],h:a[2]-((o.transparent||o.tactical||o.flatSea)?0:wave(a[0],a[1],t))+.012});}
 // Clip each triangle at its real waterline, instead of drawing triangular submerged hull fragments.
 let clipped=[];for(let i=0;i<poly.length;i++){let a=poly[i],b=poly[(i+1)%poly.length];if(a.h>=0)clipped.push(a);if((a.h>=0)!==(b.h>=0)){let q=a.h/(a.h-b.h);clipped.push({a:a.a.map((v,j)=>v+(b.a[j]-v)*q),u:a.u+(b.u-a.u)*q,v:a.v+(b.v-a.v)*q,ru:a.ru+(b.ru-a.ru)*q,rv:a.rv+(b.rv-a.rv)*q,h:0});}}if(clipped.length<3)continue;let n=orient(v[k+3],v[k+4],v[k+5]),shade=.72+.28*Math.max(0,(-.55*n[0]-.4*n[1]+.85*n[2])/1.09);
 for(let i=1;i<clipped.length-1;i++){let verts=[clipped[0],clipped[i],clipped[i+1]],pts=verts.map(a=>({...project(...a.a),u:a.u,v:a.v,ru:a.ru,rv:a.rv})),dep=pts.reduce((sum,p)=>sum+p.depth,0);let area=(pts[1].x-pts[0].x)*(pts[2].y-pts[0].y)-(pts[1].y-pts[0].y)*(pts[2].x-pts[0].x);if(Math.abs(area)<.12)continue;faces.push({pts,dep,shade,col:[v[k+6],v[k+7],v[k+8]],area:Math.abs(area),confidence:v[k+13]});}}}

 add(model.verts);}
 faces.sort((a,b)=>a.dep-b.dep);for(let f of faces){let [a,b,c]=f.pts;let u=(a.u+b.u+c.u)/3,v=(a.v+b.v+c.v)/3;let color=[255,255,255];if(u>=0&&pixels){let j=(Math.min(MATERIAL_SIZE-1,Math.max(0,(v*MATERIAL_SIZE)|0))*MATERIAL_SIZE+Math.min(MATERIAL_SIZE-1,Math.max(0,(u*MATERIAL_SIZE)|0)))*4;color=[pixels[j],pixels[j+1],pixels[j+2]];}cc.fillStyle=`rgb(${color.map((v,i)=>Math.max(0,Math.min(255,Math.round(v*f.col[i]*f.shade)))).join(',')})`;cc.beginPath();cc.moveTo(a.x,a.y);cc.lineTo(b.x,b.y);cc.lineTo(c.x,c.y);cc.closePath();cc.fill();
 // Affine texture on large faces in fallback, small faces retain sampled original material colors.
 if(u>=0&&pixels&&f.area>12){let du=b.u-a.u,dv=b.v-a.v,eu=c.u-a.u,ev=c.v-a.v,det=du*ev-dv*eu;if(Math.abs(det)>1e-8){let A=((b.x-a.x)*ev-(c.x-a.x)*dv)/det,B=((b.y-a.y)*ev-(c.y-a.y)*dv)/det,C=((c.x-a.x)*du-(b.x-a.x)*eu)/det,D=((c.y-a.y)*du-(b.y-a.y)*eu)/det;cc.save();cc.clip();cc.transform(A,B,C,D,a.x-A*a.u-C*a.v,a.y-B*a.u-D*a.v);cc.globalAlpha=1;cc.drawImage(ac,0,0,1,1);cc.restore();cc.save();cc.clip();cc.fillStyle=`rgba(0,0,0,${1-f.shade})`;cc.fill();cc.restore();}}
 if(refReady&&f.confidence>0.01){let du=b.ru-a.ru,dv=b.rv-a.rv,eu=c.ru-a.ru,ev=c.rv-a.rv,det=du*ev-dv*eu;if(Math.abs(det)>1e-10){let A=((b.x-a.x)*ev-(c.x-a.x)*dv)/det,B=((b.y-a.y)*ev-(c.y-a.y)*dv)/det,C=((c.x-a.x)*du-(b.x-a.x)*eu)/det,D=((c.y-a.y)*du-(b.y-a.y)*eu)/det;cc.save();cc.clip();cc.transform(A,B,C,D,a.x-A*a.ru-C*a.rv,a.y-B*a.ru-D*a.rv);cc.globalAlpha=f.confidence;cc.drawImage(refCanvas,0,0,1,1);cc.restore();}}
 }
 return cpu;}
 return {available:true,texturesReady:Promise.all(loading),textureStatus:()=>({materials:Boolean(pixels),reference:refReady,water:Boolean(oceanPixels)}),backend:gl?'WebGL':'Canvas 3D',render,setupCam,project,unproject,wave,floatPose,buoyancyClass,inspect:()=>cam,inspectModel:s=>({number:s.number, triangles:build(s).count/3, finite:build(s).verts.every(Number.isFinite)}),meshVertices:s=>build(s).verts.slice()};
})();
