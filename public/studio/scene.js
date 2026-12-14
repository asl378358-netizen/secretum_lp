// Coordinates are in metres. +Z points into the viewer's room. Origin = finished floor at wall centre.
const C=Math.cos,S=Math.sin, clamp=(a,b,c)=>Math.min(c,Math.max(b,a)), mix=(a,b,r)=>a+(b-a)*r;
const rgb=(s,m=1,a=1)=>[parseInt(s.slice(0,2),16)/255*m,parseInt(s.slice(2,4),16)/255*m,parseInt(s.slice(4,6),16)/255*m,a];
const shade=(a,r)=>[a[0]*r,a[1]*r,a[2]*r,a[3]],white=rgb('ffffff'),black=rgb('000000');
const uv=[0,1,1,1,1,0,0,0];
// The door occupies the centre bay. Wall joints continue the actual two jambs,
// including the narrower opening on the reverse side. Both renderers sample
// the same lit materials, generated only on a finish or reveal change.
const integrated=s=>s.room===3;
const jointOffset=s=>s.w/2000+.0045-(s.dir<0?.010:0);
function panelWall(s,m,previous){
  const half=jointOffset(s);
  if(previous?.half===half&&previous.original===m)return previous;
  const {room,mask,tex}=m;
  const W=room.width,H=room.height,k=W/10,ox=W/2,oy=H*.832;
  function surface(w,h,read=false){
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const g=c.getContext('2d',{alpha:false,willReadFrequently:read});
    g.imageSmoothingQuality='high';return g;
  }
  // Sample the neutral architectural render once. The matte keeps the floor,
  // lantern, upholstery and even individual leaves in their original finish.
  const scene=surface(W,H,true);
  scene.drawImage(room,0,0);
  const x0=Math.floor(ox-3.36*k),x1=W-x0,y0=Math.floor(oy-3.4*k),y1=Math.ceil(oy);
  const nx=x1-x0,ny=y1-y0;
  const plate=scene.getImageData(x0,y0,nx,ny),base=plate.data;
  const work=surface(nx,ny,true);
  work.drawImage(mask,-x0,-y0);
  const coverage=work.getImageData(0,0,nx,ny).data;
  const c0=ox-x0,floor=oy-y0,pitch=2*half;
  const n=Math.ceil(3.36/pitch);
  // All boards come from this EGGER scan, at the same grain scale as the
  // leaf. Offset the cuts within the scan to avoid a wallpaper repeat.
  for(let i=-n;i<=n;i++){
    const cx=c0+i*pitch*k;
    work.save();
    const l=Math.round(cx-half*k),r=Math.round(cx+half*k);
    work.beginPath();work.rect(l,0,r-l,ny);work.clip();
    work.translate(cx,floor-1.704*k);
    const v=i===0?0:Math.sin(i*1.83)*Math.max(0,.499-half);
    const sy=[1,-1,1,-1,-1,1,1,-1][(i%8+8)%8];
    const sx=[1,1,-1,-1,1,-1,1,-1][(i%8+8)%8];
    work.scale(sx,sy);
    if(half>.496){
      // A 1000 mm door uses the full scan. Extend the nearest pixel over
      // the few millimetres of clearance without stretching the grain.
      const d=(half-.5)*k+1;
      work.drawImage(tex,0,0,1,tex.height,-.5*k-d,-1.696*k,d+1,3.392*k);
      work.drawImage(tex,tex.width-1,0,1,tex.height,.5*k-1,-1.696*k,d+1,3.392*k);
    }
    const span=k;
    work.drawImage(tex,-.5*span+v*k,-1.696*k,span,3.392*k);
    work.restore();
  }
  // Fine, recessed shadow lines with a light-catching edge.
  for(let i=-n;i<n;i++){
    const seam=c0+(i+.5)*pitch*k;
    work.fillStyle='rgba(29,16,8,.35)';work.fillRect(seam-.004*k,0,.008*k,ny);
    work.fillStyle='rgba(15,9,6,.71)';work.fillRect(seam-.0018*k,0,.0036*k,ny);
    work.fillStyle='rgba(255,235,204,.26)';work.fillRect(seam+.0021*k,0,.0026*k,ny);
  }
  const cover=work.getImageData(0,0,nx,ny).data;
  // Do not sample a side joint in the central area of the door. The neutral
  // illumination is defined independently from room mood / selected metal.
  const lighting=scene.getImageData(Math.round(ox-k*.5),Math.round(oy-3.4*k),Math.round(k),Math.round(3.392*k));
  const map=lighting.data;
  for(let i=0;i<map.length;i+=4){
    map[i]=Math.max(0,1.215*map[i]-24);
    map[i+1]=Math.max(0,1.218*map[i+1]-24);
    map[i+2]=Math.max(0,1.25*map[i+2]-24);
  }
  for(let i=0;i<base.length;i+=4){
    const alpha=coverage[i]/255;
    if(alpha===0)continue;
    const R=base[i],G=base[i+1],B=base[i+2];
    base[i]=R+alpha*(cover[i]*Math.min(255,1.215*R-24)/209-R);
    base[i+1]=G+alpha*(cover[i+1]*Math.min(255,1.218*G-24)/209-G);
    base[i+2]=B+alpha*(cover[i+2]*Math.min(255,1.25*B-24)/209-B);
  }
  scene.putImageData(plate,x0,y0);
  work.canvas.width=lighting.width;work.canvas.height=lighting.height;
  work.putImageData(lighting,0,0);
  const face=surface(tex.width,tex.height);
  face.drawImage(tex,0,0);face.globalCompositeOperation='multiply';
  face.drawImage(work.canvas,0,0,tex.width,tex.height);
  work.canvas.width=0;
  return {...m,original:m,half,room:scene.canvas,tex:face.canvas,wall:null};
}

