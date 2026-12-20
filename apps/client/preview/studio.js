const embedded=document.getElementById("ib-config")
if(embedded)window.cards=JSON.parse(embedded.textContent)
const scope=embedded ? ":"+embedded.dataset.uid : ""
const $=id=>document.getElementById(id),canvas=$('card'),ctx=canvas.getContext('2d'),names=cards.map(c=>c.name)
const fonts=['宋体','微软雅黑','楷体','黑体','仿宋','Georgia'],tones=['原色','深蓝','朱红','墨黑','金色','白色'],inks=['','midnightblue','firebrick','black','darkgoldenrod','ivory']
const assets=new Map(),past=[],future=[]
let state,selected='立绘',hits=[],drag,timer,lastEdit,db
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
 control.onchange=()=>{apply();try{localStorage.setItem(key,control.value)}catch{}}
}
function seed(c){
 const v=Object.fromEntries(c.fields.map(f=>[f.key,f.value]))
 return {values:{体力数字:'4',...v},skills:['技能一','技能二'].map(s=>({name:v[s+'技能名'],body:v[s+'正文']})),layers:{},extras:[],font:fonts[0],size:0,gap:1.26,spacing:0,columns:'自动'}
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
 if(!d.skills.length||d.skills.length>10||!d.layers||!d.values||!Array.isArray(d.extras))throw Error()
 for(const src of [d.art,...d.extras.map(e=>e.src)].filter(Boolean)){
 if(!/^data:image\/(png|webp|jpeg);base64,/.test(src))throw Error()
 if(!assets.has(src))assets.set(src,await picture(src))
 }
 }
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
 const d=doc(),keys=[...d.extras.map(e=>e.id).reverse(),'技能区',...card().fields.filter(f=>!f.key.startsWith('技能')).map(f=>f.key),'立绘']
 if(card().layout==='silver')keys.splice(-1,0,'体力数字')
 if(!keys.includes(selected))selected='立绘'
 $('layers').replaceChildren()
 for(const k of keys){
 const l=layer(k),row=el($('layers'),'div',null,'layer')
 button(row,d.extras.find(e=>e.id===k)?.name||k,()=>{selected=k;layersUI()},selected===k?'active':'')
 button(row,l.hidden?'显':'隐',()=>change(()=>l.hidden=!l.hidden))
 button(row,l.lock?'解锁':'锁',()=>change(()=>l.lock=!l.lock))
 }
 props()
}
function props(){
 const p=$('props'),k=selected,l=layer(k),d=doc(),i=d.extras.findIndex(e=>e.id===k),e=d.extras[i]
 p.replaceChildren();const bar=el(p,'div',null,'line')
 el(bar,'b',e?.name||k);button(bar,'复位',()=>change(()=>d.layers[k]={}))
 if(e){
 button(bar,'前移',()=>change(()=>d.extras.splice(i+1,0,...d.extras.splice(i,1)))).disabled=i===d.extras.length-1
 button(bar,'后移',()=>change(()=>d.extras.splice(i-1,0,...d.extras.splice(i,1)))).disabled=!i
 button(bar,'移除',()=>change(()=>d.extras.splice(i,1)))
 }
 if(l.lock){bar.querySelector('button').disabled=true;return void el(p,'small','图层已锁定')}
 if(k==='立绘'&&d.art)button(bar,'恢复原画',()=>change(()=>{delete d.art;d.layers[k]={}}))
 if(e&&!e.src)field(p,'文字',e,'text')
 const g=el(p,'div',null,'grid')
 for(const [title,key,min,max,v] of [['横移','x',-3000,3000,0],['纵移','y',-3000,3000,0],['缩放 %','scale',5,600,100],['旋转 °','angle',-360,360,0],['不透明 %','opacity',0,100,100]]){
 l[key]??=v;field(g,title,l,key,'number',[min,max])
 }
 button(g,l.flip?'取消镜像':'水平翻转',()=>change(()=>l.flip=!l.flip))
 if(!e?.src&&!['立绘','技能区','体力数字'].includes(k)){
 l.font??='原字';l.tone??='原色'
 field(g,'字体',l,'font','select',['原字',...fonts]);field(g,'字色',l,'tone','select',tones)
 l.space??=0;field(g,'字距',l,'space','number',[0,30])
 }
}

