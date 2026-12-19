// 在此目录安装 ag-psd 和 @napi-rs/canvas 后，运行 node build.cjs 白银之城文件路径 告示牌文件路径
if(process.argv.length!==4)throw Error('请依次提供白银之城和告示牌的 PSD 路径')
const fs=require('fs'),ag=require('ag-psd'),{createCanvas,ImageData}=require('@napi-rs/canvas')
ag.initializeCanvas(createCanvas,(width,height)=>new ImageData(width,height))
function extract(file){
 const p=ag.readPsd(fs.readFileSync(file),{useImageData:true,skipCompositeImageData:true,skipThumbnail:true})
 const {width:w,height:h}=p, base=createCanvas(w,h),ctx=base.getContext('2d'),fields=[],data={w,h,fields}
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
 if(l.text&&!['引号','序号'].includes(l.name)){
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
 data.bg=url(base,'jpeg')
 const [x,y,b,d]=data.frame,c=createCanvas(b,d)
 c.getContext('2d').drawImage(overlay.canvas,-x,-y)
 data.overlay=url(c,'webp')
 return data
}
const templates=process.argv.slice(2).map(extract)
fs.writeFileSync('设计工坊.html',fs.readFileSync('studio.template.html','utf8').replace('__CARDS__',()=>JSON.stringify(templates)))
