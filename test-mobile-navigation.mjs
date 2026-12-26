import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const dir = mkdtempSync(join(tmpdir(),'ink-nav-'));
const server = spawn(process.execPath,['Ink & Blades-服务器/server.mjs'],{
  env:{SystemRoot:process.env.SystemRoot,TRID_DATA:dir,TRID_PORT:'0'},stdio:['ignore','pipe','inherit']
});
let browser;
try {
  const base=await new Promise((ok,fail)=>{
    const timer=setTimeout(()=>fail(Error('本地服务启动超时')),15000);
    server.stdout.on('data',chunk=>{
      const port=String(chunk).match(/Local origin ready\s+\S+\s+(\d+)/)?.[1];
      if(port){clearTimeout(timer);ok('http://127.0.0.1:'+port)}
    });
  });
  async function api(path,body,token) {
    const res=await fetch(base+'/api/'+path,{method:body?'POST':'GET',headers:{
      'X-SJD-Request':'1','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})
    },body:JSON.stringify(body)});
    assert.ok(res.ok,path+' '+res.status);
    return res.json();
  }
  const password='mobile-test-1234';
  const register=async(qq,nickname)=>{
    const {token}=await api('platform/register',{qq,password,nickname,remember:true});
    return {token,uid:(await api('platform/session',undefined,token)).user.uid};
  };
  const a=await register('71000001','测试甲');
  const b=await register('71000002','测试乙');
  await api('community/friends',{action:'request',uid:b.uid},a.token);
  await api('community/friends',{action:'accept',uid:a.uid},b.token);
  await api('community/messages',{uid:a.uid,body:'移动端导航测试'},b.token);
  browser=await chromium.launch({channel:process.env.INK_BROWSER || 'msedge',headless:true});
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const click=id=>page.getByTestId(id).click();
  const visible=id=>page.getByTestId(id).waitFor({state:'visible'});
  const back=()=>page.evaluate(()=>window.__inkHandleAndroidBack());
  try{
    const upgrade=process.argv.includes('--upgrade');
    if(upgrade){
      // 使用上次发布的真实网页代码，接口仍指向隔离的测试数据库。
      const previous=process.env.INK_PREVIOUS_COMMIT || '7dc8e22';
      if(!/^[a-f0-9]{7,40}$/.test(previous)) throw Error('旧版本需要 Git 提交哈希');
      await page.route(base+'/**',async route=>{
        const path=new URL(route.request().url()).pathname;
        if(path!=='/' && !path.startsWith('/assets/') && !path.startsWith('/client-hot/')) return route.continue();
        const file=path.replace(/^\/(client-hot\/)?/,'') || 'index.html';
        if(!/^[\w./-]+$/.test(file)||file.includes('..')) return route.abort();
        const body=execFileSync('git',['show',previous+':Ink & Blades-服务器/client-hot/'+file],{maxBuffer:16000000});
        const type={js:'text/javascript',css:'text/css',html:'text/html',json:'application/json'}[file.split('.').pop()];
        return route.fulfill({body,contentType:type || 'application/octet-stream'});
      });
    }
    await page.goto(base);
    await page.locator('input[name=qq]').fill('71000001');
    await page.locator('input[name=password]').fill(password);
    await page.locator('button[type=submit]').first().click();
    if(upgrade){
      await page.waitForFunction(()=>localStorage.getItem('ink-blades-auth-token'));
      const token=await page.evaluate(()=>localStorage.getItem('ink-blades-auth-token'));
      assert.ok(token);
      await page.evaluate(()=>localStorage.setItem('ink-upgrade-probe','本地数据'));
      await page.unrouteAll({behavior:'wait'});
      await page.goto(base);
      await visible('mobile-glass-tab-discover');
      assert.equal(await page.evaluate(()=>localStorage.getItem('ink-blades-auth-token')),token);
      assert.equal(await page.evaluate(()=>localStorage.getItem('ink-upgrade-probe')),'本地数据');
      assert.equal((await api('platform/session',undefined,token)).user.uid,a.uid);
      console.log('旧版登录、升级后会话和本地存储保留验证通过');
    }
    await click('mobile-glass-tab-discover');
    await click('mobile-discover-contest');
    await click('mobile-contest-hub-results');
    await click('mobile-subpage-back-btn');
    await visible('mobile-contest-hub-results');
    assert.ok(await back());
    await visible('mobile-discover-hub');
    await page.setViewportSize({width:1024,height:768});
    await page.getByTestId('mobile-discover-hub').waitFor({state:'hidden'});
    await page.setViewportSize({width:390,height:844});
    await visible('mobile-discover-hub');
    await click('mobile-avatar-drawer-trigger');
    await click('drawer-item-posts');
    await page.getByText('前往公开广场查看').click();
    await page.getByTestId('mobile-subpage-back-btn').filter({hasText:'个人主页'}).click();
    await page.getByText('前往公开广场查看').waitFor();
    await click('mobile-subpage-back-btn');
    await visible('mobile-discover-hub');
    await click('mobile-glass-tab-contacts');
    await click('friend-row-'+b.uid);
    await click('profile-moments-row');
    await visible('mobile-subpage-back-btn');
    assert.ok(await back());
    await click('friend-dm-btn-'+b.uid);
    await page.locator('.ib-workspace-main').getByText('移动端导航测试',{exact:true}).waitFor();
    await page.getByLabel('返回好友主页').click();
    await visible('friend-dm-btn-'+b.uid);
    assert.ok(await back());
    await visible('contacts-alpha-list');
    await click('mobile-glass-tab-discover');
    await page.route('**/api/notifications/center?*',route=>route.fulfill({json:{
      counts:{},items:[{id:1,sourceType:'chat_mention',category:'mention',kind:'mention',
        title:'有人提及你',actorName:'测试乙',read:true,createdAt:Date.now(),linkTab:'messages',linkTarget:'public:0'}]
    }}));
    await click('mobile-discover-notifications');
    await click('notification-item-chat_mention-1');
    await visible('chat-history-search-btn');
    assert.ok(await back());
    await visible('mobile-discover-hub');
    await click('mobile-discover-search');
    await page.getByTestId('global-search-input').fill('移动端导航测试');
    await click('global-search-submit');
    await page.getByTestId('global-search-results').getByText('移动端导航测试').first().click();
    await visible('chat-history-search-btn');
    assert.ok(await back());
    await visible('mobile-discover-hub');
    await page.setViewportSize({width:375,height:420});
    const hub=page.getByTestId('mobile-discover-hub');
    const offset=await hub.evaluate(el=>{el.scrollTop=120;return el.scrollTop});
    assert.ok(offset>0);
    await click('mobile-glass-tab-dynamics');
    await click('mobile-glass-tab-discover');
    await page.waitForFunction(y=>document.querySelector('[data-testid=mobile-discover-hub]')?.scrollTop===y,offset);
    await page.setViewportSize({width:390,height:844});
    await click('mobile-avatar-drawer-trigger');
    await page.getByTestId('mobile-profile-drawer').getByText('未读通知',{exact:true}).click();
    await visible('notification-center-drawer');
    await page.getByTestId('mobile-profile-drawer').waitFor({state:'hidden'});
    assert.ok(await back());
    await page.getByTestId('notification-center-drawer').waitFor({state:'hidden'});
    await visible('mobile-discover-hub');
    await click('mobile-avatar-drawer-trigger');
    await page.getByTestId('mobile-profile-drawer').getByText('好友',{exact:true}).click();
    await visible('contacts-alpha-list');
    await click('mobile-glass-tab-dynamics');
    await click('mobile-dynamics-plaza');
    await visible('plaza-top-search-input');
    await page.getByTestId('plaza-top-search-input').fill('保留关键词');
    await click('mobile-subpage-back-btn');
    await click('mobile-dynamics-plaza');
    assert.equal(await page.getByTestId('plaza-top-search-input').inputValue(),'保留关键词');
    await click('mobile-subpage-back-btn');
    await click('mobile-glass-tab-discover');
    await click('mobile-discover-studio');
    await page.locator('iframe[title="设计工坊"]').waitFor();
    await click('mobile-subpage-back-btn');
    await visible('mobile-discover-hub');
    await page.evaluate(()=>localStorage.setItem('ink-blades-last-nav-tab','settings'));
    await page.reload();
    await click('mobile-subpage-back-btn');
    await visible('mobile-glass-tab-messages');
    await visible('mobile-avatar-drawer-trigger');
    assert.deepEqual(errors,[]);
    console.log('移动端返回、跨栏跳转、好友主页、私聊和横竖屏测试通过');
  }catch(e){
    console.log(errors,(await page.locator('body').innerText()).slice(0,240));
    throw e;
  }
} finally {
  await browser?.close();
  if(server.exitCode===null){const stopped=once(server,'exit');server.kill();await stopped}
  rmSync(dir,{recursive:true,force:true,maxRetries:5});
}