const VS=`attribute vec3 p;attribute vec4 tint;attribute vec2 uv;attribute float mode;
uniform vec3 eye;uniform vec4 proj;uniform vec2 elev;
varying vec4 col;varying vec2 v;varying float flag;
void main(){
vec3 rel=p-eye;
float x=rel.x*proj.x-rel.z*proj.y;
float r=-rel.z*proj.x-rel.x*proj.y;
float d=r*elev.x-rel.y*elev.y;
float vert=rel.y*elev.x+r*elev.y;
gl_Position=vec4(x*proj.z,vert*proj.w,1.001*d-.041,d);
col=tint;v=uv;flag=mode;
}`;
const FS=`precision highp float;
varying vec4 col;varying vec2 v;varying float flag;
uniform sampler2D room,mask,wall,wood,rear,matte;uniform vec3 paint;uniform float wallID,relief,light,tilt;
void main(){
 vec3 outc=col.rgb;
 if(flag>6.5){gl_FragColor=texture2D(matte,v)*col;return;}
 if(flag<0.5){gl_FragColor=col;return;}
 if(flag<1.5){
  vec3 env=texture2D(room,v).rgb;
  if(wallID<-.5){gl_FragColor=vec4(env*col.rgb,col.a);return;}
  float m=texture2D(mask,v).r;
  vec3 c=paint;
  vec2 p=(v-vec2(.5,.832))*vec2(10.,5.);
  if(wallID>6.5){
    vec2 coord=fract(p/2.4);
    c=texture2D(wall,coord).rgb;
    if(wallID<9.5){
     float hl=pow(max(0.,1.-abs(.49+p.x*.18-tilt*.23+p.y*.13)),3.);
     c+=hl*(c-.22)*.28;
    }
  }
  vec3 base=env*vec3(1.226,1.288,1.393);
  vec3 res=base*c+max(env-.78,vec3(0.))*.19;
  outc=mix(env,res,m)*col.rgb;
 }else if(flag<2.5){
  vec3 c=texture2D(wood,v).rgb;
  float k=texture2D(wood,v+vec2(.0012,.00014)).g-texture2D(wood,v-vec2(.0012,.00014)).g;
  if(wallID<-.5){
   float glint=light*(.014+.012*tilt);
   gl_FragColor=vec4((c+glint+light*k*relief)*col.rgb,col.a);return;
  }
  float soft=clamp(.035+light*.055+tilt*.014,0.,.14)*(.2+.8*pow(1.-v.x,2.));
  float h=(1.-v.y)*3.2;
  float endShadow=1.-.19*exp(-h*17.);
  vec3 illum=texture2D(room,vec2(.5+(v.x-.5)*.1,.832-h*.2)).rgb;
  float lum=dot(illum,vec3(.30,.57,.13));
  endShadow*=mix(1.,clamp(.42+lum*.76,.66,1.3),1.-light*.85);
  vec2 hz=vec2((v.x-.5),h);
  vec3 l=vec3(1.02,1.01,.993)*(.94+.10*(1.-v.x)-.056*v.y);
  outc=(c*l+soft*vec3(1.,.98,.93)+k*relief)*col.rgb*endShadow;
 }else if(flag<3.5){
  outc=texture2D(rear,v).rgb*col.rgb;
 }else if(flag<4.5){
  float t=v.x;
  float g=.58+.16*t+.12*sin(v.y*14.+tilt)+.38*exp(-abs(t-.28+tilt*.23)*11.)+.16*exp(-abs(t-.65)*8.);
  float grain=fract(sin(dot(floor(v*vec2(1600.,510.)),vec2(12.9898,78.233)))*43758.5453)-.5;
  outc=col.rgb*(g+.04*grain)+vec3(.08)*pow(max(0.,1.-t*25.),2.);
 }else if(flag<5.5){
  vec2 q=abs(v-.5)*2.;
  float a=length(max(q-vec2(.07,0.),vec2(0.)));
  gl_FragColor=vec4(col.rgb,col.a*(1.-smoothstep(.15,.83,a)));return;
 }else{
  outc=texture2D(room,vec2(.5+v.x/(10.-2.*v.y),.5+1.66/(5.-v.y))).rgb*col.rgb;
 }
 gl_FragColor=vec4(outc,col.a);
}`;
function webgl(canvas){
 const options={antialias:true,alpha:false,depth:true,preserveDrawingBuffer:false,powerPreference:'low-power'};
 const probe=document.createElement('canvas').getContext('webgl2');
 const ext=probe&&probe.getExtension('WEBGL_debug_renderer_info');
 const soft=!!(ext&&/swiftshader|llvmpipe|software rasterizer/i.test(probe.getParameter(ext.UNMASKED_RENDERER_WEBGL)));
 probe?.getExtension('WEBGL_lose_context')?.loseContext();
 if(soft)options.antialias=false;
 const v2=canvas.getContext('webgl2',options);
 let g=v2||canvas.getContext('webgl',options);
 if(!g)return fallback(canvas);
 let program,buffer,textures;
 function init(){
  const p=program=g.createProgram();
  for(let [type,src] of [[g.VERTEX_SHADER,VS],[g.FRAGMENT_SHADER,FS]]){
   const shader=g.createShader(type);g.shaderSource(shader,!v2?src:'#version 300 es\n'+(type===g.VERTEX_SHADER?src.replaceAll('attribute ','in ').replaceAll('varying ','out '):src.replaceAll('varying ','in ').replace('precision highp float;','precision highp float;out vec4 outPixel;').replaceAll('texture2D(','texture(').replaceAll('gl_FragColor','outPixel')));g.compileShader(shader);
   if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader));
   g.attachShader(p,shader);
  }
  g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));
  g.useProgram(p);
  buffer=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,buffer);
  for(const [name,n,k] of [['p',3,0],['tint',4,3],['uv',2,7],['mode',1,9]]){
   const a=g.getAttribLocation(p,name);g.enableVertexAttribArray(a);g.vertexAttribPointer(a,n,g.FLOAT,false,40,k*4)
  }
  textures=['room','mask','wall','wood','rear','matte'].map((k,i)=>{
   const tex=g.createTexture();
   g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,tex);
   for(const p of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,p,g.CLAMP_TO_EDGE);
   for(const p of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,p,g.LINEAR);
   g.uniform1i(loc(k),i);return {k,tex};
  });
  g.enable(g.DEPTH_TEST);g.depthFunc(g.LEQUAL);g.enable(g.BLEND);g.blendFunc(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA);
  g.clearColor(.79,.76,.71,1);
 }
 const loc=n=>g.getUniformLocation(program,n);
 init();
 const max=g.getParameter(g.MAX_TEXTURE_SIZE);
 function set(mat,state){
  for(const [i,t] of textures.entries()){
   const m=mat[t.k==='wood'?'tex':t.k]||mat.mask;
   if(t.current===m)continue;
   t.current=m;g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,t.tex);
   let im=m;
   if(m.height>max||m.width>max){im=document.createElement('canvas');let k=max/Math.max(m.width,m.height);im.width=m.width*k;im.height=m.height*k;im.getContext('2d').drawImage(m,0,0,im.width,im.height)}
   g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,im);
   if(v2 && t.k==='wood'){g.generateMipmap(g.TEXTURE_2D);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR)}
  }
  g.uniform3fv(loc('paint'),rgb((mat.colors[state.wall]||'#ffffff').slice(1)).slice(0,3));
  g.uniform1f(loc('wallID'),integrated(state)?-1:state.wall);
  g.uniform1f(loc('relief'),(/ST(37|40|28|32|36)$/.test(mat.material.st)?.18:.085)*(mat.tex.height>2000?1:.7));
 }
 function draw(verts,n,cam,yaw){
  g.viewport(0,0,canvas.width,canvas.height);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
  g.uniform3fv(loc('eye'),cam.eye);g.uniform2fv(loc('elev'),cam.elev);g.uniform4fv(loc('proj'),cam.pr);
  g.uniform1f(loc('light'),Math.abs(S(yaw)));g.uniform1f(loc('tilt'),cam.pr[1]);
  g.bufferData(g.ARRAY_BUFFER,verts.subarray(0,n),g.DYNAMIC_DRAW);
  const cut=cam.cutIndex||0;
  if(cut){g.drawArrays(g.TRIANGLES,0,cut/10);g.clear(g.DEPTH_BUFFER_BIT)}
  g.drawArrays(g.TRIANGLES,cut/10,(n-cut)/10);
 }
 return {init,set,draw,soft,name:v2?'WebGL2':'WebGL'};
}
// CPU projection is also available on computers where GPU acceleration is disabled.
function fallback(canvas){
 const g=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
 let a,room,wallKey,cpuRoom,cpuWood,cpuRear,cpuMatte,target,depth;
 // Reuse the same triangle mesh, clip plane and depth test as WebGL. In particular,
 // the return face on a stepped profile cannot be drawn correctly in strip order.
 function pixels(im,last){
  if(last?.source===im)return last;
  const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);
  const bytes=ctx.getImageData(0,0,im.width,im.height);bytes.source=im;
  c.width=0;return bytes;
 }

 function set(mat,state){
  a=mat;
  cpuWood=pixels(a.tex,cpuWood);cpuRear=pixels(a.rear,cpuRear);cpuMatte=pixels(a.matte,cpuMatte);
  if(integrated(state)){
   cpuRoom=pixels(a.room,cpuRoom);wallKey=null;room=null;return;
  }
  const key=state.room+'-'+state.wall;if(room&&wallKey===key)return;
  wallKey=key;room=document.createElement('canvas');room.width=a.room.width;room.height=a.room.height;
  const c=room.getContext('2d',{willReadFrequently:true});c.drawImage(a.mask,0,0);
  const mask=c.getImageData(0,0,room.width,room.height).data;
  if(a.wall){
   const l=room.width*.24;
   for(let x=room.width*.02-l;x<room.width;x+=l)for(let y=room.height*.832-2*l;y<room.height;y+=l)c.drawImage(a.wall,x,y,l,l);
  }else{c.fillStyle=a.colors[state.wall];c.fillRect(0,0,room.width,room.height)}
  const w=c.getImageData(0,0,room.width,room.height).data;c.drawImage(a.room,0,0);
  const img=c.getImageData(0,0,room.width,room.height),ptr=img.data;
  for(let i=0;i<ptr.length;i+=4){const f=mask[i]/255;if(f<.01)continue;for(let j=0;j<3;j++)ptr[i+j]*=1+f*(w[i+j]/[208,198,183][j]-1)}
  cpuRoom=img;
 }
 function draw(v,n,cam){
  const W=canvas.width,H=canvas.height,[c,s,fx,fy]=cam.pr,[ca,sa]=cam.elev,[ex,ey,ez]=cam.eye;
  if(target?.width!==W||target?.height!==H){target=g.createImageData(W,H);depth=new Float32Array(W*H)}
  const out=target.data;
  depth.fill(0);new Uint32Array(out.buffer).fill(0xffbfc7ce);
  const colors=[null,cpuRoom,cpuWood,cpuRear,null,null,cpuRoom,cpuMatte],near=.02051;
  const metal=new Float32Array(512),band=new Float32Array(256);
  for(let i=0;i<512;i++){
   const t=i/511;
   metal[i]=.58+.16*t+.38*Math.exp(-Math.abs(t-.28+s*.23)*11)+.16*Math.exp(-Math.abs(t-.65)*8);
   if(i<256)band[i]=.12*Math.sin(i/255*14+s);
  }
  function pt(i){
   const x=v[i]-ex,y=v[i+1]-ey,z=v[i+2]-ez,f=-x*s-z*c;
   return [(x*c-z*s)*fx,(y*ca+f*sa)*fy,f*ca-y*sa,v[i+7],v[i+8],v[i+3],v[i+4],v[i+5],v[i+6]];
  }
  function clip(t){
   let res=[];
   for(let j=0;j<t.length;j++){
    const p=t[j],q=t[(j+1)%t.length];
    if(p[2]>=near)res.push(p);
    if((p[2]>=near)!==(q[2]>=near))res.push(p.map((m,i)=>mix(m,q[i],(near-p[2])/(q[2]-p[2]))));
   }
   return res;
  }
  function tri(A,B,C,mode){
   const ax=A[0],ay=A[1],bx=B[0],by=B[1],cx=C[0],cy=C[1];
   const xmin=Math.max(0,Math.floor(Math.min(ax,bx,cx))),xmax=Math.min(W-1,Math.floor(Math.max(ax,bx,cx)));
   const ymin=Math.max(0,Math.floor(Math.min(ay,by,cy))),ymax=Math.min(H-1,Math.floor(Math.max(ay,by,cy)));
   if(xmin>xmax||ymin>ymax)return;
   const d=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(d)<1e-6)return;
   const du=(by-cy)/d,dv=(cy-ay)/d,uu=(cx-bx)/d,vv=(ax-cx)/d;
   const im=colors[mode],tw=im?.width,th=im?.height,tex=im?.data;
   for(let y=ymin;y<=ymax;++y){
    let u=(xmin+.5-cx)*du+(y+.5-cy)*uu,t=(xmin+.5-cx)*dv+(y+.5-cy)*vv;
    // Exact horizontal interval from the three barycentric half-spaces.
    let lo=0,hi=xmax-xmin;
    if(du>0)lo=Math.max(lo,(-u-1e-7)/du);else if(du<0)hi=Math.min(hi,(-u-1e-7)/du);
    if(dv>0)lo=Math.max(lo,(-t-1e-7)/dv);else if(dv<0)hi=Math.min(hi,(-t-1e-7)/dv);
    if(du+dv>0)hi=Math.min(hi,(1-u-t+1e-7)/(du+dv));else if(du+dv<0)lo=Math.max(lo,(1-u-t+1e-7)/(du+dv));
    if(hi<lo)continue;
    lo=Math.ceil(lo);u+=du*lo;t+=dv*lo;
    for(let x=lo,idx=y*W+xmin+x;x<=hi;++x,++idx,u+=du,t+=dv){
     const f=1-u-t;if(u< -1e-7||t< -1e-7||f< -1e-7)continue;
     const i0=u*A[2],i1=t*B[2],i2=f*C[2],z=i0+i1+i2;
     if(z<depth[idx]-.000001)continue;
     depth[idx]=z;
     const m=i0/z,l=i1/z,r=i2/z;
     let tx=A[3]*m+B[3]*l+C[3]*r,ty=A[4]*m+B[4]*l+C[4]*r;
     let a=A[8]*m+B[8]*l+C[8]*r,k=idx*4,h=0,br=1;
     if(mode===6){tx=.5+tx/(10-2*ty);ty=.5+1.66/(5-ty)}
     if(im)h=4*(Math.min(tw-1,Math.max(0,Math.floor(tx*tw)))+tw*Math.min(th-1,Math.max(0,Math.floor(ty*th))));
     if(mode===4)br=metal[Math.floor(tx*511+.5)]+band[Math.floor(ty*255+.5)];
     if(mode===5)a*=Math.max(0,1-1.6*Math.hypot(tx*2-1,ty*2-1));
     for(let q=0;q<3;q++){
      const tint=A[q+5]*m+B[q+5]*l+C[q+5]*r;
      out[k+q]=out[k+q]*(1-a)+(im?tex[h+q]:255)*br*tint*a;
     }
    }
   }
  }
  for(let i=0;i<n;i+=60){
   if(cam.cutIndex===i)depth.fill(0);
   let p=[pt(i),pt(i+10),pt(i+20),pt(i+50)];
   if(p.some(t=>t[2]<near))p=clip(p);
   for(const a of p){a[2]=1/a[2];a[0]=W*.5*(1+a[0]*a[2]);a[1]=H*.5*(1-a[1]*a[2])}
   for(let j=2;j<p.length;j++)tri(p[0],p[j-1],p[j],v[i+9]);
  }
  g.putImageData(target,0,0);
 }
 return {init:()=>{},set,draw,name:'Canvas 2D'};
}

