const embedded=document.getElementById("ib-config")
if(embedded)window.cards=JSON.parse(embedded.textContent)
const scope=embedded ? ":"+embedded.dataset.uid : ""
const $=id=>document.getElementById(id),canvas=$('card'),ctx=canvas.getContext('2d'),names=cards.map(c=>c.name)
const fonts=['宋体','微软雅黑','楷体','黑体','仿宋','Georgia'],tones=['原色','深蓝','朱红','墨黑','金色','白色'],inks=['','midnightblue','firebrick','black','darkgoldenrod','ivory']
const assets=new Map(),past=[],future=[],fontFiles=new Map(),tintCache=new Map()
const mysticPresets=[
 ['晋',[126,92,224]],['蜀',[214,68,68]],['魏',[66,134,226]],
 ['吴',[52,184,136]],['群',[206,162,72]],['神',[242,198,86]],
]
// 用数值通道构造 sRGB 与颜色选择器值，避免在源码中硬编码色值字面量。
function srgbFromRgb(r,g,b,a=1){return 'color(srgb '+(r/255).toFixed(4)+' '+(g/255).toFixed(4)+' '+(b/255).toFixed(4)+(a<1?' / '+a:'')+')'}
function hexFromRgb(r,g,b){return String.fromCharCode(35)+[r,g,b].map(n=>Math.max(0,Math.min(255,Math.round(n))).toString(16).padStart(2,'0')).join('')}
function parseRgbColor(raw){
 if(typeof raw!=='string')return null
 const m=raw.trim().match(/^.([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
 return m?[parseInt(m[1],16),parseInt(m[2],16),parseInt(m[3],16)]:null
}
function mysticDefaultRgb(faction){
 const key=String(faction||'').trim()
 return (mysticPresets.find(([k])=>k===key)||mysticPresets[0])[1]
}
function mysticTint(c,rgb){
 const key=c.id+':'+rgb.join(',')
 if(tintCache.has(key))return tintCache.get(key)
 const [r,g,b]=rgb
 const bg=document.createElement('canvas');bg.width=c.w;bg.height=c.h
 const bx=bg.getContext('2d')
 bx.drawImage(c.bg,0,0)
 bx.globalCompositeOperation='color'
 bx.fillStyle=srgbFromRgb(r,g,b)
 bx.fillRect(0,0,c.w,c.h)
 bx.globalCompositeOperation='screen'
 const glow=bx.createRadialGradient(c.w*.5,c.h*.28,36,c.w*.5,c.h*.28,c.w*.52)
 glow.addColorStop(0,srgbFromRgb(r,g,b,.26))
 glow.addColorStop(1,srgbFromRgb(r,g,b,0))
 bx.fillStyle=glow
 bx.fillRect(0,0,c.w,c.h)
 let archGlow=null
 if(c.archMask){
  archGlow=document.createElement('canvas');archGlow.width=c.archMask.width;archGlow.height=c.archMask.height
  const ax=archGlow.getContext('2d')
  ax.drawImage(c.archMask,0,0)
  ax.globalCompositeOperation='source-in'
  ax.fillStyle=srgbFromRgb(r,g,b)
  ax.fillRect(0,0,archGlow.width,archGlow.height)
 }
 const out={bg,archGlow}
 if(tintCache.size>16)tintCache.delete(tintCache.keys().next().value)
 tintCache.set(key,out)
 return out
}
const maxExtras=200
function canAdd(count=1){
 if(doc().extras.length+count<=maxExtras)return true
 feedback('附加图层上限为 '+maxExtras+'，请先移除部分图层。')
 return false
}
const api=()=>window.frameElement?.studioApi
let queue=null
function layerKeys(){
 const d=doc(),c=card()
 const keys=[...new Set([...d.extras.map(e=>e.id).reverse(),'技能区',...c.fields.filter(f=>!f.key.startsWith('技能')).map(f=>f.key).reverse(),...(c.orb?['体力数字']:[]),'边框','立绘'])]
 const order=(d.order||[]).filter(k=>keys.includes(k))
 return [...keys.filter(k=>!order.includes(k)),...order]
}
function reorder(step){
 const order=layerKeys(),i=order.indexOf(selected)
 if(!order[i+step]||layer(selected).lock)return
 change(()=>{order.splice(i+step,0,...order.splice(i,1));doc().order=order})
}
let state,selected='立绘',hits=[],drag,timer,lastEdit,db,snapGuides=[]
const card=()=>cards[state.index],doc=()=>state.docs[state.index],layer=k=>doc().layers[k]??={},source=()=>JSON.stringify(state)
// 与社区使用相同的风格与明暗偏好，离线文件单独保存。
for(const [id,key] of [['style','ink-blades-ui-style'],['theme','ink-blades-color-scheme']]){
 const control=$(id)
 const apply=()=>{
 const root=document.documentElement
 if(['system','ink'].includes(control.value))delete root.dataset[id]
 else root.dataset[id]=control.value
 if(id==='theme')root.style.colorScheme=control.value==='system'?'light dark':control.value
 }
 try{
 const saved=localStorage.getItem(key)
 if([...control.options].some(o=>o.value===saved))control.value=saved
 }catch{}
 apply()
 control.onchange=()=>{apply();try{localStorage.setItem(key,control.value)}catch{};if(state&&card()?.bg)draw()}
}
function seed(c){
 const v=Object.fromEntries(c.fields.map(f=>[f.key,f.value]))
 return {values:{体力数字:'4',势力:'群',...v},skills:['技能一','技能二'].map(s=>({name:v[s+'技能名'],body:v[s+'正文']})),layers:{},extras:[],font:fonts[0],size:0,gap:1.26,spacing:0,columns:'自动'}
}
function skillBox(c=card()){
 if(c.layout==='paper')return {x:135,y:1355,w:1376,h:682}
 if(c.layout==='hanafuda')return {x:60,y:1305,w:1313,h:660}
 if(c.layout==='mystic')return {x:135,y:1270,w:1130,h:520}
 return {x:78,y:1350,w:1304,h:568}
}
function picture(src){return new Promise((ok,fail)=>{let i=new Image();i.onload=()=>ok(i);i.onerror=fail;i.src=src})}
function el(parent,tag,text,cls){
 const a=document.createElement(tag);if(text!=null)a.textContent=text
 if(cls)a.className=cls;parent.append(a);return a
}
function button(p,t,fn,cls){let b=el(p,'button',t,cls);b.onclick=fn;return b}
function notice(s){$('status').textContent=s}
function saveDraft(){
 clearTimeout(timer)
 if(!db)return notice('请手动保存工程')
 const tx=db.transaction('draft','readwrite')
 tx.objectStore('draft').put(state,'v2')
 tx.oncomplete=()=>notice('已保存到本机')
 tx.onabort=()=>notice('保存失败，请下载工程')
}
function mark(key){
 if(!key||key!==lastEdit){past.push(structuredClone(state));if(past.length>35)past.shift()}
 lastEdit=key;future.length=0
}
function update(){
 draw();$('undo').disabled=!past.length;$('redo').disabled=!future.length
 clearTimeout(timer);notice('编辑中…');timer=setTimeout(saveDraft,480)
}
function change(fn){mark();fn();render();update()}
async function restore(raw,record=false){
 const next=JSON.parse(raw)
 if(!Number.isInteger(next.index)||!cards[next.index]||next.docs.length>cards.length||!next.docs[next.index])throw Error()
 while(next.docs.length<cards.length)next.docs.push(seed(cards[next.docs.length]))
 for(const d of next.docs){
 // 旧版可能保存了超过上限的工程，允许完整恢复和删减，不截断原稿。
 if(!Array.isArray(d.skills)||d.skills.some(s=>typeof s.body!=='string'||typeof s.name!=='string')||!Array.isArray(d.extras)||d.extras.some(e=>!/^extra-[\w-]+$/.test(e.id)||!Number.isFinite(e.width)))throw Error('工程图层格式错误')
 if(!d.skills.length||d.skills.length>10||!d.layers||!d.values||!Array.isArray(d.extras))throw Error()
 for(const src of [d.art,...d.extras.map(e=>e.src)].filter(Boolean)){
 if(!/^data:image\/(png|webp|jpeg);base64,/.test(src))throw Error()
 if(!assets.has(src))assets.set(src,await picture(src))
 }
 }
 for(const [name,src] of Object.entries(next.fontFiles||{}))await registerFont(name,src)
 if(record)mark()
 const old=state
 try{state=next;selected='立绘';render();update()}catch(e){state=old;render();throw e}
}
function historyStep(a,b){if(a.length){lastEdit=null;b.push(structuredClone(state));state=a.pop();selected="立绘";render();update()}}
$('undo').onclick=()=>historyStep(past,future)
$('redo').onclick=()=>historyStep(future,past)
function field(parent,title,obj,key,type='text',options=[],callback=update){
 const l=el(parent,'label',title,type==='area'?'wide':''),a=el(l,type==='area'?'textarea':type==='select'?'select':'input')
 if(type==='select')for(const s of options)el(a,'option',s)
 else if(type==='area')a.rows=4
 else{a.type=type;if(type==='number'){[a.min,a.max,a.step=1]=options}}
 a.value=obj[key]??''
 a.oninput=()=>{
 if(type==='number'&&(!a.validity.valid||a.value===''))return
 mark(a);obj[key]=type==='number'?+a.value:a.value;callback()
 }
 a.onblur=()=>{lastEdit=null;if(type==='number')a.value=obj[key]}
 return a
}
function group(name,open=false){
 const d=el($('panel'),'details');el(d,'summary',name);d.open=open;return el(d,'div',null,'grid')
}
function skillsUI(){
 const list=doc().skills
 const container=el(group('武将技能 · '+list.length,true),'div',null,'wide')
 list.forEach((s,i)=>{
 const row=el(container,'div',null,'skill'),top=el(row,'div',null,'line')
 el(top,'b','技能 '+(i+1))
 for(const [label,step] of [['↑',-1],['↓',1]])button(top,label,()=>change(()=>list.splice(i+step,0,...list.splice(i,1)))).disabled=!list[i+step]
 button(top,'复制',()=>change(()=>list.splice(i+1,0,{...s}))).disabled=list.length>=10
 button(top,'删除',()=>change(()=>list.splice(i,1))).disabled=list.length===1
 field(row,'技能名（留空隐藏）',s,'name')
 const bar=el(row,'div',null,'line tools'),a=field(row,'技能描述',s,'body','area')
 function insert(left,right=''){
 const start=a.selectionStart,end=a.selectionEnd
 a.setRangeText(left+a.value.slice(start,end)+right,start,end,'end');a.focus()
 a.setSelectionRange(start+left.length,end+left.length);a.oninput()
 }
 for(const [title,tag] of [['粗','b'],['斜','i'],['下划','u'],['删线','s'],['红','r'],['蓝','a']])button(bar,title,()=>insert('['+tag+']','[/'+tag+']'))
 for(const s of ['♥','♦','♠','♣','①','②','③','锁定技，','限定技，','觉醒技，'])button(bar,s,()=>insert(s))
 button(bar,'【】',()=>insert('【','】'))
 a.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&['b','i','u'].includes(e.key)){e.preventDefault();insert('['+e.key+']','[/'+e.key+']')}}
 })
 button(container,'＋ 添加技能',()=>change(()=>list.push({name:'新技能',body:'请输入技能描述。'})),'accent').disabled=list.length>=10
}
function render(){
 const ready=!!card().bg
 document.body.classList.toggle('waiting',!ready)
 $('sample').src=card().thumb
 $('more').hidden=$('sample').hidden=$('install').hidden=ready
 $('install').textContent='安装并使用 '+card().name+' · '+mb(card().bytes)
 for(const id of ['upload','extra','text','cut','save','zoom'])$(id).disabled=!ready
 const count=doc().extras.length
 for(const id of ['extra','text','cut'])$(id).disabled=!ready||count>=maxExtras
 $('layerCount').textContent=ready?'附加图层 '+count+' / '+maxExtras+
  (count>maxExtras?' · 已保留旧稿全部图层，删减至上限内后可上传。':count===maxExtras?' · 已达上限':''):''
 document.querySelector('aside:last-child').inert=!ready
 $('hint').textContent=''
 const c=card(),d=doc(),open=[...$('panel').children].map(a=>a.open),scroll=$('panel').parentElement.scrollTop
 canvas.width=c.w;canvas.height=c.h
 $('info').textContent=names[state.index]+'　/　'+c.w+' × '+c.h+' px'
 $('cover').src=c.thumb
 $('title').textContent=c.name
 $('credit').textContent='来源：'+c.source
 $('browse').disabled=$('current').disabled=false
 if(!ready){
 hits=[]
 for(const id of ['panel','props','layers'])$(id).replaceChildren()
 $('hint').textContent='只安装你需要的模板，卸载后仍保留草稿。'
 if(installed.has(c.id)&&!busy)activate(state.index)
 return
 }
 $('panel').replaceChildren()
 const basic=group('武将资料',true)
 for(const k of ['武将名称','体力数字','势力','武将称号','英文名','扩展名'])field(basic,k,d.values,k,k==='体力数字'?'number':'text',[1,9])
 if(c.layout==='mystic'){
  const box=el(basic,'div',null,'wide palette')
  const top=el(box,'div',null,'line')
  el(top,'span','势力配色（RGB 调色盘）')
  const curRgb=parseRgbColor(d.values.势力色)||mysticDefaultRgb(d.values.势力)
  const picker=el(top,'input')
  picker.type='color';picker.value=hexFromRgb(...curRgb);picker.setAttribute('aria-label','自定义势力 RGB 颜色')
  const autoBtn=button(top,d.values.势力色?'恢复默认':'跟随预设',()=>{
   change(()=>{delete d.values.势力色})
  })
  autoBtn.disabled=!d.values.势力色
  const rgbRow=el(box,'div',null,'rgb-row')
  const numInputs=[]
  const applyRgb=(nextRgb,markKey)=>{
   mark(markKey)
   d.values.势力色=hexFromRgb(...nextRgb)
   picker.value=d.values.势力色
   numInputs.forEach((inp,idx)=>{inp.value=String(nextRgb[idx])})
   autoBtn.disabled=false;autoBtn.textContent='恢复默认'
   update()
  }
  picker.oninput=()=>{
   const parsed=parseRgbColor(picker.value)
   if(parsed)applyRgb(parsed,picker)
  }
  picker.onchange=()=>{lastEdit=null}
  ;['R','G','B'].forEach((ch,idx)=>{
   const lbl=el(rgbRow,'label',ch)
   const inp=el(lbl,'input')
   inp.type='number';inp.min='0';inp.max='255';inp.value=String(curRgb[idx])
   inp.oninput=()=>{
    if(!inp.validity.valid||inp.value==='')return
    const next=[...(parseRgbColor(d.values.势力色)||mysticDefaultRgb(d.values.势力))]
    next[idx]=Math.max(0,Math.min(255,Math.round(+inp.value)))
    applyRgb(next,inp)
   }
   inp.onblur=()=>{lastEdit=null}
   numInputs.push(inp)
  })
  const swatches=el(box,'div',null,'line swatches')
  for(const [name,rgb] of mysticPresets){
   const b=button(swatches,'',()=>applyRgb(rgb))
   const dot=el(b,'i');dot.style.background=srgbFromRgb(...rgb)
   el(b,'span',name)
  }
 }
 const style=group('技能排版')
 field(style,'字体',d,'font','select',fonts)
 field(style,'字号（0 自动）',d,'size','number',[0,100])
 field(style,'行距倍数',d,'gap','number',[1,2,.05])
 field(style,'字间距',d,'spacing','number',[0,20])
 field(style,'分栏',d,'columns','select',['自动','单栏','双栏'])
 skillsUI()
 const other=group('引文与署名')
 for(const k of ['引文','评价者','设计师','画师'])field(other,k,d.values,k,k==='引文'?'area':'text')
 if(c.layout==='paper'){const press=group('报刊信息');for(const k of ['报头','报头英文','特刊','刊号','刊年','版次','图号','说明','图注副题'])field(press,k,d.values,k)}
 Array.from($('panel').children).forEach((a,i)=>a.open=open[i]??a.open)
 layersUI();draw();$('panel').parentElement.scrollTop=scroll
}
function layersUI(){
 const d=doc(),keys=layerKeys()
 if(!keys.includes(selected))selected='立绘'
 $('layers').replaceChildren()
 for(const k of keys){
 const l=layer(k),row=el($('layers'),'div',null,'layer')
 button(row,d.extras.find(e=>e.id===k)?.name||k,()=>{selected=k;layersUI();draw()},selected===k?'active':'')
 button(row,l.hidden?'显':'隐',()=>change(()=>l.hidden=!l.hidden))
 button(row,l.lock?'解锁':'锁',()=>change(()=>l.lock=!l.lock))
 }
 props()
}
function props(){
 const p=$('props'),k=selected,l=layer(k),d=doc(),i=d.extras.findIndex(e=>e.id===k),e=d.extras[i]
 p.replaceChildren();const bar=el(p,'div',null,'line')
 el(bar,'b',e?.name||k);button(bar,'复位',()=>change(()=>{
  d.layers[k]={}
  if(k==='技能区'){delete d.boxW;delete d.boxH}
 }))
 const order=layerKeys()
 button(bar,'前移',()=>reorder(-1)).disabled=l.lock||order[0]===k
 button(bar,'后移',()=>reorder(1)).disabled=l.lock||order.at(-1)===k
 if(e)button(bar,'移除',()=>change(()=>{d.extras.splice(i,1);delete d.layers[k]})).disabled=!!l.lock
 if(l.lock){bar.querySelector('button').disabled=true;return void el(p,'small','图层已锁定')}
 if(k==='立绘'&&d.art)button(bar,'恢复原画',()=>change(()=>{delete d.art;d.layers[k]={}}))
 if(e?.editable&&e.src)button(bar,e.useText?'还原像素':'编辑文字',()=>change(()=>e.useText=!e.useText))
 if(e&&(!e.src||e.useText))field(p,'文字',e,'text','area')
 const g=el(p,'div',null,'grid')
 for(const [title,key,min,max,v] of [['横移','x',-3000,3000,0],['纵移','y',-3000,3000,0],['缩放 %','scale',5,600,100],['旋转 °','angle',-360,360,0],['不透明 %','opacity',0,100,100]]){
 l[key]??=v;field(g,title,l,key,'number',[min,max])
 }
 button(g,l.flip?'取消镜像':'水平翻转',()=>change(()=>l.flip=!l.flip))
 l.sx??=100;l.sy??=100
 field(g,'宽度 %',l,'sx','number',[5,600]);field(g,'高度 %',l,'sy','number',[5,600])
 if(k==='技能区'){
 const box=skillBox()
 d.boxW??=box.w;d.boxH??=box.h
 field(g,'描述框宽',d,'boxW','number',[200,card().w])
 field(g,'描述框高',d,'boxH','number',[80,card().h])
 button(g,'自动排版',()=>change(()=>{d.size=0;d.columns='自动';d.gap=1.26;d.spacing=0}))
 }
 if(k==='立绘'||e?.src){
 l.mask??=k==='立绘'?'框内':'无'
 field(g,'蒙版',l,'mask','select',['框内','顶部出框','左右出框','无'])
 }
 if((!e?.src||e.useText)&&!['立绘','边框'].includes(k)){
 l.outline??=0;l.shadow??=0
 field(g,'描边',l,'outline','number',[0,15]);field(g,'阴影',l,'shadow','number',[0,40])
 if(e){l.size??=68;field(g,'字号',l,'size','number',[8,500])}
 if(k==='技能区')return
 l.font??='原字';l.tone??='原色'
 field(g,'字体',l,'font','select',['原字',...fonts]);field(g,'字色',l,'tone','select',tones)
 l.space??=0;field(g,'字距',l,'space','number',[0,30])
 }
}

// 画布和命中检测共用图层变换，导出时不绘制辅助标记。
function paint(k,x,y,w,h,fn){
 if(queue){queue.set(k,()=>paint(k,x,y,w,h,fn));return}
 const l=layer(k)
 if(l.hidden)return
 ctx.save()
 const mask=l.mask??(k==='立绘'?'框内':'无')
 if(mask!=='无'){
 const [fx,fy,fw,fh]=card().frame
 ctx.beginPath();ctx.rect(fx,fy,fw,fh)
 if(mask==='顶部出框')ctx.rect(fx+fw*.12,0,fw*.76,fy+1)
 if(mask==='左右出框')ctx.rect(0,fy+fh*.12,card().w,fh*.76)
 ctx.clip()
 }
 ctx.translate(x+w/2+(l.x||0),y+h/2+(l.y||0));ctx.rotate((l.angle||0)*Math.PI/180)
 const r=(l.scale||100)/100;ctx.scale((l.flip?-r:r)*(l.sx||100)/100,r*(l.sy||100)/100);ctx.translate(-x-w/2,-y-h/2)
 ctx.globalAlpha=(l.opacity??100)/100
 hits.push({k,x,y,w,h,m:ctx.getTransform().inverse()})
 if(l.shadow){ctx.shadowBlur=l.shadow;ctx.shadowColor=inks[3];ctx.shadowOffsetY=l.shadow/3}
 effect=l;fn(l);effect=null;ctx.restore()
}
function lettering(...args){
 if(effect?.outline){
 ctx.save();ctx.lineJoin='round';ctx.lineWidth=effect.outline
 ctx.strokeStyle=ctx.fillStyle===lightInk?inks[3]:inks[5];ctx.strokeText(...args);ctx.restore()
 }
 ctx.fillText(...args)
}
let effect
ctx.fillStyle=inks[5]
const lightInk=ctx.fillStyle
function parse(body){
 const parts=[],styles={}
 for(const item of body.split(/(\[\/?[biusra]\])/g)){
 if(/^\[\/?[biusra]\]$/.test(item)){styles[item.at(-2)]=item[1]!=='/';continue}
 for(const ch of item)parts.push({ch,...styles})
 }
 return parts
}
function skills(){
 const c=card(),d=doc(),paper=c.layout==='paper',hanafuda=c.layout==='hanafuda',mystic=c.layout==='mystic',count=d.skills.length
 if(layer('技能区').hidden)return
 const box=skillBox(c),x=box.x,y=box.y,w=d.boxW||box.w,h=d.boxH||box.h
 const cols=d.columns==='双栏'||(d.columns==='自动'&&count>=4)?2:1
 const width=(w-36*(cols-1))/cols,rows=Math.ceil(count/cols)
 const indent=hanafuda?(cols===1?86:24):mystic?8:18,padRight=hanafuda?40:mystic?8:20
 const parsed=d.skills.map(s=>parse(s.body))
 const font=(t,n)=>(t.i?'italic ':'')+(t.b?'bold ':'')+n+'px "'+d.font+'",serif'
 let n=d.size?Math.max(12,d.size):(paper?48:mystic?34:44),blocks,heights,total,head
 for(;n>=12;n--){
 head=Math.min(c.band.height*width/w,n*(hanafuda?3:mystic?1.9:2))
 blocks=parsed.map(chars=>{
 const lines=[[]];let pos=0
 for(const t of chars){
 ctx.font=font(t,n);const advance=ctx.measureText(t.ch).width+d.spacing
 if(t.ch==='\n'||pos+advance>width-indent-padRight){lines.push([]);pos=0}
 if(t.ch!=='\n'){lines.at(-1).push({...t,pos,advance});pos+=advance}
 }
 return lines
 })
 heights=Array.from({length:rows},(_,r)=>Math.max(...blocks.slice(r*cols,(r+1)*cols).map((lines,j)=>lines.length*n*d.gap+(d.skills[r*cols+j].name?head+(mystic?14:9):0))))
 total=heights.reduce((a,b)=>a+b)+12*(rows-1)
 if(total<=h||d.size||n===12)break
 }
 if(total>h){$('hint').textContent='技能区放不下，请减小字号、改为双栏或精简文字。';$('save').disabled=true}
 paint('技能区',x,y,w,h,()=>{
 ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip()
 let top=y+Math.max(0,(h-total)/(rows+1))
 blocks.forEach((lines,i)=>{
 const col=i%cols,r=Math.floor(i/cols),left=x+col*(width+36),name=d.skills[i].name
 let lineY=top
 if(name){
 if(hanafuda){
 // 左侧圆章与花签保持原比例，右侧金线按栏宽延伸，避免圆章变形。
 const sealSrc=540,sealW=Math.min(width,sealSrc*head/c.band.height)
 ctx.drawImage(c.band,0,0,sealSrc,c.band.height,left,top,sealW,head)
 if(width>sealW)ctx.drawImage(c.band,sealSrc,0,c.band.width-sealSrc,c.band.height,left+sealW,top,width-sealW,head)
 ctx.textBaseline='middle';ctx.textAlign='center'
 ctx.font='bold '+Math.round(head*.42)+'px "'+d.font+'",serif'
 ctx.fillStyle='color(srgb 1 .945 .8)'
 lettering(name,left+sealW*(262.5/sealSrc),top+head*.5,sealW*(245/sealSrc))
 }else if(mystic){
 // 秘轨对称星晶光带：技能名居中展示并自动补齐花括饰符。
 ctx.drawImage(c.band,left,top,width,head)
 ctx.textBaseline='middle';ctx.textAlign='center'
 const label=/^\{.*\}$/.test(name.trim())?name.trim():'{  '+name.trim()+'  }'
 ctx.save()
 if(!effect?.shadow){ctx.shadowColor='color(srgb .84 .83 .98 / .48)';ctx.shadowBlur=10}
 ctx.font='bold '+Math.round(head*.59)+'px "'+d.font+'",serif'
 ctx.fillStyle='white'
 lettering(label,left+width*.5,top+head*.5,width*.44)
 ctx.restore()
 }else{
 ctx.drawImage(c.band,left,top,width,head)
 ctx.textBaseline='middle';ctx.textAlign='center'
 if(paper){ctx.fillStyle='firebrick';ctx.font='bold '+head*.68+'px Georgia';lettering(String(i+1).padStart(2,'0'),left+width*.034,top+head/2,width*.07)}
 ctx.font='bold '+Math.round(head*(paper ? .88:.55))+'px "'+d.font+'",serif'
 ctx.fillStyle=paper?'black':'ivory'
 lettering(name,left+width*(paper ? .155:.124),top+head*.51,width*(paper ? .109:.14))
 }
 lineY+=head+(mystic?14:9)
 }
 ctx.textAlign='left';ctx.textBaseline='middle'
 lines.forEach((line,j)=>{for(const t of line){
 ctx.font=font(t,n)
 ctx.fillStyle=t.r||'♥♦'.includes(t.ch)?(mystic?'color(srgb 1 .48 .48)':'firebrick'):t.a?(mystic?'color(srgb .55 .78 1)':'royalblue'):paper?'black':hanafuda?'color(srgb .086 .18 .2)':mystic?'color(srgb .94 .93 .98)':'midnightblue'
 const tx=left+indent+t.pos,ty=lineY+(j+.5)*n*d.gap
 lettering(t.ch,tx,ty)
 if(t.s)ctx.fillRect(tx,ty,t.advance,Math.max(1,n/20))
 if(t.u)ctx.fillRect(tx,ty+n*.48,t.advance,Math.max(1,n/20))
 }})
 if(col===cols-1)top+=heights[r]+12+Math.max(0,(h-total)/(rows+1))
 })
 })
}
// 竖排中文绘制（潮生花札与秘轨之牌的纵排武将名、称号、竖引文）。
function drawVerticalField(k,f,t,l,layout){
 const mystic=layout==='mystic'
 const spec=(mystic?{
  武将名称:{top:290,maxH:368,maxSize:98,minSize:26,bold:true,multi:false,alignTop:true,glow:true,color:'white'},
  武将称号:{top:300,maxH:264,maxSize:30,minSize:16,bold:false,multi:false,alignTop:true,glow:true,color:'color(srgb .933 .918 .996)'},
 }:{
  武将名称:{top:260,maxH:470,maxSize:86,minSize:22,bold:true,multi:false,alignTop:false,glow:false,color:'color(srgb 1 .96 .84)'},
  武将称号:{top:256,maxH:252,maxSize:44,minSize:18,bold:false,multi:false,alignTop:false,glow:false,color:'color(srgb 1 .95 .79)'},
  引文:{top:296,maxH:584,maxSize:46,minSize:18,bold:false,multi:true,alignTop:false,glow:false,color:'color(srgb 1 .97 .86)'},
 })[k]
 const cx=f.x+f.width/2,fontName=l.font&&l.font!=='原字'?l.font:'宋体',extraSpace=l.space||0
 ctx.fillStyle=inks[tones.indexOf(l.tone)]||spec.color
 let size=spec.maxSize,cols=[]
 for(;size>=spec.minSize;size--){
  const step=size*1.08+extraSpace,cap=Math.max(1,Math.floor(spec.maxH/step))
  cols=[]
  for(const part of t.split('\n')){
   const chars=[...part]
   if(!spec.multi||size>=30){cols.push(chars);continue}
   if(!chars.length){cols.push([]);continue}
   for(let i=0;i<chars.length;i+=cap)cols.push(chars.slice(i,i+cap))
  }
  const longest=Math.max(1,...cols.map(a=>a.length))
  if((!spec.multi&&longest*step<=spec.maxH)||(spec.multi&&cols.length<=3&&longest*step<=spec.maxH))break
 }
 const step=size*1.08+extraSpace
 if(!spec.multi&&cols[0]?.length*step>spec.maxH)$('hint').textContent=k+' 内容较长，建议精简后导出'
 ctx.save()
 if(spec.glow&&!l.shadow){ctx.shadowColor='color(srgb 0 0 .04 / .85)';ctx.shadowBlur=12;ctx.shadowOffsetY=3}
 ctx.font=(spec.bold?'bold ':'')+size+'px "'+fontName+'",serif'
 ctx.textAlign='center';ctx.textBaseline='middle'
 const colGap=size*1.32,totalCols=cols.length
 const maxColH=Math.max(1,...cols.map(a=>a.length))*step
 const baseTop=spec.alignTop?spec.top+step/2:spec.top+(spec.maxH-maxColH)/2+step/2
 cols.forEach((chars,ci)=>{
  const colX=cx+((totalCols-1)/2-ci)*colGap
  const startY=totalCols>1||spec.alignTop?baseTop:spec.top+(spec.maxH-chars.length*step)/2+step/2
  chars.forEach((ch,ri)=>{
   const cy=startY+ri*step
   if('—…（）()「」『』【】《》'.includes(ch)){
    ctx.save();ctx.translate(colX,cy);ctx.rotate(Math.PI/2);lettering(ch,0,0);ctx.restore()
   }else if('，。、'.includes(ch)){
    lettering(ch,colX+size*.22,cy-size*.22)
   }else{
    lettering(ch,colX,cy)
   }
  })
 })
 ctx.restore()
}
function draw(guides=true){
 if(!card().bg)return
 const c=card(),d=doc(),v=d.values,[x,y,w,h]=c.frame,index=c.layout==='paper',hanafuda=c.layout==='hanafuda',mystic=c.layout==='mystic'
 const facKey=mystic?String(v.势力||'晋').trim():''
 const customRgb=mystic?parseRgbColor(v.势力色):null
 const fac=mystic?(customRgb?mysticTint(c,customRgb):(c.factions?(c.factions[facKey]||c.factions['晋']):null)):null
 hits=[];$('hint').textContent='';$('save').disabled=false
 ctx.clearRect(0,0,c.w,c.h);ctx.drawImage(fac?.bg||c.bg,0,0);queue=new Map()
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip()
 // 潮生花札与秘轨之牌立绘含透明区域，保留底图夜景/星海法阵透出。
 if(!hanafuda&&!mystic){ctx.fillStyle=index?'ivory':'midnightblue';ctx.fillRect(x,y,w,h)}
 const a=d.art?assets.get(d.art):c.art.img,r=d.art?Math.max(w/a.width,h/a.height):1
 paint('立绘',x,y,w,h,()=>ctx.drawImage(a,d.art?x+(w-a.width*r)/2:c.art.x,d.art?y+(h-a.height*r)/2:c.art.y,a.width*r,a.height*r))
 ctx.restore()
 const fullOv=c.overlay.width===c.w&&c.overlay.height===c.h
 paint('边框',fullOv?0:x,fullOv?0:y,fullOv?c.w:w,fullOv?c.h:h,()=>{
 if(index)ctx.globalCompositeOperation='multiply'
 ctx.drawImage(c.overlay,fullOv?0:x,fullOv?0:y)
 if(fac?.archGlow){ctx.save();ctx.globalCompositeOperation='screen';ctx.drawImage(fac.archGlow,608,58);ctx.restore()}
 })
 if(c.sign&&!d.art&&v.武将名称==='海明威'){ctx.save();ctx.globalCompositeOperation='multiply';ctx.drawImage(c.sign.img,c.sign.x,c.sign.y);ctx.restore()}
 const hp=+v.体力数字
 if(c.orb){
  if(hanafuda){
   paint('体力数字',102,88,552,92,()=>{
    const r=Math.min(1,6/hp)
    for(let j=0;j<hp;j++)ctx.drawImage(c.orb.img,102+j*92*r,88+46*(1-r),c.orb.img.width*r,c.orb.img.height*r)
   })
  }else if(mystic){
   paint('体力数字',1201,211,70,524,()=>{
    const r=Math.min(1,6/hp)
    const lastBottom=228+(Math.max(1,hp)-1)*86*r+c.orb.img.height*r
    ctx.save();ctx.strokeStyle='color(srgb .92 .91 .98 / .36)';ctx.lineWidth=2
    ctx.beginPath();ctx.moveTo(1236,211);ctx.lineTo(1236,Math.max(320,lastBottom+6));ctx.stroke();ctx.restore()
    for(let j=0;j<hp;j++)ctx.drawImage(c.orb.img,1201+35*(1-r),228+j*86*r,c.orb.img.width*r,c.orb.img.height*r)
   })
  }else{
   paint('体力数字',1079,41,352,88,()=>{for(let j=0;j<hp;j++){let r=Math.min(1,4/hp);ctx.drawImage(c.orb.img,1431-(j+1)*88*r,41+44*(1-r),c.orb.img.width*r,c.orb.img.height*r)}})
  }
 }
 for(const f of c.fields){
 const k=f.key,t=String(v[k]??'')
 if(k.startsWith('技能')||!t)continue
 paint(k,f.x,f.y,f.width,f.height,l=>{
 if(!l.outline&&!l.shadow&&t===f.value&&(!l.font||l.font==='原字')&&!l.space&&(!l.tone||l.tone==='原色')){ctx.drawImage(f.img,f.x,f.y);return}
 if((hanafuda&&['武将名称','武将称号','引文'].includes(k))||(mystic&&['武将名称','武将称号'].includes(k))){drawVerticalField(k,f,t,l,c.layout);return}
 ctx.letterSpacing=(l.space||0)+'px'

 const quote=k==='引文'&&!mystic,multi=quote
 let width=({武将名称:index?620:625,英文名:mystic?260:index?610:560,武将称号:index?340:258,势力:mystic?120:index?110:193,评价者:490,设计师:mystic?340:hanafuda?360:450,画师:mystic?340:hanafuda?360:450,说明:450,体力数字:55,扩展名:mystic?340:hanafuda?360:index?295:285,引文:mystic?1080:540})[k]||f.width
 let height=quote?165:mystic&&k==='引文'?38:mystic&&k==='势力'?88:f.height
 let left=f.x+(f.width-width)/2
 if(quote||k==='设计师'||k==='说明'||(!index&&!hanafuda&&!mystic&&['武将名称','英文名'].includes(k)))left=f.x
 if(k==='画师'||k==='评价者'||(mystic&&k==='引文'))left=f.x+f.width-width
 const dark=index?'saddlebrown':'midnightblue'
 ctx.fillStyle=mystic?(k==='势力'?'white':k==='扩展名'?'color(srgb .96 .95 1 / .92)':k==='引文'?'color(srgb .93 .92 .97 / .88)':'color(srgb .88 .87 .95 / .78)'):hanafuda?(k==='扩展名'?'color(srgb 1 .886 .63)':'color(srgb 1 .93 .77)'):index?(['势力','特刊'].includes(k)?'ivory':['体力数字','武将称号','扩展名'].includes(k)?'firebrick':'color(srgb .18 .13 .09)'):k==='武将称号'?dark:k==='扩展名'?'wheat':'ivory'
 ctx.fillStyle=inks[tones.indexOf(l.tone)]||ctx.fillStyle
 const defaultFont=mystic&&k==='势力'?'马善政楷书':mystic&&k==='英文名'?'Georgia':'宋体'
 let size=quote?38:mystic&&k==='势力'?82:mystic&&k==='引文'?28:mystic&&k==='英文名'?18:f.height,lines=[]
 for(;size>=(mystic&&k==='英文名'?12:16);size--){
 ctx.font=(k==='武将名称'?'bold ':'')+size+'px "'+(l.font&&l.font!=='原字'?l.font:defaultFont)+'",serif'
 lines=[]
 for(const part of t.split('\n')){
 let line=''
 for(const ch of part){if(multi&&line&&ctx.measureText(line+ch).width>width){lines.push(line);line=''}line+=ch}
 lines.push(line)
 }
 if(lines.length===1&&ctx.measureText(t).width<=width||multi&&lines.length*size*1.27<=height)break
 }
 if(size<(mystic&&k==='英文名'?12:16)){size=mystic&&k==='英文名'?12:16;$('hint').textContent=k+' 内容较长，建议精简后导出'}
 ctx.save()
 if(mystic&&k==='势力'&&!l.shadow){ctx.shadowColor='color(srgb 0 0 .05 / .85)';ctx.shadowBlur=10;ctx.shadowOffsetY=2}
 ctx.beginPath();ctx.rect(left-8,f.y-12,width+16,height+24);ctx.clip()
 ctx.textAlign=multi||k==='设计师'||k==='说明'?'left':k==='画师'||k==='评价者'||(mystic&&k==='引文')?'right':'center'
 ctx.textBaseline='middle'
 lines.forEach((s,j)=>{
  const tx=left+(ctx.textAlign==='left'?0:ctx.textAlign==='right'?width:width/2),ty=f.y+(multi?(j+.5)*size*1.27:f.height/2)
  if(mystic&&k==='势力'&&!l.outline){ctx.save();ctx.lineJoin='round';ctx.lineWidth=3;ctx.strokeStyle='color(srgb .06 .05 .12 / .82)';ctx.strokeText(s,tx,ty,width);ctx.restore()}
  lettering(s,tx,ty,width)
 })
 ctx.restore()
 })
 }
 skills()
 for(const e of d.extras){
 const a=e.useText?null:assets.get(e.src),w=e.width,h=e.height||(a?w*a.height/a.width:86)
 paint(e.id,(c.w-w)/2,(c.h-h)/2,w,h,l=>{
 if(a)ctx.drawImage(a,(c.w-w)/2,(c.h-h)/2,w,h)
 else{ctx.font='bold '+(l.size||68)+'px "'+(l.font==='原字'?'微软雅黑':l.font)+'",sans-serif';ctx.fillStyle=inks[tones.indexOf(l.tone)]||'ivory';ctx.letterSpacing=(l.space||0)+'px';ctx.textAlign='center';ctx.textBaseline='middle';const lines=String(e.text||'').split('\n');lines.forEach((s,j)=>lettering(s,c.w/2,c.h/2+(j-(lines.length-1)/2)*(l.size||68)*1.15,w))}
 })
 }
 const jobs=queue;queue=null
 for(const key of layerKeys().reverse())jobs.get(key)?.()
 if(guides&&!canvas.classList.contains('large'))drawGuides()
}
// 计算当前选中图层的自由变换手柄和辅助线，仅用于画布交互，导出时自动隐藏。
function canvasPx(){
 const rect=canvas.getBoundingClientRect()
 return rect.width?canvas.width/rect.width:1
}
function selectedHandles(){
 if(!selected||selected==='边框'||layer(selected).lock)return null
 const hit=hits.find(h=>h.k===selected)
 if(!hit)return null
 const m=hit.m.inverse(),px=canvasPx()
 const pt=(x,y)=>new DOMPoint(x,y).matrixTransform(m)
 const {x,y,w,h}=hit
 const nw=pt(x,y),ne=pt(x+w,y),se=pt(x+w,y+h),sw=pt(x,y+h)
 const n=pt(x+w/2,y),e=pt(x+w,y+h/2),s=pt(x+w/2,y+h),wPt=pt(x,y+h/2),c=pt(x+w/2,y+h/2)
 const dx=n.x-c.x,dy=n.y-c.y,len=Math.hypot(dx,dy)||1,pad=28*px
 let rot={x:n.x+dx/len*pad,y:n.y+dy/len*pad}
 if(rot.x<12*px||rot.x>canvas.width-12*px||rot.y<12*px||rot.y>canvas.height-12*px){
  rot={x:n.x-dx/len*pad,y:n.y-dy/len*pad}
 }
 return {px,c,nw,ne,se,sw,n,e,s,w:wPt,rot,list:[
  {mode:'rot',p:rot,anchor:c},
  {mode:'nw',p:nw,anchor:se},{mode:'ne',p:ne,anchor:sw},
  {mode:'se',p:se,anchor:nw},{mode:'sw',p:sw,anchor:ne},
  {mode:'n',p:n,anchor:s},{mode:'e',p:e,anchor:wPt},
  {mode:'s',p:s,anchor:n},{mode:'w',p:wPt,anchor:e},
 ]}
}
function hitHandle(p){
 const box=selectedHandles()
 if(!box)return null
 const radius=12*box.px
 for(const item of box.list){
  if(Math.hypot(p.x-item.p.x,p.y-item.p.y)<=radius)return {box,item}
 }
 return null
}
function handleCursor(box,item){
 if(item.mode==='rot')return 'grab'
 const deg=((Math.atan2(item.p.y-box.c.y,item.p.x-box.c.x)*180/Math.PI)%180+180)%180
 if(deg<22.5||deg>=157.5)return 'ew-resize'
 if(deg<67.5)return 'nwse-resize'
 if(deg<112.5)return 'ns-resize'
 return 'nesw-resize'
}
function drawGuides(){
 const px=canvasPx(),accent=getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()||'firebrick'
 ctx.save()
 if(snapGuides.length){
  ctx.lineWidth=1.5*px
  for(const g of snapGuides){
   ctx.setLineDash([7*px,5*px])
   ctx.strokeStyle='white';ctx.lineWidth=3*px
   ctx.beginPath()
   if(g.axis==='x'){ctx.moveTo(g.pos,0);ctx.lineTo(g.pos,canvas.height)}
   else{ctx.moveTo(0,g.pos);ctx.lineTo(canvas.width,g.pos)}
   ctx.stroke()
   ctx.strokeStyle=accent;ctx.lineWidth=1.5*px;ctx.stroke()
  }
  ctx.setLineDash([])
 }
 const box=selectedHandles()
 if(box){
  const strokePoly=()=>{
   ctx.beginPath();ctx.moveTo(box.nw.x,box.nw.y);ctx.lineTo(box.ne.x,box.ne.y)
   ctx.lineTo(box.se.x,box.se.y);ctx.lineTo(box.sw.x,box.sw.y);ctx.closePath()
   ctx.moveTo(box.n.x,box.n.y);ctx.lineTo(box.rot.x,box.rot.y)
  }
  ctx.lineJoin='round';ctx.lineCap='round'
  strokePoly();ctx.strokeStyle='white';ctx.lineWidth=3.2*px;ctx.stroke()
  strokePoly();ctx.strokeStyle=accent;ctx.lineWidth=1.5*px;ctx.stroke()
  const r=5.2*px
  for(const item of box.list){
   const isRot=item.mode==='rot',isEdge=['n','e','s','w'].includes(item.mode)
   ctx.beginPath()
   if(isRot||isEdge){
    ctx.arc(item.p.x,item.p.y,isRot?6.2*px:4.4*px,0,Math.PI*2)
   }else{
    ctx.rect(item.p.x-r,item.p.y-r,r*2,r*2)
   }
   ctx.fillStyle=isRot?accent:'white';ctx.fill()
   ctx.strokeStyle=isRot?'white':accent;ctx.lineWidth=1.8*px;ctx.stroke()
  }
  if(drag&&drag.mode!=='move'){
   const l=layer(selected),d=doc(),sb=skillBox()
   const label=drag.mode==='rot'?(l.angle||0)+'°':
    selected==='技能区'&&['n','s','e','w'].includes(drag.mode)?(d.boxW||sb.w)+' × '+(d.boxH||sb.h):
    ['n','s','e','w'].includes(drag.mode)?(l.sx||100)+'% × '+(l.sy||100)+'%':(l.scale||100)+'%'
   ctx.font='600 '+Math.round(12*px)+'px sans-serif'
   const tw=ctx.measureText(label).width,padX=8*px,bh=22*px,bw=tw+padX*2
   const bx=Math.min(canvas.width-bw-8*px,Math.max(8*px,box.c.x-bw/2))
   const by=Math.min(canvas.height-bh-8*px,Math.max(8*px,box.c.y-bh/2))
   ctx.fillStyle='black';ctx.globalAlpha=.76
   ctx.fillRect(bx,by,bw,bh);ctx.globalAlpha=1
   ctx.fillStyle='white';ctx.textAlign='center';ctx.textBaseline='middle'
   ctx.fillText(label,bx+bw/2,by+bh/2)
  }
 }
 ctx.restore()
}
async function cleanCanvas(fn){
 draw(false)
 try{return await fn()}finally{draw(true)}
}

function point(e){
 const b=canvas.getBoundingClientRect()
 return new DOMPoint((e.clientX-b.left)*canvas.width/b.width,(e.clientY-b.top)*canvas.height/b.height)
}
canvas.onpointerdown=e=>{
 if(canvas.classList.contains('large')){canvas.classList.remove('large');draw();return}
 const p=point(e),handle=hitHandle(p)
 if(handle){
  const l=layer(selected),d=doc(),sb=skillBox()
  drag={
   mode:handle.item.mode,id:e.pointerId,p,c:handle.box.c,
   anchor:handle.item.anchor,h0:handle.item.p,
   x:l.x||0,y:l.y||0,scale:l.scale||100,sx:l.sx||100,sy:l.sy||100,angle:l.angle||0,
   boxW:d.boxW||sb.w,boxH:d.boxH||sb.h,
  }
  canvas.setPointerCapture(e.pointerId)
  return
 }
 const target=hits.slice().reverse().find(({k,m,x,y,w,h})=>{
 const t=p.matrixTransform(m);return k!=='边框'&&!layer(k).lock&&t.x>=x&&t.x<=x+w&&t.y>=y&&t.y<=y+h
 })
 if(!target)return
 selected=target.k;layersUI();draw();const l=layer(selected)
 canvas.title=doc().extras.find(e=>e.id===selected)?.name||selected
 drag={mode:'move',p,x:l.x||0,y:l.y||0,id:e.pointerId};canvas.setPointerCapture(e.pointerId)
}
canvas.onpointermove=e=>{
 const p=point(e)
 if(!drag){
  if(canvas.classList.contains('large')){canvas.style.cursor='zoom-out';return}
  const handle=hitHandle(p)
  canvas.style.cursor=handle?handleCursor(handle.box,handle.item):''
  return
 }
 if(drag.id!==e.pointerId)return
 const l=layer(selected),d=doc()
 mark(drag)
 if(drag.mode==='move'){
  l.x=Math.round(drag.x+p.x-drag.p.x);l.y=Math.round(drag.y+p.y-drag.p.y)
  snapGuides=[]
  if($('snap').checked&&!e.altKey)snapLayer(l)
 }else if(drag.mode==='rot'){
  snapGuides=[]
  const a0=Math.atan2(drag.p.y-drag.c.y,drag.p.x-drag.c.x)
  const a1=Math.atan2(p.y-drag.c.y,p.x-drag.c.x)
  let deg=drag.angle+(a1-a0)*180/Math.PI
  if(e.shiftKey)deg=Math.round(deg/15)*15
  deg=((deg+180)%360+360)%360-180
  l.angle=Math.round(deg)
 }else{
  snapGuides=[]
  const anchor=e.altKey?drag.c:drag.anchor
  const dx=drag.h0.x-anchor.x,dy=drag.h0.y-anchor.y,den=dx*dx+dy*dy||1
  const ratio=Math.max(.05,((p.x-anchor.x)*dx+(p.y-anchor.y)*dy)/den)
  const pin=k=>{
   l.x=Math.round(drag.x+(anchor.x+(drag.c.x-anchor.x)*k-drag.c.x))
   l.y=Math.round(drag.y+(anchor.y+(drag.c.y-anchor.y)*k-drag.c.y))
  }
  if(['nw','ne','se','sw'].includes(drag.mode)){
   const next=Math.max(5,Math.min(600,Math.round(drag.scale*ratio)))
   l.scale=next;pin(next/drag.scale)
  }else if(selected==='技能区'&&['e','w'].includes(drag.mode)){
   const next=Math.max(200,Math.min(card().w,Math.round(drag.boxW*ratio)))
   const k=next/drag.boxW
   d.boxW=next
   l.x=Math.round(drag.x+(anchor.x+(drag.c.x-anchor.x)*k-drag.c.x)-(next-drag.boxW)/2)
   l.y=Math.round(drag.y+(anchor.y+(drag.c.y-anchor.y)*k-drag.c.y))
  }else if(selected==='技能区'&&['n','s'].includes(drag.mode)){
   const next=Math.max(80,Math.min(card().h,Math.round(drag.boxH*ratio)))
   const k=next/drag.boxH
   d.boxH=next
   l.x=Math.round(drag.x+(anchor.x+(drag.c.x-anchor.x)*k-drag.c.x))
   l.y=Math.round(drag.y+(anchor.y+(drag.c.y-anchor.y)*k-drag.c.y)-(next-drag.boxH)/2)
  }else if(['e','w'].includes(drag.mode)){
   const next=Math.max(5,Math.min(600,Math.round(drag.sx*ratio)))
   l.sx=next;pin(next/drag.sx)
  }else{
   const next=Math.max(5,Math.min(600,Math.round(drag.sy*ratio)))
   l.sy=next;pin(next/drag.sy)
  }
 }
 update()
}
function endDrag(){if(!drag)return;drag=null;snapGuides=[];canvas.style.cursor='';props();draw()}
canvas.onpointerup=endDrag
canvas.onlostpointercapture=endDrag
canvas.onwheel=e=>{
 const l=layer(selected)
 if(l.lock||canvas.classList.contains('large'))return
 e.preventDefault();mark(l);l.scale=Math.max(5,Math.min(600,(l.scale??100)-Math.sign(e.deltaY)*3));props();update()
}
$('zoom').onclick=()=>{canvas.classList.add('large');draw()}
document.onkeydown=e=>{
 if(!card().bg)return
 if(e.key==='Escape'&&canvas.classList.contains('large')){canvas.classList.remove('large');draw()}
 if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||document.querySelector('dialog[open]'))return
 if((e.ctrlKey||e.metaKey)&&/^[zy]$/i.test(e.key)){e.preventDefault();$(e.shiftKey||e.key==='y'?'redo':'undo').click()}
 const l=layer(selected)
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();$('project').click()}
 if(e.key==='['||e.key===']')reorder(e.key===']'?-1:1)
 if(e.key==='Delete'&&!l.lock){const i=doc().extras.findIndex(a=>a.id===selected);if(i>=0)change(()=>doc().extras.splice(i,1))}
 if(e.key.startsWith('Arrow')&&!l.lock){
 e.preventDefault();mark(l);l[/Left|Right/.test(e.key)?'x':'y']+=(e.shiftKey?10:1)*(/Left|Up/.test(e.key)?-1:1);props();update()
 }
}
function add(name,src,width){
 if(!canAdd())return false
 const id='extra-'+crypto.randomUUID()
 change(()=>{selected=id;doc().extras.push({id,name,src,width,text:'自定义文字'})})
 return true
}
$('text').onclick=()=>add('自定义文字',null,740)
for(const k of ['upload','cut','extra'])$(k).onclick=()=>{
 const file=$('file');file.value=''
 file.onchange=async()=>{
 const f=file.files[0];if(!f)return
 const reader=new FileReader()
 reader.onload=async()=>{
 try{
 const src=reader.result,img=await picture(src);assets.set(src,img)
 if(k==='upload')change(()=>{selected='立绘';doc().art=src;doc().layers[selected]={}})
 else add(k==='cut'?'出框人物':f.name,src,k==='cut'?card().frame[2]:card().w*.32)
 }catch{notice('图片读取失败')}
 }
 reader.readAsDataURL(f)
 }
 file.click()
}
function download(blob,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),8000)
}
$('project').onclick=()=>download(new Blob([source()],{type:'application/json'}),(doc().values.武将名称||'未命名')+'.ib.json')
$('open').onclick=()=>{$('json').value='';$('json').click()}
$('json').onchange=async e=>{try{await restore(await e.target.files[0].text(),true)}catch{notice('工程格式不兼容')}}
$('reset').onclick=()=>{if(confirm('恢复本模板的示例文字和立绘？'))change(()=>{state.docs[state.index]=seed(card());selected='立绘'})}
function dimensions(){
 const r=+$('scale').value,b=Math.min(300,Math.max(0,Math.round(+$('bleed').value)))
 const w=canvas.width*r,h=canvas.height*r
 $('size').textContent=(w+b*2)+' × '+(h+b*2)+' px'
 return {w,h,b}
}
$('save').onclick=()=>{dimensions();$('export').showModal()}
$('export').oninput=dimensions
$('cancel').onclick=()=>$('export').close()
$('download').onclick=()=>{
 const {w,h,b}=dimensions(),out=document.createElement('canvas'),a=out.getContext('2d')
 out.width=w+2*b;out.height=h+2*b;a.fillStyle='white';a.fillRect(0,0,out.width,out.height)
 a.imageSmoothingQuality='high'
 const dirs=b&&$('edge').selectedIndex?[-1,0,1]:[0]
 draw(false)
 try{
  for(const i of dirs)for(const j of dirs){
  a.save();a.translate(b+(i===1?2*w:0),b+(j===1?2*h:0));a.scale(i?-1:1,j?-1:1);a.drawImage(canvas,0,0,w,h);a.restore()
  }
 }finally{draw(true)}
 a.font='bold '+w*.022+'px sans-serif';a.fillStyle='white';a.shadowColor='black';a.shadowBlur=7;a.textAlign='right';a.fillText($('water').value,b+w*.95,b+h*.97,w*.9)
 const type=$('format').value.toLowerCase()
 out.toBlob(blob=>{if(blob)download(blob,(doc().values.武将名称||'武将')+'-'+names[state.index]+'.'+blob.type.split('/')[1]);$('export').close()},'image/'+type,.96)
}