// 画布和命中检测共用图层变换，导出时不绘制辅助标记。
function paint(k,x,y,w,h,fn){
 const l=layer(k)
 if(l.hidden)return
 ctx.save();ctx.translate(x+w/2+(l.x||0),y+h/2+(l.y||0));ctx.rotate((l.angle||0)*Math.PI/180)
 const r=(l.scale||100)/100;ctx.scale(l.flip?-r:r,r);ctx.translate(-x-w/2,-y-h/2)
 ctx.globalAlpha=(l.opacity??100)/100
 hits.push({k,x,y,w,h,m:ctx.getTransform().inverse()})
 fn(l);ctx.restore()
}
function parse(body){
 const parts=[],styles={}
 for(const item of body.split(/(\[\/?[biusra]\])/g)){
 if(/^\[\/?[biusra]\]$/.test(item)){styles[item.at(-2)]=item[1]!=='/';continue}
 for(const ch of item)parts.push({ch,...styles})
 }
 return parts
}
function skills(){
 const c=card(),d=doc(),paper=c.layout==='paper',count=d.skills.length
 if(layer('技能区').hidden)return
 const x=paper?135:78,y=paper?1355:1350,w=paper?1376:1304,h=paper?682:568
 const cols=d.columns==='双栏'||(d.columns==='自动'&&count>=4)?2:1
 const width=(w-36*(cols-1))/cols,rows=Math.ceil(count/cols)
 const parsed=d.skills.map(s=>parse(s.body))
 const font=(t,n)=>(t.i?'italic ':'')+(t.b?'bold ':'')+n+'px "'+d.font+'",serif'
 let n=d.size|| (paper?48:44),blocks,heights,total,head
 for(;n>=12;n--){
 head=Math.min(c.band.height*width/w,n*2)
 blocks=parsed.map(chars=>{
 const lines=[[]];let pos=0
 for(const t of chars){
 ctx.font=font(t,n);const advance=ctx.measureText(t.ch).width+d.spacing
 if(t.ch==='\n'||pos+advance>width-38){lines.push([]);pos=0}
 if(t.ch!=='\n'){lines.at(-1).push({...t,pos,advance});pos+=advance}
 }
 return lines
 })
 heights=Array.from({length:rows},(_,r)=>Math.max(...blocks.slice(r*cols,(r+1)*cols).map((lines,j)=>lines.length*n*d.gap+(d.skills[r*cols+j].name?head+9:0))))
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

 ctx.drawImage(c.band,left,top,width,head)
 ctx.textBaseline='middle';ctx.textAlign='center'
 if(paper){ctx.fillStyle='firebrick';ctx.font='bold '+head*.68+'px Georgia';ctx.fillText(String(i+1).padStart(2,'0'),left+width*.034,top+head/2,width*.07)}
 ctx.font='bold '+Math.round(head*(paper ? .88:.55))+'px "'+d.font+'",serif'
 ctx.fillStyle=paper?'black':'ivory'
 ctx.fillText(name,left+width*(paper ? .155:.124),top+head*.51,width*(paper ? .109:.14))
 lineY+=head+9
 }
 ctx.textAlign='left';ctx.textBaseline='middle'
 lines.forEach((line,j)=>{for(const t of line){
 ctx.font=font(t,n);ctx.fillStyle=t.r||'♥♦'.includes(t.ch)?'firebrick':t.a?'royalblue':paper?'black':'midnightblue'
 const tx=left+18+t.pos,ty=lineY+(j+.5)*n*d.gap
 ctx.fillText(t.ch,tx,ty)
 if(t.s)ctx.fillRect(tx,ty,t.advance,Math.max(1,n/20))
 if(t.u)ctx.fillRect(tx,ty+n*.48,t.advance,Math.max(1,n/20))
 }})
 if(col===cols-1)top+=heights[r]+12+Math.max(0,(h-total)/(rows+1))
 })
 })
}
function draw(){
 if(!card().bg)return
 const c=card(),d=doc(),v=d.values,[x,y,w,h]=c.frame,index=c.layout==='paper'
 hits=[];$('hint').textContent='';$('save').disabled=false
 ctx.drawImage(c.bg,0,0)
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip()
 ctx.fillStyle=index?'ivory':'midnightblue';ctx.fillRect(x,y,w,h)
 const a=d.art?assets.get(d.art):c.art.img,r=d.art?Math.max(w/a.width,h/a.height):1
 paint('立绘',x,y,w,h,()=>ctx.drawImage(a,d.art?x+(w-a.width*r)/2:c.art.x,d.art?y+(h-a.height*r)/2:c.art.y,a.width*r,a.height*r))
 if(index)ctx.globalCompositeOperation='multiply'
 ctx.drawImage(c.overlay,x,y);ctx.restore()
 if(c.sign&&!d.art&&v.武将名称==='海明威'){ctx.save();ctx.globalCompositeOperation='multiply';ctx.drawImage(c.sign.img,c.sign.x,c.sign.y);ctx.restore()}
 const hp=+v.体力数字
 if(c.orb)paint('体力数字',1079,41,352,88,()=>{for(let j=0;j<hp;j++){let r=Math.min(1,4/hp);ctx.drawImage(c.orb.img,1431-(j+1)*88*r,41+44*(1-r),c.orb.img.width*r,c.orb.img.height*r)}})
 for(const f of c.fields){
 const k=f.key,t=String(v[k]??'')
 if(k.startsWith('技能')||!t)continue
 paint(k,f.x,f.y,f.width,f.height,l=>{
 if(t===f.value&&(!l.font||l.font==='原字')&&!l.space&&(!l.tone||l.tone==='原色')){ctx.drawImage(f.img,f.x,f.y);return}
 ctx.letterSpacing=(l.space||0)+'px'

 const quote=k==='引文',multi=quote
 let width=({武将名称:index?620:625,英文名:index?610:560,武将称号:index?340:258,势力:index?110:193,评价者:490,设计师:450,画师:450,说明:450,体力数字:55,扩展名:index?295:285})[k]|| (quote?540:f.width)
 let height=quote?165:f.height
 let left=f.x+(f.width-width)/2
 if(quote||k==='设计师'||k==='说明'||(!index&&['武将名称','英文名'].includes(k)))left=f.x
 if(k==='画师'||k==='评价者')left=f.x+f.width-width
 const dark=index?'saddlebrown':'midnightblue'
 ctx.fillStyle=index?(['势力','特刊'].includes(k)?'ivory':['体力数字','武将称号','扩展名'].includes(k)?'firebrick':'color(srgb .18 .13 .09)'):k==='武将称号'?dark:k==='扩展名'?'wheat':'ivory'
 ctx.fillStyle=inks[tones.indexOf(l.tone)]||ctx.fillStyle
 let size=quote?38:f.height,lines=[]
 for(;size>=16;size--){
 ctx.font=(k==='武将名称'?'bold ':'')+size+'px "'+(l.font&&l.font!=='原字'?l.font:'宋体')+'",serif'
 lines=[]
 for(const part of t.split('\n')){
 let line=''
 for(const ch of part){if(multi&&line&&ctx.measureText(line+ch).width>width){lines.push(line);line=''}line+=ch}
 lines.push(line)
 }
 if(lines.length===1&&ctx.measureText(t).width<=width||multi&&lines.length*size*1.27<=height)break
 }
 if(size<16){size=16;$('hint').textContent=k+' 内容较长，建议精简后导出'}
 ctx.save();ctx.beginPath();ctx.rect(left,f.y-5,width,height+10);ctx.clip()
 ctx.textAlign=multi||k==='设计师'||k==='说明'?'left':k==='画师'||k==='评价者'?'right':'center'
 ctx.textBaseline='middle'
 lines.forEach((s,j)=>ctx.fillText(s,left+(ctx.textAlign==='left'?0:ctx.textAlign==='right'?width:width/2),f.y+(multi?(j+.5)*size*1.27:height/2),width));ctx.restore()
 })
 }
 skills()
 for(const e of d.extras){
 const a=assets.get(e.src),w=e.width,h=a?w*a.height/a.width:86
 paint(e.id,(c.w-w)/2,(c.h-h)/2,w,h,l=>{
 if(a)ctx.drawImage(a,(c.w-w)/2,(c.h-h)/2,w,h)
 else{ctx.font='bold 68px "'+(l.font==='原字'?'微软雅黑':l.font)+'",sans-serif';ctx.fillStyle=inks[tones.indexOf(l.tone)]||'ivory';ctx.letterSpacing=(l.space||0)+'px';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(e.text,c.w/2,c.h/2,w)}
 })
 }
}

