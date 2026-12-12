/** Local validation + contact sheets. Run `node texprocess/verify.cjs` after build.cjs. */
const sharp=require('sharp'), fs=require('node:fs'), crypto=require('node:crypto'), assert=require('node:assert/strict');
sharp.cache(false);sharp.concurrency(1);
const base='buildtex/', out='texprocess/', json=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const records=json('original/index.json'), prepared=json(base+'catalog.json');
const labels=fs.existsSync('upload') ? [...fs.readFileSync('upload/'+fs.readdirSync('upload').find(f=>f.endsWith('.md')),'utf8').matchAll(/\| \d+ \| \[(H\d+) (ST\d+)\]\(([^ )]+)\) \| (.+?) \|/g)].map(([_,code,st,url,name])=>({code,st,url,name})) : records.map(({code,st,url,name})=>({code,st,url,name}));
assert.equal(labels.length,77);assert.equal(new Set(labels.map(x=>x.code+' '+x.st)).size,77);
assert.deepEqual(prepared.map(({code,st,url,name})=>({code,st,url,name})),labels);
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const sum=(a)=>a.reduce((x,y)=>x+y,0);
const r=n=>Math.round(n*1000)/1000;
const channels={thumb:new Set(),base:new Set(),detail:new Set(),source:new Set()};
const sizes={thumb:0,base:0,detail:0,source:0,catalog:fs.statSync(base+'catalog.json').size};
function estimate(buf,w){
  let x=0,y=0;
  for(let i=0;i<buf.length-w;i++)if(i%w!==w-1){
    x+=Math.abs(buf[i]-buf[i+1]); y+=Math.abs(buf[i]-buf[i+w]);
  }
  return r(x/y)
}
async function inspect(d,i){
  const p=prepared[i], meta=json(out+'qa/'+d.code+'.json');
  assert.equal(d.sha256,meta.sha256);
  const bytes=fs.readFileSync(d.file);
  assert.equal(hash(bytes),d.sha256);
  channels.source.add(d.sha256);sizes.source+=bytes.length;
  assert.equal(d.code,p.code);assert.equal(p.src,d.src);
  assert.equal(p.detail,true);assert.equal(p.grain,'vertical');assert.equal(p.mmLong,2800);assert.equal(p.mmShort,1300);
  assert.deepEqual(p.sourcePixels,[3685,7937]);
  const files=[['base',p.texture,p.basePixels],['thumb',p.thumb,[96,96]],['detail',p.detailPath,p.detailPixels]];
  for(const [role,file,px] of files) {
    const bytes=fs.readFileSync(base+file);
    assert.equal(hash(bytes),meta.assets.find(x=>x.path===file).sha256);
    channels[role].add(hash(bytes));sizes[role]+=bytes.length;
    const {info}=await sharp(bytes).raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width,info.height],px);assert.equal(info.channels,3);
  }
  const gm=await sharp(base+p.texture).resize(120,384).greyscale().raw().toBuffer();
  const slopeRatio=estimate(gm,120);
  const sm=await sharp(base+p.texture).resize(50,160).raw().toBuffer();
  const hm=await sharp(base+p.detailPath).resize(50,160).raw().toBuffer();
  const diff=r(sum(Array.from(sm,(x,i)=>Math.abs(x-hm[i])))/sm.length);
  assert.ok(diff<4,'base/detail mismatch '+p.code);
  return {code:p.code,st:p.st,grainRatio:slopeRatio,baseDetailMAE:diff,join:p.join,periodMM:p.periodMM,minUntouchedHeight:meta.minUntouchedHeight,small:sm};
}
function closest(items){
  const pairs=[];
  for(let i=0;i<items.length;i++){
    for(let j=0;j<i;j++){
      const a=items[i],b=items[j];let s=0;
      for(let k=0;k<a.small.length;k++)s+=Math.abs(a.small[k]-b.small[k]);
      pairs.push([a.code,b.code,r(s/a.small.length)])
    }
  }
  return pairs.sort((a,b)=>a[2]-b[2]).slice(0,8)
}
const svg=(w,h,content)=>Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><g font-family="DejaVu Sans, sans-serif" fill="#222">'+content+'</g></svg>');
async function contact(){
  const columns=11, cell=138, margin=27, top=94, row=427, left=28, width=left*2+columns*cell, height=top+7*row+8;
  const layers=[];
  let text='<text x="35" y="46" font-size="26" font-weight="600">SECRETUM PRO / EGGER</text><text x="35" y="73" font-size="16">77 декоров в масштабе полотна 1000 × 3200 мм. Верхние 400 мм продолжены по рисунку исходной плиты.</text>';
  for (const [i,d] of prepared.entries()) {
    if(!fs.existsSync(base+d.texture))continue;
    const x=left+(i%columns)*cell+9, y=top+Math.floor(i/columns)*row;
    const input=await sharp(base+d.texture).resize(120,384).png().toBuffer();
    layers.push({input,top:y,left:x});
    text+='<text x="'+(x+60)+'" y="'+(y+405)+'" text-anchor="middle" font-size="15">'+d.code+' '+d.st+'</text>';
  }
  layers.push({input:svg(width,height,text),top:0,left:0});
  await sharp({create:{width,height,channels:3,background:'#f7f6f3'}}).composite(layers).jpeg({quality:92,mozjpeg:true}).toFile(out+'contact.jpg');
}
(async()=>{
  if(process.argv.includes('--contact'))return contact();
  const items=[];
  for(const [i,d] of records.entries())items.push(await inspect(d,i));
  const nearest=closest(items);assert.ok(nearest[0][2]>1);
  const fileCounts=Object.fromEntries(Object.entries(channels).map(([k,v])=>[k,v.size]));
  for(const [k,v] of Object.entries(fileCounts))assert.equal(v,77,k+' files must be unique');
  const overview={fileCounts,sizes,allWebBytes:sizes.thumb+sizes.detail+sizes.base+sizes.catalog,
    minGrainRatio:Math.min(...items.map(d=>d.grainRatio)),maxBaseDetailMAE:Math.max(...items.map(d=>d.baseDetailMAE)),
    minUntouchedHeight:Math.min(...items.map(x=>x.minUntouchedHeight)),detectedRepeat:items.filter(x=>x.periodMM).length,
    matchedPatch:items.filter(x=>!x.periodMM).map(x=>x.code),nearestByRGB_MAE:nearest};
  console.log(overview);
  fs.writeFileSync(out+'report.json',JSON.stringify({overview,decor:items.map(({small,...rest})=>rest)},null,2)+'\n');
  await contact();
})().catch(err=>{console.error(err);process.exitCode=1});
