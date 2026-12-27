import { z } from 'zod'
import { platformApi as api } from '@/api/client'
import { apiRequest } from '@/adapters/http'
import { compressImageToJpeg } from '@/utils/imageCompress'
import { fetchAuthorizedMedia } from '@/adapters/media'
import { applySafeSgsFixes, lintSgsText } from '@/utils/sgsLinter'

const versions='/api/portfolio/versions'
const templates='/api/portfolio/templates'
const ok=z.object({ok:z.boolean()})
const load=(path:string)=>apiRequest(path,{method:'GET',schema:z.record(z.unknown())})
const post=(path:string,body:unknown)=>apiRequest(path,{method:'POST',body,schema:ok})

type Entry=Parameters<typeof api.savePortfolioCard>[0]

export function studioBridge(uid:number){
  return {
    lint:(text:string)=>lintSgsText(text),
    fix:(text:string)=>applySafeSgsFixes(text),
    versions:()=>load(versions),
    version:(id:number)=>load(versions+'?id='+Number(id)),
    save:(design:unknown,archiveId?:number)=>post(versions,{design,archiveId}),
    remove:(remove:number)=>post(versions,{remove}),
    templates:()=>load(templates),
    template:(id:number)=>load(templates+'?id='+Number(id)),
    publish:(body:unknown)=>post(templates,body),
    columns:()=>api.getColumns({mine:true}),
    portfolio:()=>api.getPortfolio(),
    seasons:()=>api.getSeasons(),
    async archive(id:number){
      return (await api.getSeasonArchives(id)).entries.filter(w=>w.authorUid===uid)
    },
    async cardImage(id:number){
      const url=await fetchAuthorizedMedia('/api/portfolio/card-image/'+Number(id))
      if(!url)throw Error('卡面图片加载失败')
      const blob=await (await fetch(url)).blob()
      return (await compressImageToJpeg(blob,{maxBase64Length:515000})).dataUrl
    },
    contest(entry:Entry){
      const {generalName,title,hp,skills:skill}=entry
      localStorage.setItem('workshop-entry-'+uid,JSON.stringify({generalName,title,hp,skill}))
      window.dispatchEvent(new Event('workshop-entry'))
    },
    async share(target:string,entry:Entry,blob:Blob,columnId?:number){
      const {generalName,title,hp,skills,faction}=entry
      const limit=target==='portfolio'?515000:175000
      const image=await compressImageToJpeg(blob,{maxBase64Length:limit})
      if(image.base64.length>limit)throw Error('图片超过上传限制，请简化素材')
      if(target==='portfolio')return api.savePortfolioCard({generalName,title,hp,skills,faction,image:image.dataUrl})
      return api.createFeedPost({scope:'blog',body:'#DIY# '+title+' · '+generalName+' '+faction+' '+hp+'\n'+skills,images:[image.base64],columnId})
    },
    async psd(file:File,width:number,height:number){
      if(file.size>64000000)throw Error('PSD 文件过大，最大 64 MB')
      const {readPsd}=await import('ag-psd')
      const data=await file.arrayBuffer()
      const header=new DataView(data)
      if(header.getUint32(14)*header.getUint32(18)>16000000)throw Error('PSD 画布超过 1600 万像素')
      const psd=readPsd(data,{skipThumbnail:true})
      const ratio=Math.min(width/psd.width,height/psd.height)
      const result:object[]=[]
      function visit(items:typeof psd.children,hidden=false,opacity=1){
        for(const item of items||[]){
          const hide=hidden||!!item.hidden
          const alpha=opacity*(item.opacity??1)
          if(item.children){visit(item.children,hide,alpha);continue}
          if(!item.canvas&&!item.text)continue
          const w=item.canvas?.width||300,h=item.canvas?.height||80
          result.push({
            id:'extra-'+crypto.randomUUID(),name:item.name?.slice(0,80)||'PSD 图层',
            src:item.canvas?.toDataURL(),width:Math.max(1,w*ratio),height:Math.max(1,h*ratio),
            text:item.text?.text.replace(/\r\n?/g,'\n'),editable:!!item.text,useText:!item.canvas,
            options:{hidden:hide,opacity:Math.round(alpha*100),
              size:Math.max(8,Math.round((item.text?.style?.fontSize||h*.8)*ratio)),
              x:Math.round(((item.left||0)+w/2-psd.width/2)*ratio),
              y:Math.round(((item.top||0)+h/2-psd.height/2)*ratio)}
          })
        }
      }
      visit(psd.children)
      if(!result.length&&psd.canvas)visit([{canvas:psd.canvas,name:'PSD 合并图'}])
      if(!result.length||result.length>200)throw Error('请使用包含 1 至 200 个可读取图层的 PSD')
      return result
    }
  }
}