function point(e){
 const b=canvas.getBoundingClientRect()
 return new DOMPoint((e.clientX-b.left)*canvas.width/b.width,(e.clientY-b.top)*canvas.height/b.height)
}
canvas.onpointerdown=e=>{
 if(canvas.classList.contains('large')){canvas.classList.remove('large');return}
 const p=point(e),target=hits.slice().reverse().find(({k,m,x,y,w,h})=>{
 const t=p.matrixTransform(m);return !layer(k).lock&&t.x>=x&&t.x<=x+w&&t.y>=y&&t.y<=y+h
 })
 if(!target)return
 selected=target.k;layersUI();const l=layer(selected)
 canvas.title=doc().extras.find(e=>e.id===selected)?.name||selected
 drag={p,x:l.x,y:l.y,id:e.pointerId};canvas.setPointerCapture(e.pointerId)
}
canvas.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId)return
 const p=point(e),l=layer(selected)
 mark(drag);l.x=Math.round(drag.x+p.x-drag.p.x);l.y=Math.round(drag.y+p.y-drag.p.y);update()
}
canvas.onlostpointercapture=()=>{drag=null;props()}
canvas.onwheel=e=>{
 const l=layer(selected)
 if(l.lock||canvas.classList.contains('large'))return
 e.preventDefault();mark(l);l.scale=Math.max(5,Math.min(600,l.scale-Math.sign(e.deltaY)*3));props();update()
}
$('zoom').onclick=()=>canvas.classList.add('large')
document.onkeydown=e=>{
 if(!card().bg)return
 if(e.key==='Escape')canvas.classList.remove('large')
 if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||$('library').open||$('export').open)return
 if((e.ctrlKey||e.metaKey)&&/^[zy]$/i.test(e.key)){e.preventDefault();$(e.shiftKey||e.key==='y'?'redo':'undo').click()}
 const l=layer(selected)
 if(e.key.startsWith('Arrow')&&!l.lock){
 e.preventDefault();mark(l);l[/Left|Right/.test(e.key)?'x':'y']+=(e.shiftKey?10:1)*(/Left|Up/.test(e.key)?-1:1);props();update()
 }
}
function add(name,src,width){
 const id='extra-'+crypto.randomUUID()
 change(()=>{selected=id;doc().extras.push({id,name,src,width,text:'自定义文字'})})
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
 for(const i of dirs)for(const j of dirs){
 a.save();a.translate(b+(i===1?2*w:0),b+(j===1?2*h:0));a.scale(i?-1:1,j?-1:1);a.drawImage(canvas,0,0,w,h);a.restore()
 }
 a.font='bold '+w*.022+'px sans-serif';a.fillStyle='white';a.shadowColor='black';a.shadowBlur=7;a.textAlign='right';a.fillText($('water').value,b+w*.95,b+h*.97,w*.9)
 const type=$('format').value.toLowerCase()
 out.toBlob(blob=>{if(blob)download(blob,(doc().values.武将名称||'武将')+'-'+names[state.index]+'.'+blob.type.split('/')[1]);$('export').close()},'image/'+type,.96)
}

const localMode=location.protocol==='file:',installed=new Set(),catalogEntries=cards.slice()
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
 for(const req of await cache.keys()){
 if(urls.has(req.url))installed.add(urls.get(req.url))
 else if(req.url.startsWith(new URL(embedded?'community-packs/':'packs/',embedded?.dataset.base||location.href).href))await cache.delete(req)
 }
 }
 }catch{notice('无法保存安装记录')}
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
 for(const f of [...pack.fields,pack.orb,pack.sign,pack.art].filter(Boolean))f.img=await picture(f.img)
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
 if(cache)await cache.delete(packURL(c))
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
if(embedded){
 button(document.querySelector('header'),'关闭',()=>{
   if(db&&timer)saveDraft()
   window.frameElement?.dispatchEvent(new Event('studio-close'))
 })

}
start().catch(e=>{notice('载入失败');console.error(e)})
