import { layer, type Design } from './model';

export async function versions(uid: number, save?: Design, remove?: number) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('ink-workshop', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('versions');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<{ time: number; design: Design }[]>(
      (resolve, reject) => {
        const tx = db.transaction('versions', 'readwrite');
        const store = tx.objectStore('versions');
        if (save) {
          const time = Date.now();
          store.put({ time, design: save }, [uid, time]);
        }
        if (remove) store.delete([uid, remove]);
        const req = store.getAll(IDBKeyRange.bound([uid, 0], [uid, Infinity]));
        tx.oncomplete = () => resolve(req.result.reverse());
        tx.onabort = () => reject(tx.error);
      },
    );
  } finally {
    db.close();
  }
}

export async function importPsd(file: File) {
  const { readPsd } = await import('ag-psd');

  const buffer = await file.arrayBuffer();
  const header = new DataView(buffer);
  if (header.getUint32(14) * header.getUint32(18) > 16000000)
    throw Error('PSD 画布超过 1600 万像素');
  const psd = readPsd(buffer, { skipThumbnail: true });
  const scale = Math.min(750 / psd.width, 1050 / psd.height);
  const layers: ReturnType<typeof layer>[] = [];
  function collect(items: typeof psd.children, hidden = false) {
    for (const item of items || []) {
      if (item.children) collect(item.children, hidden || item.hidden);
      else if (item.canvas || item.text) {
        const l = layer(
          'image',
          (item.left || 0) * scale,
          (item.top || 0) * scale,
          Math.max(
            1,
            (item.canvas?.width ||
              (item.right ?? 0) - (item.left ?? 0) ||
              300) * scale,
          ),
          Math.max(
            1,
            (item.canvas?.height ||
              (item.bottom ?? 0) - (item.top ?? 0) ||
              80) * scale,
          ),
        );
        l.label = item.name?.slice(0, 100);
        l.hidden = hidden || item.hidden;
        l.opacity = item.opacity ?? 1;
        if (item.text) {
          l.text = item.text.text.replace(/\r\n?/g, '\n');
          l.size = Math.min(
            160,
            Math.max(8, Math.round((item.text.style?.fontSize ?? 32) * scale)),
          );
          l.useText = !item.canvas;
        }
        l.src = item.canvas?.toDataURL();
        layers.push(l);
      }
    }
  }
  collect(psd.children);
  if (!layers.length && psd.canvas)
    layers.push({
      ...layer('image', 0, 0, psd.width * scale, psd.height * scale),
      src: psd.canvas.toDataURL(),
    });
  if (!layers.length) throw Error('PSD 没有可读取的像素图层');
  return layers;
}

// 模板与草稿分库存放，移除模板不会删除用户已保存的版本。
export async function localPacks(uid:number, file?:File, remove?:string) {
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
 const req=indexedDB.open('ib-workshop-packs',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('packs')
 req.onsuccess=()=>resolve(req.result)
 req.onerror=()=>reject(req.error)
 })
 try{
 return await new Promise<File[]>((resolve,reject)=>{
 const tx=db.transaction('packs','readwrite')
 const store=tx.objectStore('packs')
 if(file)store.put(file,[uid,file.name])
 if(remove)store.delete([uid,remove])
 const result=store.getAll(IDBKeyRange.bound([uid,''],[uid,[]]))
 tx.oncomplete=()=>resolve(result.result)
 tx.onabort=()=>reject(tx.error)
 })
 }finally{db.close()}
}