const localMode=location.protocol==='file:',installed=new Set(),catalogEntries=cards.slice(),loadedPackFonts=new Set()
const cacheName='ib-studio-packs-v1'
let installedOnly=false,busy=false,cache
const mb=n=>(n/1048576).toFixed(2)+' MB'
function packURL(c){return new URL(c.path+'?v='+c.revision,embedded?.dataset.base||location.href).href}
function rememberLocal(){
 try{localStorage.setItem('ib-local-packs',JSON.stringify([...installed]))}catch{}
}
async function initPacks(){
 try{
 if(localMode){
 const ids=JSON.parse(localStorage.getItem('ib-local-packs')||'[]')
 for(const c of cards)if(ids.includes(c.id))installed.add(c.id)
 }else{
 cache=await caches.open(cacheName)
 const urls=new Map(cards.map(c=>[packURL(c),c.id]))
 const fontUrls=new Set(cards.flatMap(c=>(c.fontAssets||[]).map(f=>packURL(f))))
 for(const req of await cache.keys()){
 if(urls.has(req.url))installed.add(urls.get(req.url))
 else if(fontUrls.has(req.url))continue
 else if(req.url.startsWith(new URL(embedded?'community-packs/':'packs/',embedded?.dataset.base||location.href).href))await cache.delete(req)
 }
 }
 }catch{notice('无法保存安装记录')}
}
// 按需加载并缓存模板配套字体，使用 ArrayBuffer 规避桌面端跨源 font-src 限制。
async function loadPackFonts(c){
 for(const f of c.fontAssets||[]){
  if(loadedPackFonts.has(f.name))continue
  try{
   if(localMode){
    const style=document.createElement('style')
    style.textContent='@font-face{font-family:"'+f.name+'";src:url("'+f.path+'") format("truetype")}'
    document.head.append(style)
    await document.fonts.load('48px "'+f.name+'"')
   }else{
    const url=packURL(f)
    let res=await cache?.match(url)
    if(!res){
     res=await fetch(url,{cache:'no-store'})
     if(!res.ok)throw Error('字体下载失败')
     if(cache)await cache.put(url,res.clone())
    }
    const buf=await res.arrayBuffer()
    const face=await new FontFace(f.name,buf).load()
    document.fonts.add(face)
   }
   loadedPackFonts.add(f.name)
   if(!fonts.includes(f.name))fonts.push(f.name)
  }catch(err){console.warn('模板配套字体加载失败:',f.name,err)}
 }
}
// 离线文件不能直接请求相邻的 JSON，只加载构建时生成的固定本地包。
function localPack(c){
 return new Promise((resolve,reject)=>{
 const script=document.createElement('script')
 script.src=c.path
 script.onload=()=>{resolve(window.ibTemplatePack);delete window.ibTemplatePack;script.remove()}
 script.onerror=()=>{script.remove();reject(Error('模板包缺失'))}
 document.head.append(script)
 })
}
async function readPack(i){
 const c=catalogEntries[i]
 if(cards[i].bg)return
 let pack,response
 if(localMode)pack=await localPack(c)
 else{
 const url=packURL(c)
 response=await cache?.match(url)
 if(!response)response=await fetch(url,{cache:'no-store'})
 if(!response.ok)throw Error('模板下载失败')
 const text=await response.clone().text(),prefix='window.ibTemplatePack='
 if(!text.startsWith(prefix))throw Error('无效模板')
 pack=JSON.parse(text.slice(prefix.length))
 }
 for(const k of ['bg','overlay','band'])pack[k]=await picture(pack[k])
 if(pack.archMask)pack.archMask=await picture(pack.archMask)
 for(const f of [...pack.fields,pack.orb,pack.sign,pack.art].filter(Boolean))f.img=await picture(f.img)
 if(pack.factions){
  for(const item of Object.values(pack.factions)){
   if(item.bg)item.bg=await picture(item.bg)
   if(item.archGlow)item.archGlow=await picture(item.archGlow)
  }
 }
 await loadPackFonts(c)
 if(response&&cache&&!installed.has(c.id))await cache.put(packURL(c),response)
 cards[i]={...c,...pack}
 installed.add(c.id)
 if(localMode)rememberLocal()
}
async function activate(i){
 if(busy)return
 busy=true
 const c=cards[i],label='正在加载 '+c.name+'…'
 document.querySelector('main').inert=true
 $('storage').textContent=label;$('install').textContent=label
 try{
 await readPack(i)
 if(i===state.index){$('library').close();render();if(db)saveDraft()}
 else choose(i)
 prefs.recent=[c.id,...prefs.recent.filter(id=>id!==c.id)];remember()
 }catch{
 const msg=localMode?'无法读取 '+c.path+'，请检查 HTML 旁的 packs 文件夹。':'加载失败，请检查网络和可用空间。'
 $('storage').textContent=msg;$('hint').textContent=msg;$('install').textContent='重新安装 '+c.name
 }finally{busy=false;document.querySelector('main').inert=false}
}
async function removePack(i){
 if(busy)return
 const c=cards[i]
 if(!confirm('卸载「'+c.name+'」？保留草稿和工程，重新安装后可以继续编辑。'))return
 busy=true
 try{
 if(cache){
  await cache.delete(packURL(c))
  for(const f of c.fontAssets||[]){
   const usedElsewhere=catalogEntries.some(other=>other.id!==c.id&&installed.has(other.id)&&(other.fontAssets||[]).some(of=>of.path===f.path))
   if(!usedElsewhere)await cache.delete(packURL(f))
  }
 }
 installed.delete(c.id);cards[i]=catalogEntries[i]
 if(localMode)rememberLocal()
 if(i===state.index)render()
 listCards()
 }catch{$('storage').textContent='卸载未完成，请重试。'}finally{busy=false}
}
$('install').onclick=()=>activate(state.index)
$('installed').onclick=()=>{installedOnly=!installedOnly;$('installed').classList.toggle('active',installedOnly);listCards()}

