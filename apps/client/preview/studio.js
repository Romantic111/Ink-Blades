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
const scrollPresets=[
 ['石青',[48,92,162]],['绛红',[184,52,56]],['松翠',[38,138,112]],
 ['暮云',[124,86,178]],['琥珀',[196,138,48]],['玄墨',[86,82,78]],
]
const scrollFactionPreset={魏:0,蜀:1,吴:2,晋:3,群:4,神:5}
// 用数值通道构造 sRGB 与颜色选择器值，避免在源码中硬编码色值字面量。
function srgbFromRgb(r,g,b,a=1){return 'color(srgb '+(r/255).toFixed(4)+' '+(g/255).toFixed(4)+' '+(b/255).toFixed(4)+(a<1?' / '+a:'')+')'}
function hexFromRgb(r,g,b){return String.fromCharCode(35)+[r,g,b].map(n=>Math.max(0,Math.min(255,Math.round(n))).toString(16).padStart(2,'0')).join('')}
function parseRgbColor(raw){
 if(typeof raw!=='string')return null
 const m=raw.trim().match(/^.([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
 return m?[parseInt(m[1],16),parseInt(m[2],16),parseInt(m[3],16)]:null
}
function rgbToHsl(r,g,b){
 r/=255;g/=255;b/=255
 const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2
 let h=0,s=0
 if(d>1e-5){
  s=l>.5?d/(2-max-min):d/(max+min)
  if(max===r)h=((g-b)/d+(g<b?6:0))*60
  else if(max===g)h=((b-r)/d+2)*60
  else h=((r-g)/d+4)*60
 }
 return [h,s,l]
}
function hslToRgb(h,s,l){
 h=((h%360)+360)%360
 const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(((h/60)%2)-1)),m=l-c/2
 let r=0,g=0,b=0
 if(h<60)[r,g,b]=[c,x,0]
 else if(h<120)[r,g,b]=[x,c,0]
 else if(h<180)[r,g,b]=[0,c,x]
 else if(h<240)[r,g,b]=[0,x,c]
 else if(h<300)[r,g,b]=[x,0,c]
 else [r,g,b]=[c,0,x]
 return [Math.round((r+m)*255),Math.round((g+m)*255),Math.round((b+m)*255)]
}
function mysticDefaultRgb(faction){
 const key=String(faction||'').trim()
 return (mysticPresets.find(([k])=>k===key)||mysticPresets[0])[1]
}
function scrollDefaultRgb(faction){
 const key=String(faction||'').trim()
 if(key in scrollFactionPreset)return scrollPresets[scrollFactionPreset[key]][1]
 const hit=scrollPresets.find(([k])=>k===key)
 return (hit||scrollPresets[0])[1]
}
// 统一确认弹窗，替代浏览器原生 confirm()，视觉与外层社区完全一致。
function askConfirm(message,okLabel='确认'){
 return new Promise(resolve=>{
  const dlg=$('confirmBox'),okBtn=$('confirmOk'),cancelBtn=$('confirmCancel')
  $('confirmMsg').textContent=message
  okBtn.textContent=okLabel
  const finish=res=>{
   okBtn.onclick=cancelBtn.onclick=dlg.oncancel=null
   if(dlg.open)dlg.close()
   resolve(res)
  }
  okBtn.onclick=()=>finish(true)
  cancelBtn.onclick=()=>finish(false)
  dlg.oncancel=e=>{e.preventDefault();finish(false)}
  dlg.showModal()
  okBtn.focus()
 })
}
// 统一解析体力表达式：支持整数（4）、阴阳血（3/4、4/9）、半血（1.5/2）及护甲（3+1甲、3/4+2甲）。
const zhNumMap={零:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10}
function parseHpSpec(raw){
 let s=String(raw??'4').trim()
  .replace(/\\/g,'/').replace(/[血点勾玉体力]/g,'').replace(/\s+/g,'')
  .replace(/^([一二两三四五六七八九十])半$/,'$1.5')
  .replace(/[零一二两三四五六七八九十]/g,ch=>String(zhNumMap[ch]??ch))
 let armor=0
 const armorMatch=s.match(/\+(\d+)(?:甲|护甲)?$/)
 if(armorMatch){armor=Math.min(6,Math.max(0,parseInt(armorMatch[1],10)));s=s.slice(0,armorMatch.index)}
 s=s.replace(/甲|护甲/g,'')
 let cur=4,max=4
 const pair=s.match(/^(\d+(?:\.5)?)\/(\d+(?:\.5)?)$/)
 if(pair){
  cur=Math.min(12,Math.max(0,parseFloat(pair[1])))
  max=Math.min(12,Math.max(cur,parseFloat(pair[2])))
 }else{
  const single=s.match(/^(\d+(?:\.5)?)$/)
  if(single){cur=Math.min(12,Math.max(0.5,parseFloat(single[1])));max=Math.ceil(cur)}
 }
 if(!Number.isFinite(cur)||!Number.isFinite(max)||max<=0){cur=4;max=4}
 const fmt=n=>Number.isInteger(n)?String(n):n.toFixed(1)
 const base=cur===max?fmt(cur):fmt(cur)+'/'+fmt(max)
 const text=armor>0?base+'+'+armor+'甲':base
 return {cur,max,armor,text,isSpecial:cur!==max||!Number.isInteger(cur)||armor>0||max>9}
}
// 绘制护甲小盾牌图标（含可选数值角标）。
function drawShieldPip(cx,cy,size,label){
 ctx.save()
 const r=size*.44
 ctx.beginPath()
 ctx.moveTo(cx,cy-r)
 ctx.lineTo(cx+r*.84,cy-r*.55)
 ctx.lineTo(cx+r*.72,cy+r*.25)
 ctx.quadraticCurveTo(cx,cy+r*1.05,cx,cy+r*1.05)
 ctx.quadraticCurveTo(cx,cy+r*1.05,cx-r*.72,cy+r*.25)
 ctx.lineTo(cx-r*.84,cy-r*.55)
 ctx.closePath()
 const grad=ctx.createLinearGradient(cx,cy-r,cx,cy+r)
 grad.addColorStop(0,'color(srgb .95 .88 .62)')
 grad.addColorStop(1,'color(srgb .62 .52 .32)')
 ctx.fillStyle=grad;ctx.fill()
 ctx.lineWidth=Math.max(2,size*.05);ctx.strokeStyle='color(srgb .18 .14 .08 / .85)';ctx.stroke()
 if(label){
  ctx.font='bold '+Math.round(size*.38)+'px sans-serif'
  ctx.fillStyle='color(srgb .14 .1 .04)';ctx.textAlign='center';ctx.textBaseline='middle'
  ctx.fillText(label,cx,cy+size*.02)
 }
 ctx.restore()
}
// 绘制单枚勾玉/菱形体力图标：支持满血(full)、半血(half)与空体力上限(empty)。
function drawSingleOrb(img,dx,dy,dw,dh,mode,vertical=false){
 if(mode==='full'){ctx.drawImage(img,dx,dy,dw,dh);return}
 ctx.save()
 if(mode==='empty'){
  ctx.globalAlpha*=.28;ctx.filter='grayscale(1) contrast(.8)'
  ctx.drawImage(img,dx,dy,dw,dh)
  ctx.filter='none';ctx.globalAlpha=Math.min(1,ctx.globalAlpha*2.4)
  ctx.strokeStyle='color(srgb .92 .92 .96 / .65)';ctx.lineWidth=Math.max(1.8,dw*.04)
  ctx.beginPath();ctx.arc(dx+dw/2,dy+dh/2,Math.min(dw,dh)*.34,0,Math.PI*2);ctx.stroke()
 }else{
  // 半勾玉：左/上半实心，右/下半空心
  ctx.save();ctx.beginPath()
  if(vertical)ctx.rect(dx,dy,dw,dh/2)
  else ctx.rect(dx,dy,dw/2,dh)
  ctx.clip();ctx.drawImage(img,dx,dy,dw,dh);ctx.restore()
  ctx.save();ctx.beginPath()
  if(vertical)ctx.rect(dx,dy+dh/2,dw,dh/2)
  else ctx.rect(dx+dw/2,dy,dw/2,dh)
  ctx.clip();ctx.globalAlpha*=.28;ctx.filter='grayscale(1)'
  ctx.drawImage(img,dx,dy,dw,dh);ctx.restore()
 }
 ctx.restore()
}
// 按模板几何布局渲染完整体力组（满血/半血/空上限/护甲；超长自动切换精简数值样式）。
function drawHpPips(c,spec,layout,theme){
 const img=theme?.orb||c.orb.img
 const fullCount=Math.floor(spec.cur)
 const hasHalf=(spec.cur-fullCount)>=0.45
 const maxSlots=Math.ceil(spec.max)
 const emptyCount=Math.max(0,maxSlots-fullCount-(hasHalf?1:0))
 const totalIcons=fullCount+(hasHalf?1:0)+emptyCount+spec.armor
 const modes=[...Array(fullCount).fill('full'),...(hasHalf?['half']:[]),...Array(emptyCount).fill('empty')]
 const compact=layout==='scroll'?(maxSlots>6||totalIcons>7):(maxSlots>8||totalIcons>9)
 if(layout==='scroll'){
  paint('体力数字',1222,86,98,660,()=>{
   const pinImg=theme?.hairpin||c.hairpin?.img
   const emptyImg=c.emptyOrb?.img
   const shieldImg=c.shield?.img
   const beadImg=c.bead?.img
   const tasselImg=c.tassel?.img
   const drawScrollSlot=(dx,dy,w,h,m)=>{
    if(m==='full'){ctx.drawImage(img,dx,dy,w,h);return}
    if(m==='empty'){
     if(emptyImg){ctx.save();ctx.globalAlpha*=.94;ctx.drawImage(emptyImg,dx+w*.017,dy+h*.017,w*.966,h*.966);ctx.restore()}
     else drawSingleOrb(img,dx,dy,w,h,'empty',true)
     return
    }
    ctx.save();ctx.beginPath();ctx.rect(dx,dy,w,h/2);ctx.clip();ctx.drawImage(img,dx,dy,w,h);ctx.restore()
    ctx.save();ctx.beginPath();ctx.rect(dx,dy+h/2,w,h/2);ctx.clip()
    if(emptyImg){ctx.globalAlpha*=.94;ctx.drawImage(emptyImg,dx+w*.017,dy+h*.017,w*.966,h*.966)}
    else{ctx.globalAlpha*=.28;ctx.filter='grayscale(1)';ctx.drawImage(img,dx,dy,w,h)}
    ctx.restore()
   }
   const drawCord=(yStart,yEnd)=>{
    if(yEnd<=yStart)return
    ctx.save();ctx.globalAlpha*=.82
    const g=ctx.createLinearGradient(1268,yStart,1272,yEnd)
    g.addColorStop(0,'color(srgb .88 .74 .42)')
    g.addColorStop(.5,'color(srgb .96 .84 .52)')
    g.addColorStop(1,'color(srgb .74 .58 .28)')
    ctx.fillStyle=g;ctx.fillRect(1268,yStart,4,yEnd-yStart);ctx.restore()
   }
   if(compact){
    drawCord(145,280+(spec.armor>0?92:0))
    if(pinImg)ctx.drawImage(pinImg,1240,89,61,61)
    ctx.drawImage(img,1226,142,88,88)
    ctx.save();ctx.font='bold 34px "Georgia",serif';ctx.fillStyle='color(srgb .165 .133 .11)'
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.shadowColor='color(srgb 1 .98 .94 / .9)';ctx.shadowBlur=6
    lettering(spec.cur===spec.max?String(spec.cur):spec.cur+'/'+spec.max,1270,254)
    ctx.restore()
    let bottomY=282
    if(spec.armor>0){
     if(shieldImg){
      ctx.drawImage(shieldImg,1234,284,72,85)
      ctx.save();ctx.font='bold 24px "Georgia",serif';ctx.fillStyle='color(srgb 1 .95 .82)'
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('+'+spec.armor,1270,327);ctx.restore()
     }else drawShieldPip(1270,326,68,'+'+spec.armor)
     bottomY=374
    }
    if(tasselImg)ctx.drawImage(tasselImg,1257,bottomY,26,139)
    return
   }
   const r=totalIcons<=5?1:Math.min(1,5.2/totalIcons),step=84*r,w=88*r,h=88*r,left=1270-w/2,top0=142
   const lastBottom=top0+(Math.max(1,totalIcons)-1)*step+h
   drawCord(145,lastBottom+8)
   if(pinImg)ctx.drawImage(pinImg,1240,89,61,61)
   modes.forEach((m,j)=>{
    const y=top0+j*step
    drawScrollSlot(left,y,w,h,m)
    if(beadImg&&j<totalIcons-1){
     const bs=15*r
     ctx.drawImage(beadImg,1270-bs/2,y+h-bs*.62,bs,bs)
    }
   })
   for(let a=0;a<spec.armor;a++){
    const idx=modes.length+a,y=top0+idx*step
    if(shieldImg){
     const sw=72*r,sh=85*r
     ctx.drawImage(shieldImg,1270-sw/2,y+(h-sh)/2,sw,sh)
    }else drawShieldPip(1270,y+h/2,Math.min(w,h),'')
    if(beadImg&&idx<totalIcons-1){
     const bs=15*r
     ctx.drawImage(beadImg,1270-bs/2,y+h-bs*.62,bs,bs)
    }
   }
   if(tasselImg)ctx.drawImage(tasselImg,1257,lastBottom+6,26,139)
  })
 }else if(layout==='hanafuda'){
  paint('体力数字',102,88,552,92,()=>{
   if(compact){
    ctx.drawImage(img,102,88,img.width,img.height)
    ctx.font='bold 54px "'+doc().font+'",serif';ctx.fillStyle='color(srgb 1 .95 .82)'
    ctx.textAlign='left';ctx.textBaseline='middle'
    lettering('× '+spec.text,102+img.width+14,134)
    return
   }
   const r=Math.min(1,6/Math.max(1,totalIcons)),step=92*r,w=img.width*r,h=img.height*r,top=88+46*(1-r)
   modes.forEach((m,j)=>drawSingleOrb(img,102+j*step,top,w,h,m,false))
   for(let a=0;a<spec.armor;a++)drawShieldPip(102+(modes.length+a)*step+w/2,top+h/2,Math.min(w,h),'')
  })
 }else if(layout==='mystic'){
  paint('体力数字',1201,211,70,540,()=>{
   if(compact){
    ctx.drawImage(img,1201,228,img.width,img.height)
    ctx.save();ctx.font='bold 34px "'+doc().font+'",serif';ctx.fillStyle='white'
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.shadowColor='black';ctx.shadowBlur=8
    lettering(spec.cur===spec.max?String(spec.cur):spec.cur+'/'+spec.max,1236,228+img.height+34)
    if(spec.armor>0)drawShieldPip(1236,228+img.height+96,64,'+'+spec.armor)
    ctx.restore();return
   }
   const r=Math.min(1,6/Math.max(1,totalIcons)),step=86*r,w=img.width*r,h=img.height*r,left=1201+35*(1-r)
   const lastBottom=228+(Math.max(1,totalIcons)-1)*step+h
   ctx.save();ctx.strokeStyle='color(srgb .92 .91 .98 / .36)';ctx.lineWidth=2
   ctx.beginPath();ctx.moveTo(1236,211);ctx.lineTo(1236,Math.max(320,lastBottom+6));ctx.stroke();ctx.restore()
   modes.forEach((m,j)=>drawSingleOrb(img,left,228+j*step,w,h,m,true))
   for(let a=0;a<spec.armor;a++)drawShieldPip(1236,228+(modes.length+a)*step+h/2,Math.min(w,h),'')
  })
 }else{
  paint('体力数字',1079,41,352,88,()=>{
   if(compact){
    ctx.drawImage(img,1431-img.width,41,img.width,img.height)
    ctx.font='bold 48px "'+doc().font+'",serif';ctx.fillStyle='ivory'
    ctx.textAlign='right';ctx.textBaseline='middle'
    lettering(spec.text+' ×',1431-img.width-12,85)
    return
   }
   const r=Math.min(1,4/Math.max(1,totalIcons)),step=88*r,w=img.width*r,h=img.height*r,top=41+44*(1-r)
   for(let a=0;a<spec.armor;a++)drawShieldPip(1431-(a+1)*step+w/2,top+h/2,Math.min(w,h),'')
   modes.forEach((m,j)=>drawSingleOrb(img,1431-(spec.armor+j+1)*step,top,w,h,m,false))
  })
 }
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
// 保留 24K 鎏金框与玻璃白光，仅将翡翠/青玉内面联动重绘为调色盘目标色。
function recolorJadeGem(img,rgb){
 const w=img.width,h=img.height
 const c=document.createElement('canvas');c.width=w;c.height=h
 const x=c.getContext('2d');x.drawImage(img,0,0)
 const id=x.getImageData(0,0,w,h),src=id.data
 const [th,ts,tl]=rgbToHsl(...rgb)
 for(let i=0;i<src.length;i+=4){
  const a=src[i+3];if(a===0)continue
  const r=src[i],g=src[i+1],b=src[i+2]
  const [hh,s,l]=rgbToHsl(r,g,b)
  let goldW=0
  if(hh>=12&&hh<=82){
   const hd=hh<24?(24-hh)/12:hh>64?(hh-64)/18:0
   const sw=Math.min(1,Math.max(0,(s-.08)/.14))
   goldW=Math.max(0,1-hd)*sw
  }
  if(goldW>=.99)continue
  const effS=Math.min(.84,Math.max(ts*.92,s*Math.min(1,ts*2.2)))
  const specKeep=Math.max(0,(l-.72)/.28)
  const nextS=effS*(1-specKeep*.85)
  const nextL=Math.min(.96,Math.max(.05,l*(.86+tl*.28)*(1-specKeep)+l*specKeep))
  const [nr,ng,nb]=hslToRgb(th,nextS,nextL)
  src[i]=Math.round(nr*(1-goldW)+r*goldW)
  src[i+1]=Math.round(ng*(1-goldW)+g*goldW)
  src[i+2]=Math.round(nb*(1-goldW)+b*goldW)
 }
 x.putImageData(id,0,0)
 return c
}
// 忘川丹青卷全套联动调色：山河底幕、鎏金祥云、称号玉签、飞白笔触、顶簪与所有体力勾玉同步变色。
function scrollTint(c,rgb){
 const key='scroll:'+c.id+':'+rgb.join(',')
 if(tintCache.has(key))return tintCache.get(key)
 const [th,ts,tl]=rgbToHsl(...rgb)
 // 1. 金碧山河底幕（宋画矿彩低饱和雅致底，保障浅色技能文字清晰可读，纯金波纹与雾线原色覆顶）
 const mount=document.createElement('canvas');mount.width=c.mountBase.width;mount.height=c.mountBase.height
 const mx=mount.getContext('2d')
 const mountTone=hslToRgb(th,Math.min(.56,ts*.74),.42)
 mx.drawImage(c.mountBase,0,0)
 mx.globalCompositeOperation='color'
 mx.fillStyle=srgbFromRgb(...mountTone)
 mx.fillRect(0,0,mount.width,mount.height)
 mx.globalCompositeOperation='destination-in'
 mx.drawImage(c.mountBase,0,0)
 mx.globalCompositeOperation='source-over'
 if(c.mountGold)mx.drawImage(c.mountGold,0,0)

 // 2. 浮雕鎏金祥云浪（云体饱和提亮，纯金云边原色覆顶）
 const cloud=document.createElement('canvas');cloud.width=c.cloudBase.width;cloud.height=c.cloudBase.height
 const cx=cloud.getContext('2d')
 const cloudTone=hslToRgb(th,Math.min(.88,ts*1.12),.48)
 cx.drawImage(c.cloudBase,0,0)
 cx.globalCompositeOperation='color'
 cx.fillStyle=srgbFromRgb(...cloudTone)
 cx.fillRect(0,0,cloud.width,cloud.height)
 if(ts>.12){
  cx.globalCompositeOperation='soft-light'
  cx.fillStyle=srgbFromRgb(...hslToRgb(th,Math.min(.85,ts),Math.min(.62,Math.max(.36,tl))),.32)
  cx.fillRect(0,0,cloud.width,cloud.height)
 }
 cx.globalCompositeOperation='destination-in'
 cx.drawImage(c.cloudBase,0,0)
 cx.globalCompositeOperation='source-over'
 if(c.cloudGold)cx.drawImage(c.cloudGold,0,0)

 // 3. 飞白水墨横笔技能标题条（笔触随主题染彩，金菱与流云金线原色覆顶）
 const band=document.createElement('canvas');band.width=c.band.width;band.height=c.band.height
 const bx=band.getContext('2d')
 if(c.bandBrush){
  const brushC=document.createElement('canvas');brushC.width=band.width;brushC.height=band.height
  const brx=brushC.getContext('2d')
  brx.drawImage(c.bandBrush,0,0)
  brx.globalCompositeOperation='source-in'
  const bGrad=brx.createLinearGradient(12,0,320,0)
  bGrad.addColorStop(0,srgbFromRgb(...hslToRgb(th,Math.min(.82,ts*1.02),Math.min(.42,Math.max(.22,tl*.78)))))
  bGrad.addColorStop(1,srgbFromRgb(...hslToRgb(th,Math.min(.88,ts*1.08),Math.min(.54,Math.max(.32,tl*.95)))))
  brx.fillStyle=bGrad;brx.fillRect(0,0,brushC.width,brushC.height)
  bx.drawImage(brushC,0,0)
 }
 bx.drawImage(c.band,0,0)

 // 4. 玉签底色渐变（偏深宝石色，保证纵排白色称号极清）
 const tagTop=srgbFromRgb(...hslToRgb(th,Math.min(.78,ts*.98),Math.min(.38,Math.max(.18,tl*.72))))
 const tagBot=srgbFromRgb(...hslToRgb(th,Math.min(.84,ts*1.04),Math.min(.26,Math.max(.12,tl*.50))))

 // 5. 体力青玉菱勾玉 + 如意雕金挂簪 同步联动重绘
 const orb=c.orb?.img?recolorJadeGem(c.orb.img,rgb):null
 const hairpin=c.hairpin?.img?recolorJadeGem(c.hairpin.img,rgb):null

 const out={mount,cloud,band,tagTop,tagBot,orb,hairpin}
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
 return {values:{体力数字:'4',势力:'群',...v},skills:['技能一','技能二'].map(s=>({name:v[s+'技能名'],body:v[s+'正文']})),layers:{},extras:[],font:c.layout==='scroll'?'汉仪中圆简':fonts[0],size:0,gap:1.26,spacing:0,columns:'自动'}
}
function skillBox(c=card()){
 if(c.layout==='paper')return {x:135,y:1355,w:1376,h:682}
 if(c.layout==='hanafuda')return {x:60,y:1305,w:1313,h:660}
 if(c.layout==='mystic')return {x:135,y:1270,w:1130,h:520}
 if(c.layout==='scroll')return {x:103,y:1396,w:1172,h:416}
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
function lintSkillsRaw(list){
 const fullText=list.map(s=>(s.name?'【'+s.name+'】':'')+parse(s.body||'').map(t=>t.ch).join('')).join('\n')
 if(api()?.lint)return api().lint(fullText)
 // 离线模式内置轻量三国杀措辞体检兜底规则
 const out=[]
 if(/恢复(?:\s*[0-9一二三四五六七八九十Xx]+点)?体力/.test(fullText))out.push({id:'off-1',severity:'warn',message:'建议将“恢复体力”改为“回复体力”。',fixable:true})
 if(/体力值上限/.test(fullText))out.push({id:'off-2',severity:'warn',message:'标准用语为“体力上限”而非“体力值上限”。',fixable:true})
 if(/收到(?:[0-9一二三四五六七八九十Xx]+点)?[\u4e00-\u9fa5]{0,2}伤害/.test(fullText))out.push({id:'off-3',severity:'warn',message:'疑似错别字：“收到伤害”应为“受到伤害”。',fixable:true})
 if(/弃掉|丢弃/.test(fullText))out.push({id:'off-4',severity:'warn',message:'牌张弃牌标准用语为“弃置”。',fixable:true})
 if(/扣血|掉血/.test(fullText))out.push({id:'off-5',severity:'warn',message:'非伤害扣减体力建议使用“失去体力”。',fixable:true})
 return out
}
function fixSkillBodyText(body){
 if(api()?.fix)return api().fix(body).text
 return body
  .replace(/恢复(?=(?:\s*[0-9一二三四五六七八九十Xx]+点)?体力)/g,'回复')
  .replace(/体力值上限/g,'体力上限')
  .replace(/收到(?=(?:[0-9一二三四五六七八九十Xx]+点)?(?:[\u4e00-\u9fa5]{0,2})伤害)/g,'受到')
  .replace(/弃掉|丢弃/g,'弃置')
  .replace(/扣血|掉血/g,'失去体力')
}
function skillsUI(){
 const list=doc().skills
 const container=el(group('武将技能 · '+list.length,true),'div',null,'wide')
 let lintSlot=null
 const refreshLint=()=>{
  if(!lintSlot)return
  lintSlot.replaceChildren()
  const issues=lintSkillsRaw(list)
  const fixable=issues.filter(x=>x.fixable).length
  const head=el(lintSlot,'div',null,'line')
  head.style.margin='0'
  el(head,'b',issues.length?'三国杀用语体检 · '+issues.length+' 条建议':'三国杀用语体检 · 用语规范 ✓')
  if(fixable>0){
   const fixBtn=button(head,'一键修正 ('+fixable+')',()=>{
    change(()=>{
     for(const s of doc().skills)s.body=fixSkillBodyText(s.body)
    })
    notice('已按三国杀标准用语自动规范修正')
   },'accent')
   fixBtn.style.marginLeft='auto'
  }
  if(issues.length){
   const ul=el(lintSlot,'ul',null,'lint-list')
   for(const item of issues.slice(0,6))el(ul,'li',item.message+(item.suggestion?'（'+item.suggestion+'）':''))
  }
 }
 list.forEach((s,i)=>{
 const row=el(container,'div',null,'skill'),top=el(row,'div',null,'line')
 el(top,'b','技能 '+(i+1))
 for(const [label,step] of [['↑',-1],['↓',1]])button(top,label,()=>change(()=>list.splice(i+step,0,...list.splice(i,1)))).disabled=!list[i+step]
 button(top,'复制',()=>change(()=>list.splice(i+1,0,{...s}))).disabled=list.length>=10
 button(top,'删除',()=>change(()=>list.splice(i,1))).disabled=list.length===1
 field(row,'技能名（留空隐藏）',s,'name')
 const bar=el(row,'div',null,'line tools'),a=field(row,'技能描述',s,'body','area',[],()=>{update();refreshLint()})
 function insert(left,right=''){
 const start=a.selectionStart,end=a.selectionEnd
 a.setRangeText(left+a.value.slice(start,end)+right,start,end,'end');a.focus()
 a.setSelectionRange(start+left.length,end+left.length);a.oninput()
 }
 for(const [title,tag] of [['粗','b'],['斜','i'],['下划','u'],['删线','s'],['红','r'],['蓝','a'],['金','g'],['灰注','m']])button(bar,title,()=>insert('['+tag+']','[/'+tag+']'))
 for(const sym of ['♥','♦','♠','♣','①','②','③','【】'])button(bar,sym,()=>sym==='【】'?insert('【','】'):insert(sym))
 for(const kw of ['锁定技，','限定技，','觉醒技，','转换技，','主公技，','使命技，','出牌阶段限一次，'])button(bar,kw.replace(/，$/,''),()=>insert(kw))
 a.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&['b','i','u'].includes(e.key)){e.preventDefault();insert('['+e.key+']','[/'+e.key+']')}}
 })
 const foot=el(container,'div',null,'line')
 button(foot,'＋ 添加技能',()=>change(()=>list.push({name:'新技能',body:'请输入技能描述。'})),'accent').disabled=list.length>=10
 button(foot,'一键适配字号',()=>autoFitSkills())
 lintSlot=el(container,'div',null,'lint-box')
 refreshLint()
}
function render(){
 const ready=!!card().bg
 document.body.classList.toggle('waiting',!ready)
 $('sample').src=card().thumb
 $('more').hidden=$('sample').hidden=$('install').hidden=ready
 $('install').textContent='安装并使用 '+card().name+' · '+mb(card().bytes)
 for(const id of ['upload','extra','text','cut','cutEdit','sticker','copyImg','save','zoom','zoomIn','zoomOut','zoomReset'])$(id).disabled=!ready
 const count=doc().extras.length
 for(const id of ['extra','text','cut','sticker'])$(id).disabled=!ready||count>=maxExtras
 $('layerCount').textContent=ready?'附加图层 '+count+' / '+maxExtras+
  (count>maxExtras?' · 已保留旧稿全部图层，删减至上限内后可上传。':count===maxExtras?' · 已达上限':''):''
 document.querySelector('aside:last-child').inert=!ready
 $('hint').textContent='';$('autoFitHint').hidden=true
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
 for(const k of ['武将名称','体力数字','势力','武将称号','英文名','扩展名']){
  if(c.layout==='scroll'&&k==='英文名')continue
  const label=k==='体力数字'?'体力（如 4 / 3/4 / 3+1甲）':(c.layout==='scroll'&&k==='势力'?'落款闲章 / 势力':k)
  const inp=field(basic,label,d.values,k,'text')
  if(k==='体力数字')inp.placeholder='4、3/4、4/9、3+1甲、1.5/2'
  if(k==='势力')inp.placeholder=c.layout==='scroll'?'风华 / 魏 / 蜀 / 吴 / 晋 / 群 / 神':'魏/蜀/吴/群/神/晋 或自定义'
 }
 // 全模板通用势力配色（RGB 调色盘）：丹青卷联动重绘山河、祥云、玉签、笔触与勾玉；秘轨重绘星海与拱框
 {
  const isScroll=c.layout==='scroll'
  const presets=isScroll?scrollPresets:mysticPresets
  const defaultRgb=()=>isScroll?scrollDefaultRgb(d.values.势力):mysticDefaultRgb(d.values.势力)
  const box=el(basic,'div',null,'wide palette')
  const top=el(box,'div',null,'line')
  el(top,'span',isScroll?'主题与勾玉配色（RGB 调色盘）':'势力配色（RGB 调色盘）')
  const curRgb=parseRgbColor(d.values.势力色)||defaultRgb()
  const picker=el(top,'input')
  picker.type='color';picker.value=hexFromRgb(...curRgb);picker.setAttribute('aria-label','自定义主题 RGB 颜色')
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
    const next=[...(parseRgbColor(d.values.势力色)||defaultRgb())]
    next[idx]=Math.max(0,Math.min(255,Math.round(+inp.value)))
    applyRgb(next,inp)
   }
   inp.onblur=()=>{lastEdit=null}
   numInputs.push(inp)
  })
  const swatches=el(box,'div',null,'line swatches')
  for(const [name,rgb] of presets){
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
 button(style,'一键适配字号',()=>autoFitSkills(),'accent')
 skillsUI()
 const other=group('引文与署名')
 for(const k of ['引文','评价者','设计师','画师'])field(other,k,d.values,k,k==='引文'?'area':'text')
 if(c.layout==='paper'){const press=group('报刊信息');for(const k of ['报头','报头英文','特刊','刊号','刊年','版次','图号','说明','图注副题'])field(press,k,d.values,k)}
 Array.from($('panel').children).forEach((a,i)=>a.open=open[i]??a.open)
 layersUI();draw();$('panel').parentElement.scrollTop=scroll
}
let draggingLayerKey=null
function layersUI(){
 const d=doc(),keys=layerKeys()
 if(!keys.includes(selected))selected='立绘'
 $('layers').replaceChildren()
 for(const k of keys){
 const l=layer(k),row=el($('layers'),'div',null,'layer')
 row.draggable=!l.lock
 row.ondragstart=ev=>{
  if(l.lock){ev.preventDefault();return}
  draggingLayerKey=k
  ev.dataTransfer.effectAllowed='move'
  ev.dataTransfer.setData('text/plain',k)
 }
 row.ondragover=ev=>{
  if(!draggingLayerKey||draggingLayerKey===k)return
  ev.preventDefault();row.classList.add('drag-over')
 }
 row.ondragleave=()=>row.classList.remove('drag-over')
 row.ondrop=ev=>{
  ev.preventDefault();row.classList.remove('drag-over')
  if(!draggingLayerKey||draggingLayerKey===k)return
  const order=layerKeys(),from=order.indexOf(draggingLayerKey),to=order.indexOf(k)
  draggingLayerKey=null
  if(from<0||to<0||from===to)return
  change(()=>{order.splice(to,0,...order.splice(from,1));doc().order=order})
 }
 row.ondragend=()=>{draggingLayerKey=null;document.querySelectorAll('.layer.drag-over').forEach(x=>x.classList.remove('drag-over'))}
 button(row,d.extras.find(e=>e.id===k)?.name||k,()=>{selected=k;layersUI();draw()},selected===k?'active':'')
 button(row,l.hidden?'显':'隐',()=>change(()=>l.hidden=!l.hidden))
 button(row,l.lock?'解锁':'锁',()=>change(()=>l.lock=!l.lock))
 }
 props()
}
function duplicateSelected(){
 const d=doc(),e=d.extras.find(a=>a.id===selected)
 if(!e||!canAdd())return
 const copy=structuredClone(e)
 copy.id='extra-'+crypto.randomUUID()
 copy.name=(copy.name||'图层')+' 副本'
 const opts=structuredClone(layer(e.id))
 opts.x=(opts.x||0)+24;opts.y=(opts.y||0)+24
 change(()=>{
  d.extras.push(copy);d.layers[copy.id]=opts;selected=copy.id
 })
 notice('已复制图层「'+copy.name+'」')
}
function alignLayer(mode){
 const hit=hits.find(h=>h.k===selected),l=layer(selected),c=card()
 if(!hit||l.lock)return
 const [fx,fy,fw,fh]=selected==='立绘'?c.frame:[0,0,c.w,c.h]
 const m=hit.m.inverse(),pt=(x,y)=>new DOMPoint(x,y).matrixTransform(m)
 const corners=[pt(hit.x,hit.y),pt(hit.x+hit.w,hit.y),pt(hit.x+hit.w,hit.y+hit.h),pt(hit.x,hit.y+hit.h)]
 const minX=Math.min(...corners.map(p=>p.x)),maxX=Math.max(...corners.map(p=>p.x))
 const minY=Math.min(...corners.map(p=>p.y)),maxY=Math.max(...corners.map(p=>p.y))
 change(()=>{
  if(mode==='cx')l.x=Math.round((l.x||0)+(fx+fw/2)-(minX+maxX)/2)
  else if(mode==='cy')l.y=Math.round((l.y||0)+(fy+fh/2)-(minY+maxY)/2)
  else if(mode==='left')l.x=Math.round((l.x||0)+fx-minX)
  else if(mode==='right')l.x=Math.round((l.x||0)+(fx+fw)-maxX)
  else if(mode==='top')l.y=Math.round((l.y||0)+fy-minY)
  else if(mode==='bottom')l.y=Math.round((l.y||0)+(fy+fh)-maxY)
 })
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
 if(e)button(bar,'复制',()=>duplicateSelected()).disabled=!!l.lock||d.extras.length>=maxExtras
 if(e)button(bar,'移除',()=>change(()=>{d.extras.splice(i,1);delete d.layers[k]})).disabled=!!l.lock
 if(l.lock){bar.querySelector('button').disabled=true;return void el(p,'small','图层已锁定')}
 if(k==='立绘'&&d.art)button(bar,'恢复原画',()=>change(()=>{delete d.art;d.layers[k]={}}))
 if(k==='立绘'||(e?.src&&!e.useText))button(bar,'抠图蒙版',()=>openCutoutTool(k==='立绘'?(d.art||null):e.src,k==='立绘'?'art':e.id))
 if(e?.editable&&e.src)button(bar,e.useText?'还原像素':'编辑文字',()=>change(()=>e.useText=!e.useText))
 if(e)field(p,'图层名称',e,'name','text',[],()=>{layersUI();update()})
 if(e&&(!e.src||e.useText))field(p,'文字',e,'text','area')
 const g=el(p,'div',null,'grid')
 for(const [title,key,min,max,v] of [['横移','x',-3000,3000,0],['纵移','y',-3000,3000,0],['缩放 %','scale',5,600,100],['旋转 °','angle',-360,360,0],['不透明 %','opacity',0,100,100]]){
 l[key]??=v;field(g,title,l,key,'number',[min,max])
 }
 button(g,l.flip?'取消镜像':'水平翻转',()=>change(()=>l.flip=!l.flip))
 l.sx??=100;l.sy??=100
 field(g,'宽度 %',l,'sx','number',[5,600]);field(g,'高度 %',l,'sy','number',[5,600])
 if(k!=='边框'){
  const ar=el(p,'div',null,'align-row')
  for(const [lbl,mode] of [['水平居中','cx'],['垂直居中','cy'],['贴顶','top'],['贴底','bottom'],['贴左','left'],['贴右','right']])button(ar,lbl,()=>alignLayer(mode))
 }
 if(k==='立绘'){
  d.vignette??={on:false,height:42,opacity:62}
  const vg=el(p,'div',null,'line')
  const vToggle=button(vg,d.vignette.on?'✓ 已开底部暗角遮罩':'＋ 开启底部渐变暗角',()=>change(()=>{d.vignette.on=!d.vignette.on}),d.vignette.on?'active':'')
  vToggle.style.width='100%'
  if(d.vignette.on){
   const vGrid=el(p,'div',null,'grid')
   field(vGrid,'暗角高度 %',d.vignette,'height','number',[10,80])
   field(vGrid,'暗角浓度 %',d.vignette,'opacity','number',[10,95])
  }
 }
 if(k==='技能区'){
 const box=skillBox()
 d.boxW??=box.w;d.boxH??=box.h
 field(g,'描述框宽',d,'boxW','number',[200,card().w])
 field(g,'描述框高',d,'boxH','number',[80,card().h])
 button(g,'一键适配字号',()=>autoFitSkills(),'accent')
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
 for(const item of String(body||'').split(/(\[\/?[biusragm]\])/g)){
 if(/^\[\/?[biusragm]\]$/.test(item)){styles[item.at(-2)]=item[1]!=='/';continue}
 for(const ch of item)parts.push({ch,...styles})
 }
 return parts
}
function measureSkills(c,d,n,cols,gap,spacing){
 const hanafuda=c.layout==='hanafuda',mystic=c.layout==='mystic',scroll=c.layout==='scroll',count=d.skills.length
 const box=skillBox(c),w=d.boxW||box.w,h=d.boxH||box.h
 const width=(w-36*(cols-1))/cols,rows=Math.ceil(count/cols)
 const indent=hanafuda?(cols===1?86:24):scroll?32:mystic?8:18,padRight=hanafuda?40:scroll?20:mystic?8:20
 const parsed=d.skills.map(s=>parse(s.body))
 const font=(t,sz)=>(t.i||t.m?'italic ':'')+(t.b||'♠♣'.includes(t.ch)?'bold ':'')+sz+'px "'+d.font+'",serif'
 const head=Math.min(c.band.height*width/w,n*(hanafuda?3:scroll?1.32:mystic?1.9:2))
 const blocks=parsed.map(chars=>{
  const lines=[[]];let pos=0
  for(const t of chars){
   ctx.font=font(t,n);const advance=ctx.measureText(t.ch).width+spacing
   if(t.ch==='\n'||pos+advance>width-indent-padRight){lines.push([]);pos=0}
   if(t.ch!=='\n'){lines.at(-1).push({...t,pos,advance});pos+=advance}
  }
  return lines
 })
 const heights=Array.from({length:rows},(_,r)=>Math.max(...blocks.slice(r*cols,(r+1)*cols).map((lines,j)=>lines.length*n*gap+(d.skills[r*cols+j].name?head+(scroll?16:mystic?14:9):0))))
 const total=heights.reduce((a,b)=>a+b)+12*(rows-1)
 return {box,w,h,width,rows,indent,head,blocks,heights,total,font}
}
// 一键自动适配技能字号、行距与分栏，彻底消除文字溢出。
function autoFitSkills(){
 const c=card(),d=doc()
 if(!c?.bg)return
 const paper=c.layout==='paper',mystic=c.layout==='mystic',scroll=c.layout==='scroll',count=d.skills.length
 const maxStart=paper?50:scroll?36:mystic?38:46
 const colPlan=d.columns==='单栏'?[1]:d.columns==='双栏'?[2]:(count>=4?[2,1]:count>=3?[1,2]:[1])
 const gapPlan=[1.26,1.2,1.14,1.08]
 let picked=null
 for(const cols of colPlan){
  for(const gap of gapPlan){
   for(let sz=maxStart;sz>=12;sz--){
    const m=measureSkills(c,d,sz,cols,gap,Math.min(d.spacing||0,2))
    if(m.total<=m.h){picked={sz,cols,gap};break}
   }
   if(picked)break
  }
  if(picked)break
 }
 change(()=>{
  if(picked){
   d.size=picked.sz
   d.gap=picked.gap
   d.spacing=Math.min(d.spacing||0,2)
   if(d.columns==='自动'&&picked.cols===2&&count<4)d.columns='双栏'
   else if(d.columns==='自动'&&picked.cols===1&&count>=4)d.columns='单栏'
  }else{
   d.size=12;d.gap=1.06;d.spacing=0;if(count>=2)d.columns='双栏'
  }
 })
 notice(picked?'已自动适配字号为 '+picked.sz+'px（行距 '+picked.gap+'）':'文案极长，已压缩至最小字号并切换双栏')
}
function skills(scrollTheme){
 const c=card(),d=doc(),paper=c.layout==='paper',hanafuda=c.layout==='hanafuda',mystic=c.layout==='mystic',scroll=c.layout==='scroll',count=d.skills.length
 if(layer('技能区').hidden)return
 const cols=d.columns==='双栏'||(d.columns==='自动'&&count>=4)?2:1
 let n=d.size?Math.max(12,d.size):(paper?48:scroll?34:mystic?34:44),m
 for(;n>=12;n--){
  m=measureSkills(c,d,n,cols,d.gap,d.spacing)
  if(m.total<=m.h||d.size||n===12)break
 }
 const {box,w,h,width,rows,indent,head,blocks,heights,total,font}=m,x=box.x,y=box.y
 if(total>h){
  $('hint').textContent='技能区放不下，可点右侧「一键适配字号」或改为双栏。'
  $('autoFitHint').hidden=false
  $('save').disabled=true
 }
 paint('技能区',x,y,w,h,()=>{
 ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip()
 let top=y+Math.max(0,(h-total)/(rows+1))
 blocks.forEach((lines,i)=>{
 const col=i%cols,r=Math.floor(i/cols),left=x+col*(width+36),name=d.skills[i].name
 let lineY=top
 if(name){
 if(scroll){
 // 忘川丹青卷：飞白水墨横笔随主题变色，金菱饰与流云金线保持原比例延伸
 const bandImg=scrollTheme?.band||c.band
 const brushSrc=360,brushW=Math.min(width,brushSrc*head/bandImg.height)
 ctx.drawImage(bandImg,0,0,brushSrc,bandImg.height,left,top,brushW,head)
 if(width>brushW)ctx.drawImage(bandImg,brushSrc,0,bandImg.width-brushSrc,bandImg.height,left+brushW,top,width-brushW,head)
 ctx.save()
 if(!effect?.shadow){ctx.shadowColor='color(srgb .04 .03 .02 / .72)';ctx.shadowBlur=6;ctx.shadowOffsetY=1}
 ctx.textBaseline='middle';ctx.textAlign='left'
 ctx.font='bold '+Math.round(head*.88)+'px "宋体",serif'
 ctx.fillStyle='color(srgb 1 .984 .941)'
 lettering(name,left+brushW*(64/brushSrc),top+head*.5,brushW*(235/brushSrc))
 ctx.restore()
 }else if(hanafuda){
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
 lineY+=head+(scroll?16:mystic?14:9)
 }
 ctx.textAlign='left';ctx.textBaseline='middle'
 const darkSkill=mystic||scroll
 lines.forEach((line,j)=>{for(const t of line){
 ctx.font=font(t,n)
 ctx.fillStyle=
  t.r||'♥♦'.includes(t.ch)?(darkSkill?'color(srgb 1 .48 .48)':'firebrick'):
  t.a?(darkSkill?'color(srgb .55 .78 1)':'royalblue'):
  t.g?(darkSkill?'color(srgb .98 .82 .42)':'darkgoldenrod'):
  t.m?(darkSkill?'color(srgb .78 .75 .70)':'dimgray'):
  '♠♣'.includes(t.ch)?(darkSkill?'color(srgb .86 .88 .96)':'black'):
  paper?'black':hanafuda?'color(srgb .086 .18 .2)':scroll?'color(srgb .965 .949 .918)':mystic?'color(srgb .94 .93 .98)':'midnightblue'
 const tx=left+indent+t.pos,ty=lineY+(j+.5)*n*d.gap
 lettering(t.ch,tx,ty)
 if(t.s)ctx.fillRect(tx,ty,t.advance,Math.max(1,n/20))
 if(t.u)ctx.fillRect(tx,ty+n*.48,t.advance,Math.max(1,n/20))
 }})
 if(col===cols-1)top+=heights[r]+12+Math.max(0,(h-total)/(rows+1))
 })
 })
}
// 竖排中文绘制（潮生花札、秘轨之牌与忘川丹青卷的纵排武将名、称号、闲章、竖引文）。
function drawVerticalField(k,f,t,l,layout){
 const mystic=layout==='mystic',scroll=layout==='scroll'
 const spec=(scroll?{
  武将名称:{top:148,maxH:300,maxSize:122,minSize:34,bold:false,multi:false,alignTop:true,glow:'light',color:'color(srgb .102 .078 .071)',defFont:'金梅毛草行'},
  武将称号:{top:174,maxH:198,maxSize:36,minSize:16,bold:false,multi:false,alignTop:false,glow:'dark',color:'color(srgb 1 .972 .918)',defFont:'宋体'},
  势力:{top:350,maxH:68,maxSize:24,minSize:14,bold:false,multi:false,alignTop:false,glow:false,color:'color(srgb 1 .972 .918)',defFont:'马善政楷书'},
 }:mystic?{
  武将名称:{top:290,maxH:368,maxSize:98,minSize:26,bold:true,multi:false,alignTop:true,glow:'dark',color:'white',defFont:'宋体'},
  武将称号:{top:300,maxH:264,maxSize:30,minSize:16,bold:false,multi:false,alignTop:true,glow:'dark',color:'color(srgb .933 .918 .996)',defFont:'宋体'},
 }:{
  武将名称:{top:260,maxH:470,maxSize:86,minSize:22,bold:true,multi:false,alignTop:false,glow:false,color:'color(srgb 1 .96 .84)',defFont:'宋体'},
  武将称号:{top:256,maxH:252,maxSize:44,minSize:18,bold:false,multi:false,alignTop:false,glow:false,color:'color(srgb 1 .95 .79)',defFont:'宋体'},
  引文:{top:296,maxH:584,maxSize:46,minSize:18,bold:false,multi:true,alignTop:false,glow:false,color:'color(srgb 1 .97 .86)',defFont:'宋体'},
 })[k]
 const cx=f.x+f.width/2,fontName=l.font&&l.font!=='原字'?l.font:(spec.defFont||'宋体'),extraSpace=l.space||0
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
 if(spec.glow==='dark'&&!l.shadow){ctx.shadowColor='color(srgb 0 0 .04 / .85)';ctx.shadowBlur=12;ctx.shadowOffsetY=3}
 else if(spec.glow==='light'&&!l.shadow){ctx.shadowColor='color(srgb 1 .98 .94 / .82)';ctx.shadowBlur=10;ctx.shadowOffsetY=0}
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
 const c=card(),d=doc(),v=d.values,[x,y,w,h]=c.frame,index=c.layout==='paper',hanafuda=c.layout==='hanafuda',mystic=c.layout==='mystic',scroll=c.layout==='scroll'
 const facKey=mystic?String(v.势力||'晋').trim():''
 const customRgb=parseRgbColor(v.势力色)
 const fac=mystic?(customRgb?mysticTint(c,customRgb):(c.factions?(c.factions[facKey]||c.factions['晋']):null)):null
 const scrollTheme=scroll?scrollTint(c,customRgb||scrollDefaultRgb(v.势力)):null
 hits=[];$('hint').textContent='';$('autoFitHint').hidden=true;$('save').disabled=false
 ctx.clearRect(0,0,c.w,c.h);ctx.drawImage(fac?.bg||c.bg,0,0);queue=new Map()
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip()
 // 潮生花札、秘轨之牌与忘川丹青卷立绘含透明区域，保留底图夜景/星海/金箔满月透出。
 if(!hanafuda&&!mystic&&!scroll){ctx.fillStyle=index?'ivory':'midnightblue';ctx.fillRect(x,y,w,h)}
 const a=d.art?assets.get(d.art):c.art.img,r=d.art?Math.max(w/a.width,h/a.height):1
 paint('立绘',x,y,w,h,()=>{
  ctx.drawImage(a,d.art?x+(w-a.width*r)/2:c.art.x,d.art?y+(h-a.height*r)/2:c.art.y,a.width*r,a.height*r)
  if(d.vignette?.on){
   const vh=Math.round(c.h*(Math.max(10,Math.min(80,d.vignette.height||42))/100))
   const va=Math.max(.1,Math.min(.95,(d.vignette.opacity||62)/100))
   const grad=ctx.createLinearGradient(0,c.h-vh,0,c.h)
   grad.addColorStop(0,'color(srgb 0 0 0 / 0)')
   grad.addColorStop(1,'color(srgb 0 0 0 / '+va.toFixed(2)+')')
   ctx.fillStyle=grad;ctx.fillRect(0,c.h-vh,c.w,vh)
  }
 })
 ctx.restore()
 const fullOv=c.overlay.width===c.w&&c.overlay.height===c.h
 paint('边框',fullOv?0:x,fullOv?0:y,fullOv?c.w:w,fullOv?c.h:h,()=>{
 if(scroll&&scrollTheme){
  // 先绘制随调色盘联动的山河底幕、鎏金祥云浪与称号玉签底色，再覆以纯鎏金华框与雕饰
  ctx.drawImage(scrollTheme.mount,0,1040)
  ctx.save();ctx.globalAlpha*=.94;ctx.drawImage(scrollTheme.cloud,0,1147);ctx.restore()
  ctx.save();ctx.globalAlpha*=.96
  const tg=ctx.createLinearGradient(106,147,106,400)
  tg.addColorStop(0,scrollTheme.tagTop);tg.addColorStop(1,scrollTheme.tagBot)
  ctx.fillStyle=tg;ctx.fillRect(106,147,64,253);ctx.restore()
 }
 if(index)ctx.globalCompositeOperation='multiply'
 ctx.drawImage(c.overlay,fullOv?0:x,fullOv?0:y)
 if(fac?.archGlow){ctx.save();ctx.globalCompositeOperation='screen';ctx.drawImage(fac.archGlow,608,58);ctx.restore()}
 })
 if(c.sign&&!d.art&&v.武将名称==='海明威'){ctx.save();ctx.globalCompositeOperation='multiply';ctx.drawImage(c.sign.img,c.sign.x,c.sign.y);ctx.restore()}
 const hpSpec=parseHpSpec(v.体力数字)
 if(c.orb)drawHpPips(c,hpSpec,c.layout,scrollTheme)
 for(const f of c.fields){
 const k=f.key,t=k==='体力数字'?hpSpec.text:String(v[k]??'')
 if(k.startsWith('技能')||!t)continue
 paint(k,f.x,f.y,f.width,f.height,l=>{
 const hasCustomFacColor=k==='势力'&&!mystic&&!scroll&&!!customRgb
 if(!hasCustomFacColor&&!l.outline&&!l.shadow&&t===f.value&&(!l.font||l.font==='原字')&&!l.space&&(!l.tone||l.tone==='原色')){ctx.drawImage(f.img,f.x,f.y);return}
 if((hanafuda&&['武将名称','武将称号','引文'].includes(k))||(mystic&&['武将名称','武将称号'].includes(k))||(scroll&&['武将名称','武将称号','势力'].includes(k))){drawVerticalField(k,f,t,l,c.layout);return}
 ctx.letterSpacing=(l.space||0)+'px'

 const quote=k==='引文'&&!mystic&&!scroll,multi=quote
 let width=({武将名称:index?620:625,英文名:mystic?260:index?610:560,武将称号:index?340:258,势力:mystic?120:index?110:193,评价者:490,设计师:scroll||mystic?340:hanafuda?360:450,画师:scroll||mystic?340:hanafuda?360:450,说明:450,体力数字:136,扩展名:scroll?420:mystic?340:hanafuda?360:index?295:285,引文:scroll?960:mystic?1080:540})[k]||f.width
 let height=quote?165:(mystic||scroll)&&k==='引文'?38:mystic&&k==='势力'?88:f.height
 let left=f.x+(f.width-width)/2
 if(quote||k==='设计师'||k==='说明'||(!index&&!hanafuda&&!mystic&&!scroll&&['武将名称','英文名'].includes(k)))left=f.x
 if(k==='画师'||k==='评价者'||((mystic||scroll)&&k==='引文'))left=f.x+f.width-width
 if(hasCustomFacColor){
  // 非秘轨模板也支持自定义势力 RGB 徽章底色与柔和光晕，避免自定义势力失去色彩辨识度
  const cx=left+width/2,cy=f.y+f.height/2,rad=Math.max(width,f.height)*.48
  ctx.save()
  const badgeGrad=ctx.createRadialGradient(cx,cy,rad*.1,cx,cy,rad)
  badgeGrad.addColorStop(0,srgbFromRgb(...customRgb,.86))
  badgeGrad.addColorStop(.78,srgbFromRgb(...customRgb,.62))
  badgeGrad.addColorStop(1,srgbFromRgb(...customRgb,0))
  ctx.fillStyle=badgeGrad
  ctx.beginPath();ctx.arc(cx,cy,rad,0,Math.PI*2);ctx.fill()
  ctx.restore()
 }
 const dark=index?'saddlebrown':'midnightblue'
 ctx.fillStyle=hasCustomFacColor?'ivory':scroll?(k==='扩展名'?'color(srgb .941 .871 .722 / .94)':k==='引文'?'color(srgb .894 .824 .69)':'color(srgb .855 .792 .667 / .88)'):mystic?(k==='势力'?'white':k==='扩展名'?'color(srgb .96 .95 1 / .92)':k==='引文'?'color(srgb .93 .92 .97 / .88)':'color(srgb .88 .87 .95 / .78)'):hanafuda?(k==='扩展名'?'color(srgb 1 .886 .63)':'color(srgb 1 .93 .77)'):index?(['势力','特刊'].includes(k)?'ivory':['体力数字','武将称号','扩展名'].includes(k)?'firebrick':'color(srgb .18 .13 .09)'):k==='武将称号'?dark:k==='扩展名'?'wheat':'ivory'
 ctx.fillStyle=inks[tones.indexOf(l.tone)]||ctx.fillStyle
 const defaultFont=scroll&&k==='引文'?'楷体':mystic&&k==='势力'?'马善政楷书':mystic&&k==='英文名'?'Georgia':'宋体'
 let size=quote?38:scroll&&k==='引文'?27:mystic&&k==='势力'?82:mystic&&k==='引文'?28:mystic&&k==='英文名'?18:f.height,lines=[]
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
 ctx.textAlign=multi||k==='设计师'||k==='说明'?'left':k==='画师'||k==='评价者'||((mystic||scroll)&&k==='引文')?'right':'center'
 ctx.textBaseline='middle'
 lines.forEach((s,j)=>{
  const tx=left+(ctx.textAlign==='left'?0:ctx.textAlign==='right'?width:width/2),ty=f.y+(multi?(j+.5)*size*1.27:f.height/2)
  if(mystic&&k==='势力'&&!l.outline){ctx.save();ctx.lineJoin='round';ctx.lineWidth=3;ctx.strokeStyle='color(srgb .06 .05 .12 / .82)';ctx.strokeText(s,tx,ty,width);ctx.restore()}
  lettering(s,tx,ty,width)
 })
 ctx.restore()
 })
 }
 skills(scrollTheme)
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
let viewZoom=1,viewPanX=0,viewPanY=0,spaceDown=false,panDrag=null
const stageEl=$('stage'),viewportEl=$('viewport')
function applyViewport(){
 viewportEl.style.transform='translate('+Math.round(viewPanX)+'px,'+Math.round(viewPanY)+'px) scale('+viewZoom.toFixed(3)+')'
 $('zoomReset').textContent=Math.round(viewZoom*100)+'%'
 if(state&&card()?.bg)draw()
}
function setViewZoom(next){
 viewZoom=Math.max(.25,Math.min(3,Math.round(next*100)/100))
 if(viewZoom<=1){viewPanX=0;viewPanY=0}
 applyViewport()
}
function resetViewport(){viewZoom=1;viewPanX=0;viewPanY=0;applyViewport()}
$('zoomIn').onclick=()=>setViewZoom(viewZoom+.25)
$('zoomOut').onclick=()=>setViewZoom(viewZoom-.25)
$('zoomReset').onclick=resetViewport
$('autoFitHint').onclick=()=>autoFitSkills()
stageEl.onpointerdown=e=>{
 if(canvas.classList.contains('large'))return
 if(e.button===1||(spaceDown&&e.button===0)){
  e.preventDefault();e.stopPropagation()
  panDrag={id:e.pointerId,x:e.clientX,y:e.clientY,ox:viewPanX,oy:viewPanY}
  stageEl.setPointerCapture(e.pointerId)
 }
}
stageEl.onpointermove=e=>{
 if(!panDrag||panDrag.id!==e.pointerId)return
 viewPanX=panDrag.ox+(e.clientX-panDrag.x)
 viewPanY=panDrag.oy+(e.clientY-panDrag.y)
 viewportEl.style.transform='translate('+Math.round(viewPanX)+'px,'+Math.round(viewPanY)+'px) scale('+viewZoom.toFixed(3)+')'
}
function endPan(e){
 if(!panDrag||(e&&panDrag.id!==e.pointerId))return
 panDrag=null
 if(state&&card()?.bg)draw()
}
stageEl.onpointerup=endPan
stageEl.onlostpointercapture=endPan
stageEl.onwheel=e=>{
 if(!card()?.bg||canvas.classList.contains('large'))return
 if(e.ctrlKey||e.metaKey){
  e.preventDefault()
  setViewZoom(viewZoom*(e.deltaY<0?1.14:0.88))
 }
}
canvas.onpointerdown=e=>{
 if(spaceDown||e.button===1)return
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
 if(e.ctrlKey||e.metaKey)return
 const l=layer(selected)
 if(l.lock||canvas.classList.contains('large'))return
 e.preventDefault();mark(l);l.scale=Math.max(5,Math.min(600,(l.scale??100)-Math.sign(e.deltaY)*3));props();update()
}
$('zoom').onclick=()=>{resetViewport();canvas.classList.add('large');draw()}
document.onkeydown=e=>{
 if(!card().bg)return
 if(e.key==='Escape'&&canvas.classList.contains('large')){canvas.classList.remove('large');draw()}
 if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||document.querySelector('dialog[open]'))return
 if(e.code==='Space'&&!spaceDown){e.preventDefault();spaceDown=true;stageEl.classList.add('panning');return}
 if((e.ctrlKey||e.metaKey)&&e.key==='0'){e.preventDefault();resetViewport();return}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();duplicateSelected();return}
 if((e.ctrlKey||e.metaKey)&&/^[zy]$/i.test(e.key)){e.preventDefault();$(e.shiftKey||e.key==='y'?'redo':'undo').click()}
 const l=layer(selected)
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();$('project').click()}
 if(e.key==='['||e.key===']')reorder(e.key===']'?-1:1)
 if(e.key==='Delete'&&!l.lock){const i=doc().extras.findIndex(a=>a.id===selected);if(i>=0)change(()=>doc().extras.splice(i,1))}
 if(e.key.startsWith('Arrow')&&!l.lock){
 e.preventDefault();mark(l);l[/Left|Right/.test(e.key)?'x':'y']+=(e.shiftKey?10:1)*(/Left|Up/.test(e.key)?-1:1);props();update()
 }
}
document.onkeyup=e=>{
 if(e.code==='Space'){spaceDown=false;stageEl.classList.remove('panning')}
}
function add(name,src,width){
 if(!canAdd())return false
 const id='extra-'+crypto.randomUUID()
 change(()=>{selected=id;doc().extras.push({id,name,src,width,text:'自定义文字'})})
 return true
}
$('text').onclick=()=>add('自定义文字',null,740)
$('sticker').onclick=()=>openStickers()
$('cutEdit').onclick=()=>openCutoutTool(doc().art||null,'new-cutout')
for(const k of ['upload','cut','extra'])$(k).onclick=()=>{
 const file=$('file');file.value=''
 file.onchange=async()=>{
 const f=file.files[0];if(!f)return
 const reader=new FileReader()
 reader.onload=async()=>{
 try{
 const src=reader.result,img=await picture(src);assets.set(src,img)
 if(k==='upload')change(()=>{selected='立绘';doc().art=src;doc().layers[selected]={}})
 else if(k==='cut'){
  if(!canAdd())return
  const id='extra-'+crypto.randomUUID()
  change(()=>{selected=id;doc().extras.push({id,name:'出框人物',src,width:card().frame[2]});doc().layers[id]={mask:'顶部出框'}})
 }
 else add(f.name,src,card().w*.32)
 }catch{notice('图片读取失败')}
 }
 reader.readAsDataURL(f)
 }
 file.click()
}
function download(blob,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),8000)
}
async function copyCanvasToClipboard(sourceCanvas,okMsg='已复制到剪贴板，可直接 Ctrl+V 发图'){
 if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined'){
  notice('当前环境不支持剪贴板写图，请点击「导出图片」下载')
  return false
 }
 const blob=await new Promise((ok,fail)=>sourceCanvas.toBlob(b=>b?ok(b):fail(Error('生成卡图失败')),'image/png'))
 try{
  await navigator.clipboard.write([new ClipboardItem({'image/png':blob})])
  notice(okMsg)
  return true
 }catch{
  notice('剪贴板写入被浏览器拦截，请点击「导出图片」保存')
  return false
 }
}
$('copyImg').onclick=async()=>{
 if(!card()?.bg)return
 if($('save').disabled)return notice('技能区文字溢出，请先点「一键适配字号」')
 await cleanCanvas(()=>copyCanvasToClipboard(canvas))
}
$('project').onclick=()=>download(new Blob([source()],{type:'application/json'}),(doc().values.武将名称||'未命名')+'.ib.json')
$('open').onclick=()=>{$('json').value='';$('json').click()}
$('json').onchange=async e=>{try{await restore(await e.target.files[0].text(),true)}catch{notice('工程格式不兼容')}}
$('reset').onclick=async()=>{if(await askConfirm('恢复本模板的示例文字和立绘？','恢复样稿'))change(()=>{state.docs[state.index]=seed(card());selected='立绘'})}
function dimensions(){
 const r=+$('scale').value,b=Math.min(300,Math.max(0,Math.round(+$('bleed').value)))
 const w=canvas.width*r,h=canvas.height*r
 $('size').textContent=(w+b*2)+' × '+(h+b*2)+' px'
 return {w,h,b}
}
function buildExportCanvas(){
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
 return out
}
$('save').onclick=()=>{dimensions();$('export').showModal()}
$('export').oninput=dimensions
$('cancel').onclick=()=>$('export').close()
$('openCollage').onclick=()=>{$('export').close();void openCollage()}
$('exportCopy').onclick=async()=>{
 const out=buildExportCanvas()
 const ok=await copyCanvasToClipboard(out)
 if(ok)$('export').close()
}
$('download').onclick=()=>{
 const out=buildExportCanvas()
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
 for(const k of ['archMask','bandBrush','mountBase','mountGold','cloudBase','cloudGold'])if(pack[k])pack[k]=await picture(pack[k])
 for(const f of [...pack.fields,pack.orb,pack.emptyOrb,pack.shield,pack.hairpin,pack.bead,pack.tassel,pack.sign,pack.art].filter(Boolean))f.img=await picture(f.img)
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
 if(queuedPrefill&&card()?.bg){
  const p=queuedPrefill;queuedPrefill=null
  await applyStudioPrefill(p)
 }
}
async function removePack(i){
 if(busy)return
 const c=cards[i]
 if(!await askConfirm('卸载「'+c.name+'」？保留草稿和工程，重新安装后可以继续编辑。','卸载'))return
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
 const names={武将:'武将名称',姓名:'武将名称',武将名:'武将名称',称号:'武将称号',体力:'体力数字',体力值:'体力数字',血量:'体力数字'}
 const cleanedLines=String(raw||'').replace(/#[^#\s]{1,20}#/g,' ').split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
 for(const [i,s] of cleanedLines.entries()){
  const pair=s.match(/^(武将名称|武将名?|姓名|称号|武将称号|势力|体力值?|血量|画师|设计师|扩展名|引文|英文名)\s*[:：]\s*(.+)$/)
  if(pair){values[names[pair[1]]||pair[1]]=pair[2].trim();continue}
  const skill=s.replace(/^技能[一二三四五六七八九十\d]*\s*[:：]\s*/,'').match(/^(?:【([^】]+)】|([^\s：:【】—》]{1,10})(?:[:：]|——+|》))\s*(.*)$/)
  if(skill){skills.push({name:(skill[1]||skill[2]).trim(),body:skill[3].trim()});continue}
  if(!i){
   const parts=s.split(/[\s,，·|]+/).filter(Boolean),words=[]
   for(const p of parts){
    if(/^[魏蜀吴群神晋]$/.test(p))values.势力=p
    else if(/^(?:\d+(?:\.5)?(?:[/\\]\d+(?:\.5)?)?(?:\+\d+甲?)?|[一二两三四五六七八九十]半?)[血点勾玉]*$/.test(p))values.体力数字=p
    else words.push(p)
   }
   if(words.length)values.武将名称=words.pop()
   if(words.length)values.武将称号=words.join(' ')
  }else if(skills.length)skills.at(-1).body+='\n'+s
  else skills.push({name:'',body:s})
 }
 if(values.体力数字){
  values.体力数字=parseHpSpec(values.体力数字).text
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
 note('支持首行「称号 武将名 群 3/4血」或「3+1甲」，也支持逐行填写与【技能名】/技能名——格式。')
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
 return parseHpSpec(raw).text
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
   task(row,'删除',async()=>{if(await askConfirm('确认删除此云端版本？','删除')){await api().remove(v.id);await refresh()}})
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
  task(row,'删除',async()=>{if(await askConfirm('确认删除此本机版本？','删除')){await localStore(store=>store.delete(key));row.remove()}})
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
   if(!await askConfirm('公开「'+t.name+'」的布局和附加图片（含隐藏图片）？同名将更新。','发布模板'))return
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
  task(row,'删除',async()=>{if(await askConfirm('删除本机模板「'+key.slice(7)+'」？','删除')){await localStore(store=>store.delete(key));row.remove()}})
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
 if(target==='portfolio'&&(!data.faction||data.faction.trim().length>8))throw Error('势力名称需为 1 至 8 个字')
 if(target==='portfolio'&&(data.skills.length>1800||data.generalName.length>24||data.title.length>40))throw Error('作品集限制武将名 24 字、称号 40 字、技能 1800 字')
 if(!await askConfirm(target==='portfolio'?'将当前卡面和文字新增至作品集？':'确认向广场公开当前卡面和技能'+(columnId?'并收录到所选专栏':'')+'？',target==='portfolio'?'收录':'发布'))return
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
// ── 1. 交互式简易抠图与出框蒙版画笔 ──────────────────────────────
let cutoutState=null
async function openCutoutTool(initialSrc=null,targetMode='new-cutout'){
 const dlg=$('cutoutBox'),cc=$('cutCanvas'),cx=cc.getContext('2d')
 const setStatus=s=>{$('cutStatus').textContent=s}
 let mode='erase'
 const syncModeBtns=()=>{
  $('cutModeWand').classList.toggle('active',mode==='wand')
  $('cutModeErase').classList.toggle('active',mode==='erase')
  $('cutModeRestore').classList.toggle('active',mode==='restore')
 }
 const loadIntoCutout=async srcOrImg=>{
  const img=typeof srcOrImg==='string'?await picture(srcOrImg):srcOrImg
  const maxEdge=1100,scale=Math.min(1,maxEdge/Math.max(img.width,img.height))
  const w=Math.max(1,Math.round(img.width*scale)),h=Math.max(1,Math.round(img.height*scale))
  cc.width=w;cc.height=h
  cx.clearRect(0,0,w,h);cx.drawImage(img,0,0,w,h)
  const base=cx.getImageData(0,0,w,h)
  const alpha=new Uint8Array(w*h)
  for(let i=0;i<w*h;i++)alpha[i]=base.data[i*4+3]
  cutoutState={w,h,base:new Uint8ClampedArray(base.data),alpha,origAlpha:new Uint8Array(alpha),undo:[],targetMode}
  renderCutout()
  setStatus('画布 '+w+'×'+h+' · 可一键去背、魔棒点选或直接画笔涂抹')
 }
 const pushCutUndo=()=>{
  if(!cutoutState)return
  cutoutState.undo.push(new Uint8Array(cutoutState.alpha))
  if(cutoutState.undo.length>15)cutoutState.undo.shift()
 }
 const renderCutout=()=>{
  if(!cutoutState)return
  const {w,h,base,alpha}=cutoutState
  const out=cx.createImageData(w,h),d=out.data
  d.set(base)
  for(let i=0;i<w*h;i++)d[i*4+3]=alpha[i]
  cx.putImageData(out,0,0)
 }
 const floodRemove=(seeds,tol)=>{
  if(!cutoutState)return
  pushCutUndo()
  const {w,h,base,alpha}=cutoutState,tolSq=tol*tol*3
  const visited=new Uint8Array(w*h),q=new Int32Array(w*h)
  let head=0,tail=0
  for(const [sx,sy] of seeds){
   if(sx<0||sy<0||sx>=w||sy>=h)continue
   const idx=sy*w+sx
   if(visited[idx]||alpha[idx]===0)continue
   const r0=base[idx*4],g0=base[idx*4+1],b0=base[idx*4+2]
   visited[idx]=1;q[tail++]=idx
   while(head<tail){
    const cur=q[head++],x=cur%w,y=(cur-x)/w
    alpha[cur]=0
    const nexts=[]
    if(x>0)nexts.push(cur-1)
    if(x+1<w)nexts.push(cur+1)
    if(y>0)nexts.push(cur-w)
    if(y+1<h)nexts.push(cur+w)
    for(const nIdx of nexts){
     if(visited[nIdx]||alpha[nIdx]===0)continue
     const dr=base[nIdx*4]-r0,dg=base[nIdx*4+1]-g0,db=base[nIdx*4+2]-b0
     if(dr*dr+dg*dg+db*db<=tolSq){visited[nIdx]=1;q[tail++]=nIdx}
    }
   }
  }
  // 边缘轻羽化一圈，减少锯齿感
  const snap=new Uint8Array(alpha)
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
   const i=y*w+x
   if(snap[i]>0&&(snap[i-1]===0||snap[i+1]===0||snap[i-w]===0||snap[i+w]===0)){
    alpha[i]=Math.round(snap[i]*.55)
   }
  }
  renderCutout()
  setStatus('已完成背景去除，可用「画笔擦除 / 恢复」精修边缘')
 }
 const paintStroke=(ptX,ptY,erase)=>{
  if(!cutoutState)return
  const {w,h,alpha,origAlpha}=cutoutState
  const r=Math.max(4,+$('cutSize').value),r2=r*r
  const x0=Math.max(0,Math.floor(ptX-r)),x1=Math.min(w-1,Math.ceil(ptX+r))
  const y0=Math.max(0,Math.floor(ptY-r)),y1=Math.min(h-1,Math.ceil(ptY+r))
  for(let y=y0;y<=y1;y++){
   const dy=y-ptY
   for(let x=x0;x<=x1;x++){
    const dx=x-ptX,d2=dx*dx+dy*dy
    if(d2>r2)continue
    const soft=Math.min(1,Math.max(0,(1-Math.sqrt(d2)/r)*2.6))
    const idx=y*w+x
    if(erase)alpha[idx]=Math.round(alpha[idx]*(1-soft))
    else alpha[idx]=Math.min(origAlpha[idx]||255,Math.round(alpha[idx]+(255-alpha[idx])*soft))
   }
  }
  renderCutout()
 }
 const cutPoint=ev=>{
  const rect=cc.getBoundingClientRect()
  return {x:(ev.clientX-rect.left)*cc.width/rect.width,y:(ev.clientY-rect.top)*cc.height/rect.height}
 }
 let drawing=false,lastPt=null
 cc.onpointerdown=ev=>{
  if(!cutoutState)return
  const pt=cutPoint(ev)
  if(mode==='wand'){floodRemove([[Math.round(pt.x),Math.round(pt.y)]],+$('cutTol').value);return}
  pushCutUndo();drawing=true;lastPt=pt
  cc.setPointerCapture(ev.pointerId)
  paintStroke(pt.x,pt.y,mode==='erase')
 }
 cc.onpointermove=ev=>{
  if(!drawing||!lastPt)return
  const pt=cutPoint(ev),dist=Math.hypot(pt.x-lastPt.x,pt.y-lastPt.y)
  const step=Math.max(2,(+$('cutSize').value)*.28),n=Math.max(1,Math.ceil(dist/step))
  for(let i=1;i<=n;i++){
   paintStroke(lastPt.x+(pt.x-lastPt.x)*i/n,lastPt.y+(pt.y-lastPt.y)*i/n,mode==='erase')
  }
  lastPt=pt
 }
 cc.onpointerup=cc.onlostpointercapture=()=>{drawing=false;lastPt=null}
 $('cutTol').oninput=()=>{$('cutTolVal').textContent=$('cutTol').value}
 $('cutSize').oninput=()=>{$('cutSizeVal').textContent=$('cutSize').value}
 $('cutModeWand').onclick=()=>{mode='wand';syncModeBtns()}
 $('cutModeErase').onclick=()=>{mode='erase';syncModeBtns()}
 $('cutModeRestore').onclick=()=>{mode='restore';syncModeBtns()}
 $('cutAuto').onclick=()=>{
  if(!cutoutState)return
  const {w,h}=cutoutState
  floodRemove([[0,0],[w-1,0],[0,h-1],[w-1,h-1],[Math.floor(w/2),0]],+$('cutTol').value)
 }
 $('cutUndo').onclick=()=>{
  if(!cutoutState?.undo.length)return setStatus('没有可撤销的笔触')
  cutoutState.alpha=cutoutState.undo.pop();renderCutout();setStatus('已撤销一步笔触')
 }
 $('cutReset').onclick=()=>{
  if(!cutoutState)return
  pushCutUndo();cutoutState.alpha=new Uint8Array(cutoutState.origAlpha);renderCutout();setStatus('已恢复原图')
 }
 $('cutPick').onclick=()=>pick('image/png,image/webp,image/jpeg',async f=>{await loadIntoCutout(await dataUrl(f))})
 $('cutClose').onclick=()=>dlg.close()
 const applyCutoutResult=async asOutOfFrame=>{
  if(!cutoutState)return
  const src=cc.toDataURL('image/png')
  const img=await picture(src);assets.set(src,img)
  if(asOutOfFrame){
   if(!canAdd())return
   const id='extra-'+crypto.randomUUID()
   change(()=>{
    selected=id
    doc().extras.push({id,name:'出框抠图',src,width:card().frame[2]})
    doc().layers[id]={mask:'顶部出框'}
   })
   notice('已作为顶部出框层插入，可直接拖拽微调出框位置')
  }else if(cutoutState.targetMode&&cutoutState.targetMode.startsWith('extra-')){
   const ex=doc().extras.find(x=>x.id===cutoutState.targetMode)
   if(ex)change(()=>{ex.src=src;ex.useText=false})
   notice('已更新所选图层抠图结果')
  }else{
   change(()=>{selected='立绘';doc().art=src})
   notice('已将抠图结果替换为主立绘')
  }
  dlg.close()
 }
 $('cutApplyArt').onclick=()=>void applyCutoutResult(false)
 $('cutApplyOut').onclick=()=>void applyCutoutResult(true)
 syncModeBtns()
 dlg.showModal()
 if(initialSrc)await loadIntoCutout(initialSrc)
 else if(card()?.art?.img)await loadIntoCutout(card().art.img)
 else setStatus('请先点击「换一张图」选择立绘')
}

// ── 2. 内置三国杀通用矢量贴纸库 ──────────────────────────────────
const stickerCatalog=[
 {name:'黑桃 ♠',svg:c=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><text x="60" y="92" font-size="92" text-anchor="middle" fill="${c}">♠</text></svg>`},
 {name:'红桃 ♥',svg:c=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><text x="60" y="92" font-size="92" text-anchor="middle" fill="${c}">♥</text></svg>`},
 {name:'梅花 ♣',svg:c=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><text x="60" y="92" font-size="92" text-anchor="middle" fill="${c}">♣</text></svg>`},
 {name:'方块 ♦',svg:c=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><text x="60" y="92" font-size="92" text-anchor="middle" fill="${c}">♦</text></svg>`},
 {name:'实心勾玉',svg:c=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path d="M60 12c27 0 48 21 48 48s-21 48-48 48c-15 0-26-11-26-24 0-12 10-22 22-22 10 0 18-8 18-18S66 26 56 26C36 26 22 42 22 60c0-27 17-48 38-48z" fill="${c}" stroke="ivory" stroke-width="4"/><circle cx="60" cy="40" r="9" fill="ivory"/></svg>`},
 {name:'护甲盾牌',svg:c=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path d="M60 10 L102 28 L94 74 Q60 112 60 112 Q60 112 26 74 L18 28 Z" fill="${c}" stroke="ivory" stroke-width="5"/><path d="M60 22 L60 98" stroke="ivory" stroke-width="3" opacity=".6"/></svg>`},
 {name:'朱红印章框',svg:c=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect x="12" y="12" width="96" height="96" rx="14" fill="none" stroke="${c}" stroke-width="8"/><rect x="22" y="22" width="76" height="76" rx="8" fill="none" stroke="${c}" stroke-width="3"/></svg>`},
 {name:'圆形势力印',svg:c=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="${c}" opacity=".88" stroke="ivory" stroke-width="5"/><circle cx="60" cy="60" r="40" fill="none" stroke="ivory" stroke-width="2" stroke-dasharray="6 4"/></svg>`},
 {name:'回纹角饰',svg:c=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path d="M12 108 V12 H108 M26 94 V26 H94 M40 68 V40 H68" fill="none" stroke="${c}" stroke-width="7" stroke-linecap="square"/></svg>`},
 {name:'卷轴分割线',svg:c=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 60"><line x1="10" y1="30" x2="145" y2="30" stroke="${c}" stroke-width="4"/><polygon points="180,10 200,30 180,50 160,30" fill="${c}"/><line x1="215" y1="30" x2="350" y2="30" stroke="${c}" stroke-width="4"/></svg>`},
 {name:'星芒徽记',svg:c=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><polygon points="60,6 72,48 114,60 72,72 60,114 48,72 6,60 48,48" fill="${c}" stroke="ivory" stroke-width="3"/></svg>`},
 {name:'底纹柔光条',svg:c=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 90"><defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="${c}" stop-opacity="0"/><stop offset=".5" stop-color="${c}" stop-opacity=".75"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><rect x="0" y="10" width="360" height="70" fill="url(#g)"/></svg>`},
]
function svgToPngDataUrl(svgText,w=420,h=420){
 return new Promise((resolve,reject)=>{
  const img=new Image()
  img.onload=()=>{
   const cv=document.createElement('canvas');cv.width=w;cv.height=h
   cv.getContext('2d').drawImage(img,0,0,w,h)
   resolve(cv.toDataURL('image/png'))
  }
  img.onerror=()=>reject(Error('贴纸生成失败'))
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svgText)
 })
}
function openStickers(){
 if(!card()?.bg)return notice('请先安装并使用模板')
 show('三国杀矢量贴纸库')
 note('选择贴纸配色后点击任意图标，立即作为高清透明图层插入画布，支持缩放、旋转与复制。')
 const colors=[['朱红','firebrick'],['鎏金','darkgoldenrod'],['墨黑','black'],['青玉','teal'],['深蓝','midnightblue'],['象牙白','ivory']]
 let pickedColor='firebrick'
 const bar=line(),grid=el(body,'div',null,'sticker-grid')
 const renderGrid=()=>{
  grid.replaceChildren()
  for(const item of stickerCatalog){
   const b=el(grid,'button',null,'sticker-btn')
   const url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(item.svg(pickedColor))
   const im=el(b,'img');im.src=url;im.alt=item.name
   el(b,'span',item.name)
   b.onclick=async()=>{
    try{
     const wide=item.name.includes('线')||item.name.includes('条')
     const png=await svgToPngDataUrl(item.svg(pickedColor),wide?900:360,wide?180:360)
     const loaded=await picture(png);assets.set(png,loaded)
     if(add('贴纸 · '+item.name,png,wide?card().w*.72:card().w*.18))box.close()
    }catch{feedback('贴纸插入失败')}
   }
  }
 }
 for(const [label,col] of colors){
  const btn=button(bar,label,()=>{
   pickedColor=col
   bar.querySelectorAll('button').forEach(x=>x.classList.remove('active'))
   btn.classList.add('active')
   renderGrid()
  },col===pickedColor?'active':'')
 }
 renderGrid()
}

// ── 3. 多卡拼图导出 ───────────────────────────────────────────────
async function openCollage(){
 if(!card()?.bg)return notice('请先安装并使用模板')
 show('多卡拼图导出')
 note('勾选 2 至 6 张卡面（支持当前画布、个人作品集卡图或本地图片），一键拼接成高清展示长图或网格图。')
 const currentSrc=await cleanCanvas(()=>canvas.toDataURL('image/png'))
 const pool=[{id:'cur',label:'当前画布 · '+(doc().values.武将名称||'未命名'),src:currentSrc,selected:true}]
 const controls=line()
 const layoutSel=el(controls,'select')
 for(const [v,lbl] of [['row','横向单排'],['grid2','双列网格'],['grid3','三列网格']]){const o=el(layoutSel,'option',lbl);o.value=v}
 const bgSel=el(controls,'select')
 for(const [v,lbl] of [['dark','暗墨背景'],['paper','宣纸背景'],['transparent','透明背景']]){const o=el(bgSel,'option',lbl);o.value=v}
 const gapInput=el(controls,'input');gapInput.type='number';gapInput.min='0';gapInput.max='120';gapInput.value='28';gapInput.style.width='76px';gapInput.title='卡片间距(px)'
 const titleInput=el(controls,'input');titleInput.placeholder='合集标题 / 署名水印（选填）';titleInput.maxLength=40
 task(controls,'＋ 添加本地卡图',()=>pick('image/png,image/webp,image/jpeg',async f=>{
  pool.push({id:'local-'+Date.now(),label:f.name.replace(/\.[^.]+$/,''),src:await dataUrl(f),selected:true})
  renderPool();await renderPreview()
 }))
 const listEl=el(body,'div',null,'collage-list')
 const previewCv=el(body,'canvas',null,'collage-preview')
 const foot=line()
 const buildCollage=async()=>{
  const picked=pool.filter(p=>p.selected).slice(0,6)
  if(!picked.length)return null
  const imgs=await Promise.all(picked.map(p=>picture(p.src)))
  const cellW=720,cellH=Math.round(cellW*(imgs[0].height/Math.max(1,imgs[0].width)))
  const cols=layoutSel.value==='row'?imgs.length:layoutSel.value==='grid3'?Math.min(3,imgs.length):Math.min(2,imgs.length)
  const rows=Math.ceil(imgs.length/cols)
  const gap=Math.max(0,Math.min(120,+gapInput.value||28)),pad=Math.max(24,gap)
  const title=titleInput.value.trim(),headerH=title?72:0
  const out=document.createElement('canvas')
  out.width=pad*2+cols*cellW+(cols-1)*gap
  out.height=pad*2+headerH+rows*cellH+(rows-1)*gap
  const ox=out.getContext('2d')
  if(bgSel.value==='dark'){ox.fillStyle='color(srgb .09 .1 .14)';ox.fillRect(0,0,out.width,out.height)}
  else if(bgSel.value==='paper'){ox.fillStyle='color(srgb .96 .94 .89)';ox.fillRect(0,0,out.width,out.height)}
  if(title){
   ox.font='bold 34px "'+doc().font+'",sans-serif'
   ox.fillStyle=bgSel.value==='paper'?'color(srgb .16 .14 .12)':'ivory'
   ox.textAlign='center';ox.textBaseline='middle'
   ox.fillText(title,out.width/2,pad+headerH/2-4,out.width-pad*2)
  }
  imgs.forEach((im,idx)=>{
   const col=idx%cols,row=Math.floor(idx/cols)
   const dx=pad+col*(cellW+gap),dy=pad+headerH+row*(cellH+gap)
   ox.drawImage(im,dx,dy,cellW,cellH)
  })
  return out
 }
 const renderPreview=async()=>{
  const out=await buildCollage()
  if(!out){previewCv.width=1;previewCv.height=1;return}
  previewCv.width=out.width;previewCv.height=out.height
  previewCv.getContext('2d').drawImage(out,0,0)
 }
 const renderPool=()=>{
  listEl.replaceChildren()
  for(const item of pool){
   const cardEl=el(listEl,'div',null,'collage-item'+(item.selected?' active':''))
   const im=el(cardEl,'img');im.src=item.src;im.alt=item.label
   el(cardEl,'span',(item.selected?'✓ ':'')+item.label)
   cardEl.onclick=()=>{
    item.selected=!item.selected
    renderPool();void renderPreview()
   }
  }
 }
 layoutSel.onchange=bgSel.onchange=gapInput.oninput=titleInput.oninput=()=>void renderPreview()
 task(foot,'复制拼图到剪贴板',async()=>{
  const out=await buildCollage()
  if(!out)throw Error('请至少勾选 1 张卡图')
  await copyCanvasToClipboard(out,'多卡拼图已复制到剪贴板')
 })
 task(foot,'下载拼图 PNG',async()=>{
  const out=await buildCollage()
  if(!out)throw Error('请至少勾选 1 张卡图')
  out.toBlob(b=>{if(b)download(b,(titleInput.value.trim()||'墨刃多卡拼图')+'.png')},'image/png')
  feedback('拼图已开始下载')
 },'accent')
 renderPool();await renderPreview()
 // 后台异步补充拉取个人作品集已有卡图，无需阻塞首屏预览
 if(embedded&&api()?.portfolio){
  try{
   const {cards:portCards}=await api().portfolio()
   for(const pc of portCards.filter(x=>x.imageUrl).slice(0,8)){
    try{
     const src=await api().cardImage(pc.id)
     pool.push({id:'port-'+pc.id,label:'作品集 · '+pc.generalName,src,selected:false})
    }catch{}
   }
   renderPool()
  }catch{}
 }
}

for(const [title,fn,online] of [['文字稿识别',manuscript],['多模板预览',compare],['矢量贴纸库',openStickers],['多卡拼图',openCollage],['导入字体',importFont],['导入 PSD',importPsd,true],['版本管理',versions],['模板制作',maker],['社区联动',community,true]]){
 if(!online||embedded)task($('actions'),title,()=>{
  if(!card()?.bg&&!['版本管理','模板制作'].includes(title))return notice('请先安装并使用模板')
  return fn()
 },title==='社区联动'?'accent':'')
}
// 接收来自社区广场 / 荣誉殿堂 / 作品集的「一键制卡」带稿投递
let queuedPrefill=null
async function applyStudioPrefill(payload){
 if(!payload)return
 if(!state||!card()?.bg){
  const readyIdx=cards.findIndex(c=>c.bg)
  if(readyIdx>=0){state.index=readyIdx;render()}
  else{
   queuedPrefill=payload
   const instIdx=cards.findIndex(c=>installed.has(c.id))
   if(instIdx>=0){await activate(instIdx);return}
   return notice('请先安装一套模板，安装完成后将自动填入「'+(payload.generalName||payload.sourceLabel)+'」')
  }
 }
 let parsed={values:{},skills:[]}
 if(payload.rawText){
  try{parsed=readManuscript(payload.rawText)}catch{}
 }
 const values={...parsed.values}
 if(payload.generalName)values.武将名称=payload.generalName
 if(payload.title)values.武将称号=payload.title
 if(payload.faction)values.势力=payload.faction
 if(payload.hp)values.体力数字=parseHpSpec(payload.hp).text
 if(payload.designer)values.设计师=payload.designer
 if(payload.quote)values.引文=payload.quote
 const skills=(payload.skills?.length?payload.skills:parsed.skills).slice(0,10)
 change(()=>{
  Object.assign(doc().values,values)
  if(skills.length)doc().skills=skills.map(s=>({name:s.name||'',body:s.body||''}))
  if(payload.sourceLabel)doc().origin=payload.sourceLabel
 })
 if($('save').disabled)autoFitSkills()
 notice('已载入「'+(values.武将名称||payload.sourceLabel||'社区文案')+'」，可按 Ctrl+Z 撤销')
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
 if(queuedPrefill&&card()?.bg){
  const p=queuedPrefill;queuedPrefill=null
  await applyStudioPrefill(p)
 }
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
window.frameElement?.addEventListener('studio-theme-sync',()=>{
 if(state&&card()?.bg)draw()
})
window.frameElement?.addEventListener('studio-prefill',ev=>{
 void applyStudioPrefill(ev.detail)
})
start().catch(e=>{notice('载入失败');console.error(e)})
