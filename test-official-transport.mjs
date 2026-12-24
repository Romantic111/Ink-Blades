import assert from 'node:assert/strict';
import { officialTransport } from './apps/client/src/adapters/officialTransport.ts';

const origin = 'https://sjd-action.top';
globalThis.window = { location: { href: 'http://tauri.localhost/' } };
const calls = [];
let offline = true;
const fetcher = officialTransport(async (url, options) => {
  calls.push(options?.proxy ? '直连' : '默认');
  if (offline) throw Error('连接中断');
  return new Response('', { status: 503 });
}, async (_, options) => {
  assert.equal(options.credentials, 'omit');
  calls.push('系统');
  return new Response('');
}, origin);
await assert.rejects(fetcher(origin, {method:'POST'}));
await assert.rejects(fetcher(origin, {signal:AbortSignal.abort()}));
await assert.rejects(fetcher(origin + '.example.com'));
assert.deepEqual(calls.splice(0), ['直连','直连','默认']);
await fetcher(origin);
await fetcher(origin, {method:'POST'});
assert.deepEqual(calls.splice(0), ['直连','系统','系统']);
offline = false;
assert.equal((await fetcher(origin)).status,503);
await fetcher(origin, {method:'POST'});
assert.deepEqual(calls, ['直连','直连']);
console.log('直连、系统回退、取消、写请求防重发、域名隔离测试通过');
