/**
 * Deterministic UV texture packing for Secretum PRO.
 * Run at the project root using Node ≥ 22 with sharp 0.35.6
 *   node texprocess/build.cjs            # whole palette, catalog + audit JSON
 *   node texprocess/build.cjs H1180 ...  # selected scans
 *
 * Source files are read-only. wood runs up the long axis.
 * Avoid stretching, mirrored seams or borrowing another decor.
 * Use the central 1000 mm across the board, preserving the original bottom.
 * Match the printed repeat on each scan. At heights above the scanned board,
 * continue using a second patch of that very scan shifted by one repeat.
 * The join follows a least-error path in a narrow overlap entirely above
 * 2700 mm on 2800 mm boards. Weak repeats use local patch matching.
 */
'use strict';
const sharp = require('sharp'), fs = require('node:fs'), crypto=require('node:crypto');
sharp.cache(false); sharp.concurrency(1);
const out='buildtex', qa='texprocess/qa';
for (const dir of [out,out+'/thumb',out+'/detail',qa])fs.mkdirSync(dir,{recursive:true});
const records=JSON.parse(fs.readFileSync('original/index.json'));
const webName=(c,dir='')=>dir+c+'.webp';
const available=x=>Boolean(x.file && fs.existsSync(x.file));
const round=x=>Math.round(x*100)/100;
function save(name,bytes){const tmp=name+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,bytes);fs.renameSync(tmp,name)}
function json(name,data){save(name,JSON.stringify(data,null,2)+'\n')}
const digest=a=>crypto.createHash('sha256').update(a).digest('hex');
const srcW=1300,srcH=2800, W=1000,H=3200,left=(srcW-W)/2,ext=H-srcH;
const stride=3*srcW;
function pattern(gray,w,h) {
  function test(dx,dy,xstep,ystep,top=6,bottom=h-dy-6) {
    let n=0,s=0;
    for(let y=top;y<bottom;y+=ystep) {
      let i=y*w+Math.ceil(w*.12)+(y%3);
      let stop=(y+1)*w-Math.ceil(w*.12);
      for(;i<stop;i+=xstep){s+=Math.abs(gray[i]-gray[i+dy*w+dx]);n++}
    }
    return s/n;
  }
  let best=Infinity, shift=0,sx=0;
  // Search at one mm per texel and a sparse set of evaluation points.
  for(let dy=790;dy<=2250;dy++){
    let e=test(0,dy,27,29);
    if(e<best){best=e;shift=dy}
  }
  function refine(rangeX,rangeY,top,bottom) {
    let ix=sx,iy=shift;
    best=Infinity;
    for(let dx=ix-rangeX;dx<=ix+rangeX;dx++)
      for(let dy=iy-rangeY;dy<=iy+rangeY;dy++){
        let e=test(dx,dy,8,7,top,bottom);
        if(e<best){best=e;shift=dy;sx=dx}
      }
  }
  refine(3,5);
  const control=test(0,935,5,8), error=best, fit=error/control;
  let mode='scan-repeat';
  if(fit>.53) {
    // Weak periodicity. Compare only near the join, inside the top 100 mm.
    mode='matched-patch';best=Infinity;
    for(let dx=-104;dx<=104;dx+=4)for(let dy=680;dy<=2450;dy+=4){
      const e=test(dx,dy,17,11,12,88);
      if(e<best){best=e;shift=dy;sx=dx}
    }
    refine(4,4,10,90);
  }
  return {method:mode,offsetXmm:sx,offsetYmm:shift,repeatMAE:round(error),controlMAE:round(control),ratio:round(fit)};
}
function texture(scan) {
  const gray=new Uint8Array(srcW*srcH);
  for(let i=0;i<gray.length;i++)gray[i]=(scan[3*i]+2*scan[3*i+1]+scan[3*i+2]+2)>>2;
  const stats=pattern(gray,srcW,srcH);
  const dx=stats.offsetXmm,dy=stats.offsetYmm,ofs=3*(dx+dy*srcW);
  const paths=new Int8Array(W*100);
  let cost=new Float64Array(100),now=new Float64Array(100);
  // Dynamic-programming seam joining the same pattern at low-error texels.
  let low=11,high=87;
  for(let x=0;x<W;x++){
    for(let y=low;y<=high;y++){
      let m=cost[y],step=0;
      for(let d=Math.max(low-y,-2);d<=Math.min(high-y,2);d++){
        let v=cost[y+d]+Math.abs(d)*.7;
        if(v<m){m=v;step=d}
      }
      let idx=3*(y*srcW+x+left),err=0;
      for(let j=idx-stride;j<=idx+stride;j+=stride){
        err+=Math.abs(scan[j]-scan[j+ofs])+Math.abs(scan[j+1]-scan[j+ofs+1])+Math.abs(scan[j+2]-scan[j+ofs+2]);
      }
      paths[x*100+y]=step;
      now[y]=m+err/9;
    }
    [cost,now]=[now,cost];
  }
  const seam=new Uint8Array(W);
  let pos=low;
  for(let y=low+1;y<=high;y++)if(cost[y]<cost[pos])pos=y;
  stats.seamMAEUpper=round(cost[pos]/W);
  for(let x=W-1;x>=0;x--){seam[x]=pos;pos+=paths[x*100+pos]}
  const out=Buffer.allocUnsafe(W*H*3);
  const feather=stats.method==='scan-repeat'?3:7;
  for(let y=-ext;y<srcH;y++){
    let from=stride*y+3*left,to=(ext+y)*W*3;
    if(y<low-feather||y>high+feather){
      from+=y<0?ofs:0;
      if(y>=0&&y<low-feather)from+=ofs;
      scan.copy(out,to,from,from+W*3);
    }else{
      for(let x=0;x<W;x++){
        let t=Math.max(0,Math.min(1,.5+.5*(y-seam[x])/feather));
        t=t*t*(3-2*t);
        for(let c=0;c<3;c++,from++,to++)out[to]=Math.round(scan[from]*t+scan[from+ofs]*(1-t));
      }
    }
  }
  stats.minUntouchedHeight=srcH-Math.max(...seam)-feather;
  return {map:out,stats}
}
async function bake(d){
  const c=d.code;
  const input=sharp(d.file);
  const m=await input.metadata();
  if(Math.abs(m.width/m.height-srcW/srcH)>.0015)throw new Error(c+' unexpected source size '+m.width+'×'+m.height);
  const src=await input.toColourspace('srgb').removeAlpha().resize(srcW,srcH,{fit:'fill',fastShrinkOnLoad:false,kernel:'lanczos3'}).raw().toBuffer();
  const {map,stats}=texture(src);
  const raw={width:W,height:H,channels:3};
  const bakeImg=()=>sharp(map,{raw});
  let slots=[];
  async function pack(s,dir,q){
    const baked=await s.webp({quality:q,effort:4,smartSubsample:true}).toBuffer();
    let name=webName(c,dir);
    save(out+'/'+name,baked);
    slots.push({path:name,bytes:baked.length,sha256:digest(baked)});
  }
  await pack(bakeImg().resize(480,1536),'',86);
  await pack(bakeImg().extract({left:140,top:1110,width:720,height:720}).resize(96,96),'thumb/',85);
  await pack(bakeImg(),'detail/',86);
  const report={code:c,sha256:d.sha256,file:d.file,sourcePixels:[m.width,m.height],sourceDpi:m.density||null,sourceFormat:m.format,
    sourceMM:[srcW,srcH],targetMM:[W,H],placement:'bottom-centered',cropLeftMM:left,grain:'vertical',...stats,assets:slots};
  json(qa+'/'+c+'.json',report);
  console.log(c,stats.method,stats.offsetXmm,stats.offsetYmm,stats.repeatMAE,stats.ratio,stats.seamMAEUpper,slots.map(x=>Math.round(x.bytes/1024)).join('/'));
}
function catalog(){
  const manifest=records.map(d=>{
    const {code,st,name,url,src}=d;
    const ready=available(d)&&fs.existsSync(qa+'/'+code+'.json');
    const qaRec=ready?JSON.parse(fs.readFileSync(qa+'/'+code+'.json')):null;
    const item={code,st,name,url,src,mmLong:srcH,mmShort:srcW,sourcePixels:qaRec?.sourcePixels,
      grain:'vertical',thumb:webName(code,'thumb/'),texture:webName(code),detail:!!qaRec,detailPath:webName(code,'detail/'),
      coverageMM:[W,H],basePixels:[480,1536],detailPixels:[W,H],join:qaRec?.method,periodMM:qaRec?.method==='scan-repeat'?qaRec.offsetYmm:null};
    return item;
  });
  json(out+'/catalog.json',manifest);
}
(async()=>{
  const selected=process.argv.slice(2);
  if(!selected.includes('--catalog')){
    const todo=records.filter(d=>available(d)&&(!selected.length||selected.includes(d.code))).sort((a,b)=>(a.code!=='H1180')-(b.code!=='H1180'));
    for(const d of todo){
      try{await bake(d)}catch(e){console.error(e);process.exitCode=1}
    }
  }
  catalog();
})()
