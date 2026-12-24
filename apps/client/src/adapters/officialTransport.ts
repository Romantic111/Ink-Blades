import type { FetchLike } from './http';

// 仅对正式站点启用。显式代理会关闭原生库的环境代理发现，通配排除让所有目标直连。
// 回环地址仅用于满足插件的必填格式，不向第三方代理转发请求。
export function officialTransport(native: FetchLike, system: FetchLike, origin: string): FetchLike {
  let preferSystemUntil = 0;
  return async (input, init) => {
    const request = input instanceof Request ? input : undefined;
    if (new URL(request?.url ?? String(input), window.location.href).origin !== origin) {
      return native(input, init);
    }
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
    const signal = init?.signal ?? request?.signal;
    const read = method === 'GET' || method === 'HEAD';
    const viaSystem = () => system(input, { ...init, credentials: 'omit' });
    // 写操作沿用最近验证可用的通道，避免请求已送达后再次发送。
    if (!read && Date.now() < preferSystemUntil) return viaSystem();
    const options = {
      ...init,
      proxy: { all: { url: 'http://127.0.0.1:1', noProxy: '*' } },
      connectTimeout: 4000,
    };
    try {
      const response = await native(input, options);
      preferSystemUntil = 0;
      return response;
    } catch (error) {
      if (signal?.aborted || !read) throw error;
      const response = await viaSystem();
      preferSystemUntil = Date.now() + 60000;
      return response;
    }
  };
}