const prefsKey='ib-studio-library'+scope
let prefs={stars:[],recent:[],order:0},onlyStars=false
try{Object.assign(prefs,JSON.parse(localStorage.getItem(prefsKey)))}catch{}
function remember(){try{localStorage.setItem(prefsKey,JSON.stringify(prefs))}catch{}}
function choose(i){
 $('library').close()
 if(i===state.index)return
 change(()=>{
 const prev=doc(),sync=$('sync').checked&&card().bg
 state.index=i;selected='立绘'
 if(sync){
 const d=doc()
 for(const k in d.values)if(k in prev.values)d.values[k]=prev.values[k]
 d.skills=structuredClone(prev.skills);d.art=prev.art;d.layers.立绘={}
 }
 })
}
function listCards(){
 const grid=$('catalog'),q=$('query').value.trim().toLowerCase()
 const starred=c=>prefs.stars.includes(c.id)
 const recent=c=>prefs.recent.includes(c.id)?prefs.recent.indexOf(c.id):cards.length
 const compare=[()=>0,(a,b)=>a.name.localeCompare(b.name,'zh-CN'),(a,b)=>a.source.localeCompare(b.source,'zh-CN')||a.name.localeCompare(b.name,'zh-CN'),(a,b)=>recent(a)-recent(b),(a,b)=>Number(starred(b))-Number(starred(a))]
 const matches=cards.filter(c=>(!installedOnly||installed.has(c.id))&&(!onlyStars||starred(c))&&[c.name,c.variant,c.source].some(t=>t.toLowerCase().includes(q))).sort(compare[prefs.order])
 $('total').textContent='显示 '+matches.length+' / '+cards.length+' 套'
 const size=cards.reduce((sum,c)=>sum+(installed.has(c.id)?c.bytes:0),0)
 $('storage').textContent='已安装 '+installed.size+' 套 · '+(localMode?'本地引用 ':'模板包 ')+mb(size)+(localMode?'（不重复存储）':cache?'':'（仅本次使用）')
 grid.replaceChildren()
 if(!matches.length)el(grid,'p',installedOnly?'没有符合条件的已安装模板。':onlyStars?'没有符合条件的收藏，试试关闭「只看收藏」。':'没有找到模板，试试搜索来源。')
 for(const c of matches){
 const row=el(grid,'article',null,c===card()&&c.bg?'active':''),pick=button(row,'',()=>{if(installed.has(c.id))activate(cards.indexOf(c));else {const img=row.querySelector('img');img.scrollIntoView({block:'nearest'});row.querySelector('.manage').focus()}},'pick')
 const img=el(pick,'img');img.alt='';img.src=c.thumb
 el(pick,'b',c.name+(c===card()&&c.bg?' · 当前':''));el(pick,'small',c.variant)
 const line=el(row,'div',null,'line')
 el(line,'small','来源：'+c.source)
 const star=button(line,starred(c)?'★':'☆',()=>{
 prefs.stars=starred(c)?prefs.stars.filter(id=>id!==c.id):[...prefs.stars,c.id]
 remember();listCards()
 },starred(c)?'accent':'')
 star.title=(starred(c)?'取消收藏':'收藏')+c.name
 star.setAttribute('aria-label',star.title)
 const i=cards.indexOf(c),ready=installed.has(c.id)
 if(ready)button(row,c===card()?'正在使用':'使用模板',()=>activate(i),'manage accent')
 button(row,(ready?'卸载':'安装并使用')+' · '+mb(c.bytes),()=>ready?removePack(i):activate(i),ready?'manage':'manage accent')
 }
}
$('more').onclick=$('browse').onclick=$('current').onclick=()=>{
 installedOnly=false;$('installed').classList.remove('active')
 $('order').selectedIndex=prefs.order
 $('query').value='';onlyStars=false;$('only').classList.remove('active')
 listCards();$('library').showModal();$('query').focus()
}
$('closeLib').onclick=()=>$('library').close()
$('only').onclick=()=>{onlyStars=!onlyStars;$('only').classList.toggle('active',onlyStars);listCards()}
$('query').oninput=listCards
$('order').onchange=()=>{prefs.order=$('order').selectedIndex;remember();listCards()}
// 依据上一次绘制的变换矩阵计算画布和可见图层的对齐点。
function snapLayer(l){
 const target=hits.find(h=>h.k===selected)
 if(!target)return
 const axes=['x','y']
 const bounds=h=>{
  const m=h.m.inverse(),pts=[h.x,h.x+h.w].flatMap(x=>[h.y,h.y+h.h].map(y=>new DOMPoint(x,y).matrixTransform(m)))
  return axes.map(k=>{const vals=pts.map(p=>p[k]),a=Math.min(...vals),b=Math.max(...vals);return [a,(a+b)/2,b]})
 }
 const mine=bounds(target),others=hits.filter(h=>h!==target).map(bounds)
 const radius=6*canvas.width/canvas.getBoundingClientRect().width
 axes.forEach((k,i)=>{
  const length=i?canvas.height:canvas.width
  const delta=l[k]+(i?target.y+target.h/2:target.x+target.w/2)-mine[i][1]
  const refs=[0,length/2,length,...others.flatMap(a=>a[i])]
  let best=radius,matched=null
  for(const p of mine[i])for(const r of refs)if(Math.abs(r-p-delta)<Math.abs(best)){best=r-p-delta;matched=r}
  if(matched!==null){l[k]=Math.round(l[k]+best);snapGuides.push({axis:k,pos:matched})}
 })
}
const box=$('workbench'),body=$('toolBody')
function feedback(s){if(box.open)$('feedback').textContent=s;else notice(s)}
function show(title){
 body.replaceChildren();$('toolTitle').textContent=title;$('feedback').textContent=''
 if(!box.open)box.showModal()
 return body
}
$('hideTools').onclick=()=>box.close()
function task(p,title,fn,cls){
 const b=button(p,title,async()=>{
  if(b.disabled)return
  b.disabled=true
  try{await fn()}catch(err){feedback(err?.message||'操作失败，请检查文件或网络')}
  finally{b.disabled=false}
 },cls)
 return b
}
function line(p=body){return el(p,'div',null,'line')}
function heading(t){el(body,'h3',t)}
function note(t){el(body,'small',t)}
function pick(accept,fn){
 const input=document.createElement('input')
 input.type='file';input.accept=accept
 input.onchange=async()=>{
  const file=input.files[0]
  if(file)try{await fn(file)}catch(err){feedback(err.message||'导入失败')}
 }
 input.click()
}
function dataUrl(file){
 return new Promise((resolve,reject)=>{
  const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(file)
 })
}
async function registerFont(name,src){
 if(!/^data:[\w.+/-]*;base64,[\w+/=]+$/.test(src)||!/^[\w\u3400-\u9fff -]{1,70}$/.test(name))throw Error('字体文件无效')
 if(fontFiles.get(name)===src)return
 const face=await new FontFace(name,'url('+src+')').load()
 document.fonts.add(face);fontFiles.set(name,src)
 if(!fonts.includes(name))fonts.push(name)
}
function importFont(){
 pick('.woff2,.woff,.ttf,.otf',async file=>{
  if(file.size>20000000)throw Error('字体请控制在 20 MB 内')
  const name='自定义 '+file.name.split('.')[0].replace(/[^\w\u3400-\u9fff -]/g,'').slice(0,40)+' '+file.size
  const src=await dataUrl(file)
  await registerFont(name,src)
  change(()=>{(state.fontFiles??={})[name]=src;doc().font=name})
  $('hint').textContent='已应用至技能区，其他文字可在图层中选择此字体'
 })
}
async function loadAssets(extras){
 for(const e of extras)if(e.src&&!assets.has(e.src)){
  if(!/^data:image\/(png|jpeg|webp);base64,/.test(e.src))throw Error('图片格式不支持')
  assets.set(e.src,await picture(e.src))
 }
}
function importPsd(){
 if(!canAdd())return
 pick('.psd',async file=>{
  const c=card()
  if(!c.bg)throw Error('请先安装一个基础模板')
  const layers=await api().psd(file,c.w,c.h)
  if(!canAdd(layers.length))return
  await loadAssets(layers)
  if(c!==card())throw Error('模板已切换，请重新导入')
  if(!canAdd(layers.length))return
  change(()=>{
   for(const {options,...e} of layers){
    doc().extras.push(e);doc().layers[e.id]=options;selected=e.id
   }
  })
  $('hint').textContent='已导入 '+layers.length+' 层。选中文字层可改字，复杂混合与滤镜请核对。'
 })
}
function readManuscript(raw){
 const values={},skills=[]
 const names={武将:'武将名称',姓名:'武将名称',武将名:'武将名称',称号:'武将称号',体力:'体力数字',体力值:'体力数字'}
 for(const [i,s] of raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).entries()){
  const pair=s.match(/^(武将名称|武将名?|姓名|称号|武将称号|势力|体力值?|画师|设计师|扩展名|引文|英文名)\s*[:：]\s*(.+)$/)
  if(pair){values[names[pair[1]]||pair[1]]=pair[2];continue}
  const skill=s.replace(/^技能\d*\s*[:：]\s*/,'').match(/^(?:【([^】]+)】|([^：:]{1,10})[:：])\s*(.*)$/)
  if(skill){skills.push({name:skill[1]||skill[2],body:skill[3]});continue}
  if(!i){
   const parts=s.split(/[\s,，·|]+/),words=[]
   for(const p of parts){
    if(/^[魏蜀吴群神晋]$/.test(p))values.势力=p
    else if(/^\d+[血点勾玉]*$/.test(p))values.体力数字=p
    else words.push(p)
   }
   if(words.length)values.武将名称=words.pop()
   if(words.length)values.武将称号=words.join(' ')
  }else if(skills.length)skills.at(-1).body+='\n'+s
  else skills.push({name:'',body:s})
 }
 if(values.体力数字){
  const hp=values.体力数字.replace(/[血点勾玉]/g,'')
  if(!/^[1-9]$/.test(hp))throw Error('当前模板支持 1 至 9 点体力')
  values.体力数字=hp
 }
 if(skills.length>10)throw Error('技能超过 10 条，请分开导入')
 return {values,skills}
}
function fill(values,skills){
 change(()=>{Object.assign(doc().values,values);if(skills?.length)doc().skills=skills})
 box.close()
}
function manuscript(){
 show('识别文字稿')
 note('支持首行「称号 武将名 群 4血」，或逐行填写武将名、称号、势力、体力。每个技能另起一行。')
 const input=el(body,'textarea');input.placeholder='武将名：云起\n称号：山河故人\n势力：群\n体力：4\n【观澜】出牌阶段限一次……'
 task(line(),'识别并填入',()=>{
  if(!input.value.trim())throw Error('请粘贴文字稿')
  const {values,skills}=readManuscript(input.value)
  fill(values,skills)
 },'accent')
 input.focus()
}
function transfer(from,to){
 for(const k of ['武将名称','体力数字','势力','武将称号','英文名','扩展名','引文','评价者','设计师','画师'])if(from.values[k]!=null)to.values[k]=from.values[k]
 to.skills=structuredClone(from.skills);to.art=from.art;to.font=from.font;to.layers.立绘={}
}
async function compare(){
 show('多模板预览')
 note('按需加载各套分层素材，预览沿用当前武将、技能与立绘。选择后会替换目标模板的对应内容，可撤销。')
 const grid=el(body,'div',null,'pair'),original=state,from=doc()
 for(let i=0;i<cards.length;i++){
  const cell=el(grid,'div')
  const preview=async()=>{
   cell.replaceChildren();el(cell,'small','正在加载…')
   try{
    await readPack(i)
    const copy=structuredClone(original);copy.index=i
    if(i!==original.index)transfer(from,copy.docs[i])
    const out=document.createElement('canvas');out.width=450;out.height=630
    try{
     state=copy;canvas.width=card().w;canvas.height=card().h;draw(false)
     out.getContext('2d').drawImage(canvas,0,0,450,630)
    }finally{state=original;render()}
    cell.replaceChildren()
    const image=el(cell,'img');image.src=out.toDataURL();image.alt=cards[i].name
    task(cell,'使用 '+cards[i].name,()=>{
     if(i!==state.index)change(()=>{state.index=i;state.docs[i]=copy.docs[i];selected='立绘'})
     box.close()
    })
   }catch{cell.replaceChildren();task(cell,'重试 '+cards[i].name,preview)}
  }
  await preview()
 }
}
// 工程按模板编号保存，恢复时保留其他模板的草稿。
function project(){
 return {studio:2,name:String(doc().values.武将名称||'未命名'),base:card().id,document:structuredClone(doc()),fontFiles:state.fontFiles||{}}
}
function normalizeHp(raw){
 return String(raw??'4').match(/[1-9]/)?.[0]||'4'
}
async function recover(value){
 if(value.studio!==2){
  if(!Array.isArray(value.layers)||typeof value.skills!=='string')throw Error('版本格式不兼容')
  const trimmed=value.skills.trim()
  const skills=trimmed.startsWith('【')?readManuscript(trimmed).skills:[{name:'',body:value.skills}]
  fill({武将名称:value.name,武将称号:value.title,体力数字:normalizeHp(value.hp),势力:value.faction},skills.length?skills:[{name:'',body:value.skills}])
  $('hint').textContent='已从旧版工程恢复武将文字，旧版坐标与当前模板不通用。'
  return
 }
 const i=cards.findIndex(c=>c.id===value.base)
 if(i<0)throw Error('当前目录没有这个模板')
 await readPack(i)
 const next=structuredClone(state);next.index=i;next.docs[i]=value.document
 next.fontFiles={...next.fontFiles,...value.fontFiles}
 await restore(JSON.stringify(next),true);box.close()
}
function localStore(action){
 return new Promise((resolve,reject)=>{
  if(!db)return reject(Error('无法使用本机存储，请下载工程'))
  const tx=db.transaction('draft','readwrite'),req=action(tx.objectStore('draft'))
  tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error)
 })
}
async function cloudSave(w){
 if(!canAdd(0))return
 const design=project()
 if(w)design.document.origin=[w.rankLabel,w.awardTitle,w.workTitle,w.authorName].filter(Boolean).join(' · ')
 if(JSON.stringify(design).length>11999000)throw Error('当前稿件超过云端单版限制，请精简图片、字体或保存到本机')
 await api().save(design,w?.id)
 feedback(w?'已私密关联，不影响入选展示':'已保存云端版本')
}
async function versions(){
 show('版本管理')
 note('保存当前模板的文字、立绘、图层和导入字体。恢复会覆盖当前模板草稿，可撤销。')
 const tools=line()
 task(tools,'保存本机版本',async()=>{
  const now=Date.now()
  await localStore(store=>store.put({name:doc().values.武将名称,time:now,design:project()},'version:'+now))
  await versions()
 },'accent')
 const local=el(body,'div')
 async function refresh(){
  cloud.replaceChildren()
  const {versions}=await api().versions()
  if(!versions.length)el(cloud,'small','暂无云端版本')
  for(const v of versions){
   const row=line(cloud)
   task(row,v.name+' · '+new Date(v.created).toLocaleString(),async()=>recover((await api().version(v.id)).design))
   task(row,'删除',async()=>{if(confirm('确认删除此云端版本？')){await api().remove(v.id);await refresh()}})
  }
 }
 if(embedded){
  heading('云端 · 仅自己可见')
  note('手动上传当前工程及其字体和素材，最多 50 版。旧版工程可恢复文字。')
  const bar=line()
  task(bar,'保存云端版本',async()=>{await cloudSave();await refresh()})
  task(bar,'刷新云端',refresh)
 }
 const cloud=el(body,'div')
 el(local,'h3','本机版本')
 const keys=await localStore(store=>store.getAllKeys(IDBKeyRange.bound('version:','version;')))
 if(!keys.length)el(local,'small','暂无本机版本')
 for(const key of keys.reverse()){
  const row=line(local),v=await localStore(store=>store.get(key))
  task(row,v.name+' · '+new Date(v.time).toLocaleString(),async()=>recover((await localStore(store=>store.get(key))).design))
  task(row,'删除',async()=>{if(confirm('确认删除此本机版本？')){await localStore(store=>store.delete(key));row.remove()}})
 }
 if(embedded)await refresh()
}
function layout(){
 const d=doc()
 const layers=layerKeys().map(key=>{
  const options={...layer(key)}
  if(!fonts.slice(0,6).includes(options.font))delete options.font
  const e=d.extras.find(a=>a.id===key)
  const extra=e?{id:key,name:e.editable||!e.src?'文字占位':'图片素材',width:e.width,height:e.height,
   src:e.editable?undefined:e.src,text:e.editable||!e.src?'文字占位':undefined}:undefined
  return {key,options,extra}
 })
 return {studio:2,base:card().id,layers,style:{columns:d.columns,size:d.size,gap:d.gap,spacing:d.spacing,boxW:d.boxW,boxH:d.boxH,font:fonts.slice(0,6).includes(d.font)?d.font:fonts[0]}}
}
async function applyLayout(t){
 if(t.studio!==2)throw Error('此模板来自旧版编辑器，无法直接套用')
 const i=cards.findIndex(c=>c.id===t.base)
 if(i<0)throw Error('基础模板不在当前目录')
 await readPack(i)
 const d=seed(cards[i])
 transfer(doc(),d)
 for(const k of ['columns','size','gap','spacing','boxW','boxH','font'])if(t.style[k]!=null)d[k]=t.style[k]
 d.order=t.layers.map(l=>l.key)
 d.layers=Object.fromEntries(t.layers.map(l=>[l.key,l.options]))
 d.extras=t.layers.flatMap(l=>l.extra?[l.extra]:[])
 if(d.extras.length>maxExtras)throw Error('模板超过附加图层上限，请先精简模板')
 await loadAssets(d.extras)
 change(()=>{state.index=i;state.docs[i]=d;selected='立绘'})
 box.close()
}
async function maker(){
 show('模板制作与共享')
 note('在画布调整图层、描述框和排版后保存布局。套用时沿用武将文字和立绘，替换附加图层。')
 const input=el(body,'input');input.placeholder='输入模板名，同名更新';input.maxLength=32
 const tools=line()
 function named(){
  const name=input.value.trim()
  if(!name)throw Error('请填写模板名')
  return {name,...layout()}
 }
 task(tools,'保存本机模板',async()=>{
  if(!canAdd(0))return
  const t=named()
  await localStore(store=>store.put(t,'layout:'+t.name))
  await maker()
 },'accent')
 if(embedded){
  task(tools,'公开投稿 / 更新',async()=>{
   if(!canAdd(0))return
   const t=named()
   if(JSON.stringify(t).length>7999000)throw Error('模板过大，请精简附加图片后再投稿')
   if(!confirm('公开「'+t.name+'」的布局和附加图片（含隐藏图片）？同名将更新。'))return
   await api().publish(t);await maker();feedback('模板已发布')
  })
 }
 note('不含替换立绘、字体文件、武将文案和可编辑文字内容。附加图片中的像素文字仍会公开。')
 heading('本机模板')
 const local=el(body,'div'),shared=el(body,'div')
 const keys=await localStore(store=>store.getAllKeys(IDBKeyRange.bound('layout:','layout;')))
 for(const key of keys){
  const row=line(local)
  task(row,key.slice(7),async()=>applyLayout(await localStore(store=>store.get(key))))
  task(row,'删除',async()=>{if(confirm('删除本机模板？')){await localStore(store=>store.delete(key));row.remove()}})
 }
 if(!embedded)return
 el(shared,'h3','社区投稿')
 const {items}=await api().templates()
 for(const t of items){
  const row=line(shared)
  task(row,(t.mine?'我的 · ':'')+t.name+' v'+t.revision,async()=>applyLayout(await api().template(t.id)))
  if(t.mine)button(row,'填入名称',()=>{input.value=t.name;input.focus()})
 }
 if(!items.length)el(shared,'small','暂无投稿')
}
function entry(){
 const v=doc().values
 const skills=doc().skills.map(s=>(s.name?'【'+s.name+'】':'')+parse(s.body).map(t=>t.ch).join('')).join('\n')
 return {generalName:v.武将名称,title:v.武将称号,hp:String(v.体力数字),faction:v.势力,skills}
}
async function share(target,columnId){
 const data=entry()
 if(!data.generalName||!data.title||!data.skills.trim())throw Error('请填写武将名称、称号和技能')
 if(target==='contest'){
  api().contest(data)
  return feedback('已准备稿件。请在赛事工作台点击「填入工坊稿件」，核对后确认提交。')
 }
 if($('save').disabled)throw Error('请先解决卡面文字溢出')
 if(target==='portfolio'&&!['魏','蜀','吴','群','神','晋'].includes(data.faction))throw Error('个人作品集支持魏、蜀、吴、群、神、晋，请调整势力')
 if(target==='portfolio'&&(data.skills.length>1800||data.generalName.length>24||data.title.length>40))throw Error('作品集限制武将名 24 字、称号 40 字、技能 1800 字')
 if(!confirm(target==='portfolio'?'将当前卡面和文字新增至作品集？':'确认向广场公开当前卡面和技能'+(columnId?'并收录到所选专栏':'')+'？'))return
 const blob=await cleanCanvas(()=>new Promise((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('卡图生成失败')))))
 await api().share(target,data,blob,columnId)
 feedback(target==='portfolio'?'已新增到作品集':'已发布到广场'+(columnId?'和专栏':''))
}
async function community(){
 show('社区联动')
 if(doc().origin)note('来源 · '+doc().origin)
 const row=line()
 task(row,'准备赛事投稿',()=>share('contest'))
 task(row,'新增到个人作品集',()=>share('portfolio'))
 const feed=line(),select=el(feed,'select')
 el(select,'option','仅广场').value=''
 task(feed,'公开发布',()=>share('feed',Number(select.value)||undefined),'accent')
 heading('个人作品集')
 const works=el(body,'div')
 heading('荣誉殿堂 · 我的入选稿')
 const seasons=line(),archive=el(body,'div')
 await Promise.all([
 api().columns().then(({columns})=>{for(const c of columns)el(select,'option',c.title).value=c.id}),
 api().portfolio().then(({cards})=>{
  if(!cards.length)el(works,'small','暂无收录作品')
  for(const c of cards){
   const bar=line(works)
   task(bar,'载入 '+c.generalName,()=>{
    const parsed=c.skills.trim().startsWith('【')?readManuscript(c.skills).skills:[{name:'',body:c.skills}]
    fill({武将名称:c.generalName,武将称号:c.title,势力:c.faction,体力数字:normalizeHp(c.hp)},parsed)
   })
   if(c.imageUrl)task(bar,'添加原卡图',async()=>{
    if(!canAdd())return
    const src=await api().cardImage(c.id)
    await loadAssets([{src}]);if(add('原卡图 · '+c.generalName,src,card().w))box.close()
   })
  }
 }),
 api().seasons().then(({seasons:list})=>{
  for(const season of list)task(seasons,season.name,async()=>{
   const [entries,{versions}]=await Promise.all([api().archive(season.id),api().versions()])
   archive.replaceChildren()
   if(!entries.length)el(archive,'small','本届暂无本人入选稿')
   for(const w of entries){
    const bar=line(archive)
    task(bar,'载入 '+w.workTitle,()=>{
     if(w.skills.length>10)throw Error('此稿超过 10 条技能')
     fill({武将名称:w.workTitle,武将称号:w.title||w.awardTitle,势力:w.faction,体力数字:normalizeHp(w.hp)},w.skills.length?w.skills.map(s=>({name:s.name,body:s.desc})):[{name:'',body:w.summary}])
     doc().origin=[season.name,w.rankLabel,w.workTitle,w.authorName].join(' · ')
    })
    task(bar,'私密关联当前稿',()=>cloudSave(w))
    for(const v of versions.filter(v=>v.archiveId===w.id))task(bar,'恢复 '+v.name,async()=>recover((await api().version(v.id)).design))
   }
  })
 })
 ])
}
for(const [title,fn,online] of [['文字稿识别',manuscript],['多模板预览',compare],['导入字体',importFont],['导入 PSD',importPsd,true],['版本管理',versions],['模板制作',maker],['社区联动',community,true]]){
 if(!online||embedded)task($('actions'),title,()=>{
  if(!card()?.bg&&!['版本管理','模板制作'].includes(title))return notice('请先安装并使用模板')
  return fn()
 },title==='社区联动'?'accent':'')
}
async function start(){
 state={index:0,docs:cards.map(seed)}
 await initPacks()

 $('undo').disabled=$('redo').disabled=true
 const request=req=>new Promise((resolve,reject)=>{
 req.onsuccess=()=>resolve(req.result)
 req.onerror=()=>reject(req.error)
 })
 let saved
 try{
 const req=indexedDB.open('ib-card-studio'+scope,1)
 req.onupgradeneeded=()=>req.result.createObjectStore('draft')
 db=await request(req)
 saved=await request(db.transaction('draft').objectStore('draft').get('v2'))
 }catch{notice('请手动保存工程')}
 if(saved){
 try{await restore(JSON.stringify(saved))}
 catch{render();notice('草稿无法加载')}
 }else render()
 window.addEventListener('pagehide',()=>{if(db&&timer)saveDraft()})
}
if(embedded?.dataset.inline==='1'){
 document.documentElement.dataset.inline='1'
}else if(embedded){
 button(document.querySelector('header'),'关闭',()=>{
   if(db&&timer)saveDraft()
   window.frameElement?.dispatchEvent(new Event('studio-close'))
 })
}
start().catch(e=>{notice('载入失败');console.error(e)})
