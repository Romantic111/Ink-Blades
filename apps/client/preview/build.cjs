// 在预览目录运行 node build.cjs 白银之城文件路径 告示牌文件路径
// 已有模板的顺序对应旧工程索引，新增同版式模板时追加，展示排序单独处理。
const catalog=[
 {id:'silver-city',name:'白银之城',source:'绯瞳',layout:'silver',variant:'星纹卷宗版（柔光新字版）'},
 {id:'notice-board',name:'告示牌',source:'绯瞳',layout:'paper',variant:'复古报刊'}
]
if(process.argv.length!==catalog.length+2)throw Error('请按模板目录顺序提供 PSD 文件')
const fs=require('fs'),ag=require('ag-psd'),{createCanvas,ImageData}=require('@napi-rs/canvas')
ag.initializeCanvas(createCanvas,(width,height)=>new ImageData(width,height))
function extract(file){
 const p=ag.readPsd(fs.readFileSync(file),{useImageData:true,skipCompositeImageData:false,skipThumbnail:true})
 const {width:w,height:h}=p, base=createCanvas(w,h),ctx=base.getContext('2d'),fields=[],data={w,h,fields}
 const nativeText=[]
 const band=createCanvas(w,h).getContext("2d")
 let overlay,mask
 function url(canvas,type='png'){return canvas.toDataURL('image/'+type,.96)}
 function walk(group,opacity=1,section=''){
 let clip
 for(const l of group.children||[]){
 if(l.hidden)continue
 if(l.children){
 if(l.mask){mask=l.mask;data.frame=[mask.left,mask.top,mask.right-mask.left,mask.bottom-mask.top]}
 walk(l,opacity*l.opacity,/^技能[一二]$/.test(l.name)?l.name:section)
 if(l.mask){overlay=createCanvas(w,h).getContext('2d');mask=null}
 continue
 }
 if(!l.imageData)continue
 const {width,height}=l.imageData,x=l.left,y=l.top
 const c=createCanvas(width,height),t=c.getContext('2d')
 t.putImageData(new ImageData(l.imageData.data,width,height),0,0)
 if(l.name==='序号')continue
 if(mask)data.art={x,y,img:url(c,'webp')}
 if(section&&!l.text){
 if(section==='技能一'){band.globalAlpha=opacity*l.opacity;band.drawImage(c,x,y)}
 continue
 }
 if(l.text&&l.name!=='引号'){

 if(['报头','特刊','刊号','刊年','报头英文','版次','图号','图注副题'].includes(l.name))nativeText.push({c,x,y})
 fields.push({key:section+l.name,x,y,width,height,value:l.text.text,img:url(c)})
 continue
 }
 if(/^银球 /.test(l.name)){if(l.name==='银球 1')data.orb={x,y,img:url(c)};continue}
 if(l.name.startsWith('手迹')){data.sign={x,y,img:url(c)};continue}
 if(l.clipping&&clip){
 const m=createCanvas(width,height),mc=m.getContext('2d')
 mc.drawImage(clip.c,clip.x-x,clip.y-y)
 t.globalCompositeOperation='destination-in';t.drawImage(m,0,0)
 }else clip={c,x,y}
 for(const a of [ctx,overlay].filter(Boolean)){
 a.save()
 if(mask){a.beginPath();a.rect(...data.frame);a.clip()}
 a.globalAlpha=opacity*l.opacity
 if(['multiply','screen'].includes(l.blendMode))a.globalCompositeOperation=l.blendMode
 a.drawImage(c,x,y);a.restore()
 }
 }
 }
 walk(p)
 const box=data.orb?[78,1379,1304,86]:[135,1378,1376,62]
 const strip=createCanvas(box[2],box[3])
 strip.getContext('2d').drawImage(band.canvas,-box[0],-box[1])
 data.band=url(strip)
 data.bg=url(base,'jpeg')
 const [ax,ay,aw,ah]=data.frame
 const artCanvas=createCanvas(aw,ah)
 artCanvas.getContext('2d').drawImage(base,-ax,-ay)
 data.nativeArt=url(artCanvas,'webp')
 ctx.clearRect(ax,ay,aw,ah)
 if(data.orb)ctx.drawImage(overlay.canvas,ax,ay,aw,ah,ax,ay,aw,ah)
 for(const entry of nativeText)ctx.drawImage(entry.c,entry.x,entry.y)
 data.nativeFrame=url(base,'webp')
 const [x,y,b,d]=data.frame,c=createCanvas(b,d)
 c.getContext('2d').drawImage(overlay.canvas,-x,-y)
 data.overlay=url(c,'webp')
 const mini=createCanvas(320,448)
 ctx.putImageData(new ImageData(p.imageData.data,w,h),0,0)
 mini.getContext('2d').drawImage(base,0,0,320,448)
 data.thumb=mini.toDataURL('image/jpeg',.83)
 return data
}
// 目录只带缩略图与字段默认值。模板包独立发布，浏览器按需读取。
fs.mkdirSync('packs',{recursive:true})
const templates=process.argv.slice(2).map((file,i)=>{
 const {thumb,w,h,nativeFrame,nativeArt,...pack}=extract(file)
 const {id}=catalog[i]
 // 正式工坊使用原生图层，模板包只保存图片和布局，不包含可执行脚本。
 const silver=catalog[i].layout==='silver'
 const make=(kind,x,y,w,h,size=32)=>({kind,x,y,w,h,size,auto:true,angle:0})
 const layers=[
  {...make('image',...pack.frame.map(n=>Math.round(n*750/w))),label:'模板立绘',src:nativeArt},
  {...make('image',0,0,750,1050),label:'模板底图 · '+catalog[i].name+' · 来源：'+catalog[i].source,src:nativeFrame},
  silver?make('title',70,490,122,24,18):make('title',506,204,132,26,19),
  silver?make('name',52,522,329,88,76):make('name',391,242,288,91,63),
  silver?make('hp',546,17,170,42,28):make('hp',439,363,106,29,21),
  ...(!silver?[{...make('image',420,432,241,58,18),label:'引文',text:'在故事里，遇见另一个自己。',useText:true}]:[]),
  {...make('image',silver?290:311,silver?998:949,silver?168:130,26,19),label:'扩展名',text:catalog[i].name,useText:true},
  silver?make('skills',47,681,654,274,26):make('skills',62,612,626,305,27)
 ]
 fs.writeFileSync('packs/'+catalog[i].name+'.ibpack',JSON.stringify({name:catalog[i].name,source:catalog[i].source,theme:silver?1:2,layers}))
 const payload='window.ibTemplatePack='+JSON.stringify(pack)
 const revision=require('node:crypto').createHash('sha256').update(payload).digest('hex').slice(0,16)
 const path='packs/'+id+'.js'
 fs.writeFileSync(path,payload)
 return {...catalog[i],w,h,thumb,path,revision,bytes:Buffer.byteLength(payload),fields:pack.fields.map(({key,value})=>({key,value}))}
})
// 把社区样式和标识内联，离线打开时无需访问网站。
const read=path=>fs.readFileSync(path,'utf8')
const glass=read('../src/styles/main.css').match(/:root\[data-style='glass'\],\s*:root\[data-style='glass'\] body\s*\{[^}]+\}/)
if(!glass)throw Error('没有找到霜琉璃背景')
const html=read('studio.template.html')
 .replaceAll('__LOGO__','data:image/png;base64,'+fs.readFileSync('../src/assets/ink-blades-logo.png').toString('base64'))
 .replace('__TOKENS__',()=>read('../src/styles/design-tokens.css'))
 .replace('__GLASS__',()=>glass[0])
 .replace('__SCRIPT__',()=>read('studio.js'))
 .replace('__CARDS__',()=>JSON.stringify(templates))
fs.writeFileSync('catalog.json',JSON.stringify(templates))
fs.writeFileSync('设计工坊.html',html)