export default function makeScene(canvas,api,free,toggle,zoom){
 // A shallow focus matte for close inspection. Derive it once per room and
 // wall from the real room render. The details never stretch over the lens
 // when the camera travels past the jamb into the adjacent room.
 let matte,matteKey;
 function defocus(m,s){
   const key=integrated(s)?m.room:s.room+'-'+s.wall;
   if(matte&&matteKey===key)return matte;
   const tmp=document.createElement('canvas'),out=document.createElement('canvas');
   const w=148,h=74;tmp.width=w;tmp.height=h;
   const ctx=tmp.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingQuality='high';
   ctx.drawImage(m.room,0,0,w,h);const room=ctx.getImageData(0,0,w,h);
   if(!integrated(s)){
   ctx.drawImage(m.mask,0,0,w,h);const mask=ctx.getImageData(0,0,w,h).data;
   if(m.wall)ctx.drawImage(m.wall,0,0,w,h);
   else{ctx.fillStyle=m.colors[s.wall];ctx.fillRect(0,0,w,h)}
   const paint=ctx.getImageData(0,0,w,h).data;
   for(let i=0;i<room.data.length;i+=4){
    for(let j=0;j<3;j++)room.data[i+j]*=1+mask[i]/255*(paint[i+j]/[208,198,183][j]-1);
   }
   ctx.putImageData(room,0,0);}
   ctx.filter='blur(1.7px)';ctx.drawImage(tmp,0,0);
   out.width=688;out.height=344;out.getContext('2d').drawImage(tmp,0,0,688,344);
   matte=out;matteKey=key;return matte;
 }
 const renderer=webgl(canvas),cpu=renderer.name==='Canvas 2D';
 api.renderer=renderer.name;
 let state,mat,source,lining,mode='front',angle=0,turn=0,close=0,corner=0,doorMove,camMove,raf,paused=false,drag;
 const verts=new Float32Array(60*2200);
 let n=0;
 const put=(p,k,t,j,f)=>{verts[n++]=p[0];verts[n++]=p[1];verts[n++]=p[2];verts[n++]=k[0];verts[n++]=k[1];verts[n++]=k[2];verts[n++]=k[3];verts[n++]=t[j];verts[n++]=t[j+1];verts[n++]=f};
 function quad(a,b,c,d,k,f=0,t=uv,k2=k,k3=k,k4=k){
   put(a,k,t,0,f);put(b,k2,t,2,f);put(c,k3,t,4,f);put(a,k,t,0,f);put(c,k3,t,4,f);put(d,k4,t,6,f);
 }
 const panel=(x0,x1,y0,y1,z,color,type=0,t=uv)=>quad([x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z],color,type,t);
 function geometry(){
  const W=state.w/1000,H=state.h/1000,B=.008,T=B+H,L=-W/2,R=W/2,G=.0045,J=T+.004;
  // INVISIBLE aluminium profile (mm): 59 overall, 10 x 16.5 rebate, R1 return,
  // R0.5 at the faces, lips 2.5 high. Specification 199 has 59 mm in both swings.
  const D=.059,step=.010,cut=.0165,seat=D-cut,lip=.0025;
  const swing=angle<0||(!angle&&state.dir<0)?-1:1,front=swing<0?step:0,rear=step-front;
  const c=C(angle),s=S(angle),hZ=swing<0?-D:0;
  // t is depth from the wider (opening) face. Mirror the entire profile
  // together with its stop, not the wood UVs or the selected leaf dimensions.
  const depth=t=>hZ-t*swing;
  function p(x,y,z){return [L+x*c-(z-hZ)*s,y,hZ+x*s+(z-hZ)*c]}
  const near=clamp(close,0,1),id=state.room,opening=Math.abs(s);
  const hX=W-.065,hY=1.008;
  const smooth=(x,a,b)=>{let r=clamp((x-a)/(b-a),0,1);return r*r*(3-2*r)};
  // Follow the latch or top mitre. The two yaw offsets expose the actual
  // underside of the lip, not its silhouette. In reverse, travel through the
  // opening before turning to face the lock from the adjoining room.
  const tip=corner*near,aspect=canvas.width/canvas.height;
  const f=p(W-mix(.051,.035,tip),mix(.968,T-.035,tip),-D*.5);
  const pass=near*clamp(-angle/1.12,0,1),orbit=smooth(pass,.76,.998);
  const edgeYaw=mix(1.255,1.20,tip),out=smooth(angle,0,1.12);
  const yaw=mix(mix(.19,edgeYaw,out)*(1-smooth(pass,0,.34)),Math.PI-edgeYaw,orbit)*near+turn*(1-.99*smooth(pass,.08,.28)*(1-orbit));
  const dist=mix(mix(mix(5,.62,near),.242,smooth(pass,.25,.76)),.62,orbit);
  const reach=mix(dist,.293,smooth(near,.60,1)*tip);
  const lift=swing>0?1:smooth(pass,.80,.99);
  const rise=Math.min(.168,reach*.575)*tip*opening/.90*lift;
  const pitch=Math.asin(clamp(rise/reach,0,.63)),range=reach*C(pitch);
  const span=mix(Math.max(4.32,2.25/aspect),mix(Math.max(.405,.414/aspect),Math.max(.180,.211/aspect),tip),near);
  const cam={eye:[f[0]*near+S(yaw)*range,mix(1.66,f[1],near)+rise,f[2]*near+C(yaw)*range],
    pr:[C(yaw),S(yaw),2*reach/span/aspect,2*reach/span],elev:[C(pitch),S(pitch)]};
  // Calibrated 90° view of each room. Door cut-out is rebuilt for the actual aperture.
  function env(x0,x1,y0,y1){
    const u=.5+x0/10,v=.5+x1/10,t=.5+(1.66-y1)/5,b=.5+(1.66-y0)/5;
    panel(x0,x1,y0,y1,0,white,1,[u,b,v,b,v,t,u,t]);
  }
  const tint=[1,.77,.82,.996][id], aperture=rgb('34312c',tint);
  const back=rgb('fffcf8',.90*tint);
  panel(-3.2,3.2,-.34,3.66,-3.65,back,3);
  panel(-3.2,3.2,3.66,6,-3.65,back,3,[0,0,1,0,1,0,0,0]);

  if(close>.15){
   quad([-2.86,-1,-5.7],[-2.86,-1,.3],[-2.86,4.4,.3],[-2.86,4.4,-5.7],shade(back,.92),3,[0,1.165,1,1.165,1,-.185,0,-.185]);
  }
  const a=L-G,b=R+G,spread=.14;
  // The frame's 12.2 x 10 stop seats against the return on the recessed
  // side. The resilient seal closes the remaining 4.3 mm in the pocket.
  const stop=D-.0122,stopZ=depth(stop),sealZ=depth(seat+.00035);
  const floorTone=rgb('ffffff',.87*tint);
  quad([-5,0,-2.30],[5,0,-2.30],[5,0,-.14],[-5,0,-.14],floorTone,3,[.47,.943,1.11,.943,1.11,.997,.47,.997],floorTone,shade(floorTone,.77),shade(floorTone,.77));
  if(integrated(state)){
   // Carry the plate below the sill on a single projection. Otherwise a
   // foreground pedestal would bend where the original two planes meet.
   env(-11,11,-4,0);
   quad([-12,0,-.141],[12,0,-.141],[12,0,0],[-12,0,0],white,6,[-12,-.141,12,-.141,12,0,-12,0]);
  }else{
   quad([-12,0,-.141],[12,0,-.141],[12,0,3.8],[-12,0,3.8],white,6,[-12,-.141,12,-.141,12,3.8,-12,3.8]);
  }
  const l=a+front,r=b-front,cap=J-front;
  env(-11,l,0,6);env(r,11,0,6);env(l,r,cap,6);
  const alu=[rgb('dcdfdf'),rgb('3b3c3f'),rgb('e0c394')][state.edge];
  const casing=shade(alu,.74*tint),gasket=rgb('211f1f',tint);
  // Three connected runs: hinge jamb, strike jamb and lintel.
  function mould(x0,z0,x1,z1,tone,bright=1){
   const finish=shade(tone,bright);
   for(let i=0;i<2;i++){
    const u=i?b-x0:a+x0,v=i?b-x1:a+x1;
    quad([u,0,z0],[v,0,z1],[v,J-x1,z1],[u,J-x0,z0],shade(tone,.69),0,uv,shade(finish,.69),finish,tone);
   }
   quad([a+x0,J-x0,z0],[b-x0,J-x0,z0],[b-x1,J-x1,z1],[a+x1,J-x1,z1],shade(tone,.63),0,uv,shade(tone,.63),shade(finish,.68),shade(finish,.68));
  }
  mould(rear,-spread,rear,-D,rgb('bdb4a6',tint),.65);
  mould(0,hZ,0,stopZ,casing,.48);
  mould(0,stopZ,step,stopZ,shade(casing,.58),1.85);
  mould(step,stopZ,step,depth(D),shade(casing,.59),1.3);
  mould(.003,stopZ,.005,sealZ,gasket,1.3);
  mould(.005,sealZ,.008,sealZ,gasket,1.45);
  mould(.008,sealZ,.009,stopZ,gasket,.7);
  mould(front-.0014,.00005,front,.00005,rgb('3e3933',.78),1.24);
  mould(front-.0014,.00012,front-.0008,.00012,shade(casing,1.24));
  for(let i=0;i<2;i++){
   const x=i?r:l,m=i?1:-1,x1=x+m*.016;
   quad([x,0,.0001],[x1,0,.0001],[x1,cap,.0001],[x,cap,.0001],rgb('2a1c0b',1,.14),0,uv,rgb('2a1c0b',1,0),rgb('2a1c0b',1,0),rgb('2a1c0b',1,.14));
  }
  if(opening<.00001)panel(l,r,0,cap,-.003,aperture);
  // Projected penumbra follows the moving leaf and closes down to a contact shadow.
  if(!cpu){
   for(let j=0;j<14;j++){
    const width=.009+j*.009,travel=opening*(.16+j*.016);
    const line=(x,z)=>{let pt=p(x,.0009,z);return pt};
    let p0=line(0,.002+width),p1=line(W+.01,.002+width),p2=line(W+.01,-D-width),p3=line(0,-D-width);
    p1[0]+=travel;p2[0]+=travel;p2[2]-=travel*.52;p3[2]-=travel*.23;
    quad(p0,p1,p2,p3,rgb('231508',1,(.068-.0048*j)*(.82+.4*opening)));
   }
   if(s>0)for(let j=0;j<8;j++){
    const reach=opening*(.44+j*.03);
    panel(a,b+reach,.002,T*(.96-j*.012),-.001-j*.00005,rgb('160d01',1,.045*opening));
   }
  }
  const blur=smooth(near,.43,.69)*smooth(opening,.13,.396);
  if(blur>0){
    // Project the out-of-focus room onto the focal plane, with a small
    // change of framing as the eye moves. Clear only depth before the leaf.
    if(blur===1)n=0;
    const k=cam.pr,d=.031;const [ca,sa]=cam.elev;
    const pt=(u,v)=>{
     const x=u*d/k[2],y=v*d/k[3],z=d*ca+y*sa;
     return [cam.eye[0]+x*k[0]-z*k[1],cam.eye[1]+y*ca-d*sa,cam.eye[2]-x*k[1]-z*k[0]];
    };
    const du=Math.min(.299,.155*aspect),dv=Math.min(.314,.31/aspect*1.36);
    const u=.50-.162*Math.sin(yaw*1.9),v=.56-.07*tip;
    quad(pt(-1,-1),pt(1,-1),pt(1,1),pt(-1,1),rgb('ffffff',.98,blur),7,[u-du,v+dv,u+du,v+dv,u+du,v-dv,u-du,v-dv]);
    cam.cutIndex=n;
  }
  // Both faces, the mortise and the profile use the same selected finish.
  // Illumination and recesses change its value without substituting a metal.
  const hardware=shade(alu,tint);
  // Each face meets its own leg of the three-sided extrusion. The inset
  // crops the drawing rather than rescaling the timber grain.
  const renderSide=(backside)=>{
    let dir=backside?-1:1,z=backside?-D:0;
    const inset=backside?rear:front,end=W-inset,top=T-inset;
    const q=(x,y,d=0)=>p(x,y,z+d*dir);
    const face=(x0,x1,y0,y1,d,color,mode=0,uvs=uv)=>quad(q(x0,y0,d),q(x1,y0,d),q(x1,y1,d),q(x0,y1,d),color,mode,uvs);
    const m=integrated(state)?rgb('ffffff',(255/209)*(backside?.83:1)*(1+.045*s-.19*s*s)):rgb(['fffdf9','fff1dd','f5f8ff','ffefd9'][id],(backside?.83:1)*[1,.89,.92,.966][id]*(1+.07*s-.148*s*s));
    const u=.5-W/2+inset+lip,v=1-u,t=1-(H-inset-lip)/(integrated(state)?3.392:3.2);
    face(inset+lip,end-lip,B,top-lip,0,m,2,[u,1,v,1,v,t,u,t]);
    const trim=shade(alu,(backside?.78:.93)*tint);
    face(inset+.0005,inset+lip,B,top-.0005,0,trim,4);
    face(end-lip,end-.0005,B,top-.0005,0,trim,4);
    face(inset+lip,end-lip,top-lip,top-.0005,0,trim,4);
    face(end-lip-.00042,end-lip+.00012,B,top-lip,.00006,rgb('261f19',.88));
    face(inset+lip,inset+lip+.0004,B,top-lip,.00011,shade(alu,.48));
    if(!cpu){
      const offset=Math.min(.057,end-hX-lip);
      face(hX-.065,hX+offset,hY-.068,hY+.047,.00036,rgb('190e05',1,.32),5);
      face(hX-.174,hX+offset,hY-.093,hY+.036,.00038,rgb('180e02',1,.19),5);
      face(hX-.032,hX+offset,hY-.14,hY-.045,.00036,rgb('221409',1,.35),5);
    }
    const bx=(x,y,d,w,h,depth,light,bevel=.001)=>{
      const x0=x-w/2,x1=x+w/2,y0=y-h/2,y1=y+h/2,D=d+depth;
      const base=shade(hardware,light),corners=[[x0+bevel,y0],[x1-bevel,y0],[x1,y0+bevel],[x1,y1-bevel],[x1-bevel,y1],[x0+bevel,y1],[x0,y1-bevel],[x0,y0+bevel]];
      // Continuous brushed reflection across the bevelled front, including
      // the centre shared by the fan triangles. Use the profile's shader.
      const grain=([u,v])=>[.07+.84*(u-x0)/w,.48+.16*(y1-v)/h+.03*(u-x0)/w];
      const mid=q(x,y,D),centre=grain([x,y]);
      for(let j=0;j<8;j++){
        const a=corners[j],b=corners[(j+1)%8];
        const k=shade(base,[.31,.45,.65,.90,1.08,.97,.74,.46][j]);
        quad(q(...a,d),q(...b,d),q(...b,D),q(...a,D),shade(k,.65),0,uv,shade(k,.73),k,k);
        quad(q(...a,D),q(...b,D),mid,mid,base,4,[...grain(a),...grain(b),...centre,...centre]);
      }
      face(x0+bevel,x1-bevel,y1-.0008,y1,D+.00012,shade(base,1.25));
      face(x0+bevel,x1-bevel,y0,y0+.0007,D+.00012,shade(base,.37));
    };
    // 53 mm square roses, 142 mm lever, 65 mm backset as in PRO.
    bx(hX,hY,.0003,.053,.053,.009,.97,.003);
    bx(hX,hY,.009,.021,.022,.032,.88,.002);
    bx(hX-.060,hY,.040,.142,.019,.018,1,.002);
    bx(hX,hY-.092,.0003,.053,.053,.009,.97,.003);
    bx(hX,hY-.092,.009,.022,.032,.006,.88,.003);
    bx(hX,hY-.092,.015,.003,.018,.0007,.23);
  };
  renderSide(true);renderSide(false);
  // One continuous U around the lock stile, top rail and hinge stile.
  // Pairs are [distance from broad face, rebate, light]. A 45-degree
  // mitre at each top corner makes both return surfaces meet correctly.
  const contour=[
   [0,.00050,.72],[.00008,.00023,1.26],[.00029,.00005,1.48],[.00050,0,1.18],
   [.00145,0,.98],[seat-.004,0,.96],[seat-.001,0,1.04],
   [seat-.0005,.000134,1.55],[seat-.000134,.0005,1.19],[seat,.001,.79],
   [seat,.003,.68],[seat,.008,.42],[seat,step,.26],
   [seat+.0005,step,.51],[seat+.002,step,.73],[seat+.004,step,.97],
   [D-.0015,step,1.06],[D-.0005,step,1.09],[D-.00025,step+.000067,1.42],
   [D-.000067,step+.00025,1.17],[D,step+.0005,.80]
  ];
  for(let i=1;i<contour.length;i++){
    const [t0,j0,b0]=contour[i-1],[t1,j1,b1]=contour[i],z0=depth(t0),z1=depth(t1);
    const y0=T-j0,y1=T-j1;
    const k0=shade(alu,(.49+.51*tint)*b0),k1=shade(alu,(.49+.51*tint)*b1);
    const st=[t0/D,1,t1/D,1,t1/D,0,t0/D,0];
    quad(p(W-j0,B,z0),p(W-j1,B,z1),p(W-j1,y1,z1),p(W-j0,y0,z0),k0,4,st,k1,k1,k0);
    quad(p(j0,B,z0),p(j1,B,z1),p(j1,y1,z1),p(j0,y0,z0),shade(k0,.57),4,st,shade(k1,.57),shade(k1,.69),shade(k0,.69));
    const a=shade(k0,state.edge===1?1.56:1.13),b=shade(k1,state.edge===1?1.56:1.13);
    quad(p(j0,y0,z0),p(j1,y1,z1),p(W-j1,y1,z1),p(W-j0,y0,z0),a,4,st,b,b,a);
    for(let side of [-1,1]){
     const x0=side===1?W-j0:j0,x1=side===1?W-j1:j1;
     const t=(x,y,z,offset)=>p(x+side*Math.min(.00004,.00004+offset),y+Math.min(.00004,.00004-offset),z);
     quad(t(x0,y0,z0,-.00015),t(x1,y1,z1,-.00015),t(x1,y1,z1,.00015),t(x0,y0,z0,.00015),shade(alu,.33*tint));
    }
  }
  quad(p(0,B,hZ),p(W,B,hZ),p(W,B,depth(seat)),p(0,B,depth(seat)),shade(alu,.50));
  quad(p(step,B,depth(seat)),p(W-step,B,depth(seat)),p(W-step,B,depth(D)),p(step,B,depth(D)),shade(alu,.50));
  // Rounded mortise plate is flush with the 42.5 mm land, clear of the return.
  const center=seat*.5;
  function capsule(t,y,w,h,off,tone,gloss=0){
   const r=w*.5,dy=h*.5-r,N=12;
   const q=(x,y)=>p(W+off,y,depth(x));
   let a=t-r,u=0;
   for(let j=1;j<=N;j++){
    const v=S(j*Math.PI/N)*r,b=t-C(j*Math.PI/N)*r;
    const k=shade(tone,1+gloss*(.45*C((j/N-.22)*7)+.09*S(j)));
    quad(q(a,y-dy-u),q(b,y-dy-v),q(b,y+dy+v),q(a,y+dy+u),k);
    u=v;a=b;
   }
  }
  capsule(center,hY-.04,.0188,.220,.00008,shade(hardware,.27));
  capsule(center,hY-.04,.018,.2192,.00018,shade(hardware,.89),.33);
  capsule(center,hY-.04,.0098,.030,.00027,shade(hardware,.14));
  capsule(center,hY-.04,.008,.028,.00033,shade(hardware,.64),.45);
  for(const y of [hY+.058,hY-.138]){
   capsule(center,y,.0056,.0056,.00025,shade(hardware,.39));
   capsule(center,y,.0048,.0048,.00034,shade(hardware,.92),.57);
   const slit=(w,h)=>quad(p(W+.00039,y-h,depth(center-w)),p(W+.00039,y-h,depth(center+w)),
    p(W+.00039,y+h,depth(center+w)),p(W+.00039,y+h,depth(center-w)),shade(hardware,.22));
   slit(.00142,.0004);slit(.0004,.00142);
  }
  renderer.draw(verts,n,cam,angle);
  api.metrics={height:H,width:W,clearance:3.4-T,thickness:D,angle,turn,close,corner,rebateDepth:step,rebateWidth:cut,frontInset:front,backInset:rear,canvas:[canvas.width,canvas.height],triangles:n/30};
  api.shown=state.code;api.frame++;
 }
 const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const duration=x=>reduce?0:x;
 function run(t=performance.now()){
  cancelAnimationFrame(raf);raf=0;if(!state||paused)return;
  if(doorMove){
   const f=clamp((t-doorMove.t)/doorMove.ms,0,1);
   angle=mix(doorMove.start,doorMove.end,.5-.5*C(Math.PI*f));
   if(f>=1){angle=doorMove.end;doorMove=doorMove.next?{...doorMove.next,t}:null}
  }
  if(camMove){
   const f=clamp((t-camMove.t)/camMove.ms,0,1),r=.5-.5*C(Math.PI*f);
   close=mix(camMove.a,camMove.b,r);corner=mix(camMove.lo,camMove.hi,r);turn=mix(camMove.c,camMove.d,r);
   if(f>=1)camMove=null;
  }
  const moving=!!(doorMove||camMove||drag),low=innerWidth<750||navigator.deviceMemory<=4||navigator.hardwareConcurrency<=4;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const dpr=Math.min(renderer.soft?Math.max(1.15,devicePixelRatio):devicePixelRatio,low?1.8:2,
    Math.sqrt((moving?(renderer.soft?106000:cpu?105000:low?305000:780000):(cpu?940000:low?1220000:2500000))/(w*h||1)));
  const x=Math.max(2,Math.round(w*dpr)),y=Math.max(2,Math.round(h*dpr));
  if(canvas.width!==x||canvas.height!==y){canvas.width=x;canvas.height=y}
  n=0;geometry();
  if(camMove||doorMove)raf=requestAnimationFrame(run);
 }
 const target=st=>st.open?st.dir*1.12:0;
 function animateDoor(){
  const end=target(state),start=angle;
  if(reduce||Math.abs(end-start)<.00001){angle=end;doorMove=null;return}
  const move=(a,b)=>({start:a,end:b,t:performance.now(),ms:Math.max(230,730*Math.abs(b-a)/1.12)});
  if(start*end<0){doorMove=move(start,0);doorMove.next=move(0,end)}
  else doorMove=move(start,end);
 }
 function camera(key,instant=false){
   const newTurn=key==='angle'?.216:key==='free'?turn:0,newClose=key==='corner'||key==='edge'?1:0,newCorner=key==='corner'?1:0;
   if(instant||reduce){turn=newTurn;close=newClose;corner=newCorner;camMove=null}
   else if(mode!==key||Math.abs(newTurn-turn)+Math.abs(newClose-close)+Math.abs(newCorner-corner)>.0001)camMove={t:performance.now(),ms:duration(Math.abs(newClose-close)+Math.abs(newCorner-corner)>.1?635:430),lo:corner,hi:newCorner,a:close,b:newClose,c:turn,d:newTurn};
   mode=key;run();
 }
 function bind(s){
  if(integrated(s))mat=lining=panelWall(s,source,lining);
  else{lining=null;mat=source}
  mat.matte=defocus(mat,s);renderer.set(mat,s);
 }
 function set(s,m,key,instant){
  source=m;paused=false;state={...s};bind(state);
  if(instant){angle=target(state);doorMove=null}
  if(mode===key&&!instant)run();else camera(key,instant);
 }
 function update(s){
  const before=target(state),refit=integrated(s)&&jointOffset(s)!==jointOffset(state);
  state={...s};if(refit)bind(state);
  if(before!==target(state))animateDoor();run();
 }
 canvas.onpointerdown=e=>{
  if(e.button!==0||drag)return;
  canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,a:turn,near:close,moved:false};
 };
 canvas.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.moved && Math.abs(dx)+Math.abs(dy)<5)return;
  if(!drag.moved){drag.moved=true;mode='free';free()}
  camMove=null;turn=clamp(drag.a-dx*.002,-.235,.235);
  if(drag.near>.1)close=clamp(drag.near+dy*.0035,0,1);
  if(!raf)raf=requestAnimationFrame(run);
 };
 canvas.onpointerup=e=>{
   if(drag?.id!==e.pointerId)return;
   const click=!drag.moved;drag=null;
   if(click&&Math.abs(e.offsetX-canvas.clientWidth/2)<canvas.clientHeight*.23)toggle();
   else run();
 };
 canvas.onpointercancel=()=>{drag=null;run()};
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();paused=true});
 canvas.addEventListener('webglcontextrestored',()=>{renderer.init();if(mat){renderer.set(mat,state);paused=false;run()}});
 new ResizeObserver(()=>{if(!paused&&canvas.clientWidth&&canvas.clientHeight)run()}).observe(canvas);
 return {set,update,camera,detail:()=>mat?.tex.height>2000,mode:()=>mode,pause(){paused=true;cancelAnimationFrame(raf);raf=0;drag=null},resume(s,key){paused=false;state={...s};angle=target(state);doorMove=null;camera(key,true)}};
}


makeScene.lining=panelWall;
