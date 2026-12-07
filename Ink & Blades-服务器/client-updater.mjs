// 客户端热更新清单与静态包分发模块（服务 /api/client/update、/client-hot/* 与 /downloads/*）
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const serverDir = fileURLToPath(new URL('.', import.meta.url));
const hotRoot = resolve(serverDir, 'client-hot');
const manifestPath = join(hotRoot, 'manifest.json');
const releasesPath = join(serverDir, 'client-releases.json');

function getDownloadsRoot() {
  return resolve(process.env.TRID_DOWNLOADS_DIR || join(serverDir, 'downloads'));
}

const DOWNLOAD_MIME_MAP = {
  '.exe': 'application/octet-stream',
  '.msi': 'application/x-msi',
  '.apk': 'application/vnd.android.package-archive',
};

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

// 哈希只允许 index.html 中提前应用主题的内联脚本。
const clientHtmlCsp = [
  "default-src 'self'",
  "script-src 'self' 'sha256-OwbPj/q2SqNwsnmvkTsMzxclruF0bMuZ4W8Zi0A2LCM='",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data: https://game.gtimg.cn",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "connect-src 'self' http: https:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join('; ');

let cachedFileIndex = null;

function readJsonSafe(file) {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function detectLocalDownloads() {
  const result = { windowsExe: '', windowsMsi: '', androidApk: '' };
  const downloadsRoot = getDownloadsRoot();
  if (!existsSync(downloadsRoot)) return result;
  try {
    const entries = readdirSync(downloadsRoot, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const ext = extname(entry.name).toLowerCase();
        const mtimeMs = statSync(join(downloadsRoot, entry.name)).mtimeMs;
        return { name: entry.name, ext, mtimeMs };
      })
      .filter((item) => Boolean(DOWNLOAD_MIME_MAP[item.ext]))
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (const item of entries) {
      const urlPath = `/downloads/${encodeURIComponent(item.name)}`;
      if (item.ext === '.exe' && !result.windowsExe) result.windowsExe = urlPath;
      else if (item.ext === '.msi' && !result.windowsMsi) result.windowsMsi = urlPath;
      else if (item.ext === '.apk' && !result.androidApk) result.androidApk = urlPath;
    }
  } catch {
    return result;
  }
  return result;
}

function buildUpdatePayload() {
  const manifest = readJsonSafe(manifestPath);
  const releases = readJsonSafe(releasesPath);
  const localDownloads = detectLocalDownloads();
  const hotIndexExists = existsSync(join(hotRoot, 'index.html'));
  const enabled = Boolean(manifest && hotIndexExists && typeof manifest.uiVersion === 'string');

  const uiVersion = (manifest?.uiVersion || releases?.uiVersion || '1.0.2').trim();
  const nativeVersion = (manifest?.nativeVersion || releases?.nativeVersion || '1.0.2').trim();
  const minNativeVersion = (manifest?.minNativeVersion || releases?.minNativeVersion || '1.0.0').trim();

  return {
    uiVersion,
    nativeVersion,
    minNativeVersion,
    notes: manifest?.notes || releases?.notes || '',
    publishedAt: manifest?.publishedAt || releases?.publishedAt || 0,
    hotUpdate: {
      enabled,
      uiVersion,
      entryUrl: '/client-hot/index.html',
      hash: manifest?.hash || '',
    },
    downloads: {
      windowsExe: localDownloads.windowsExe || releases?.downloads?.windowsExe || '',
      windowsMsi: localDownloads.windowsMsi || releases?.downloads?.windowsMsi || '',
      androidApk: localDownloads.androidApk || releases?.downloads?.androidApk || '',
    },
  };
}

export async function clientUpdaterApi(request, url) {
  const method = request.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    return jsonResponse({ error: '不支持该请求方式。', code: 'METHOD_NOT_ALLOWED' }, 405);
  }

  if (url.pathname === '/api/client/update') {
    const payload = buildUpdatePayload();
    return method === 'HEAD'
      ? new Response(null, {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        })
      : jsonResponse(payload, 200);
  }

  if (url.pathname === '/client-hot/files.json') {
    const manifest = readJsonSafe(manifestPath);
    if (!manifest?.hash) return jsonResponse({ error: '热更新资源尚未就绪。' }, 404);
    if (cachedFileIndex?.hash === manifest.hash) return jsonResponse(cachedFileIndex);
    const files = [];
    function collect(dir, prefix) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = prefix + entry.name;
        if (entry.isDirectory()) collect(join(dir, entry.name), path + '/');
        else if (entry.isFile() && path !== 'manifest.json') {
          const bytes = readFileSync(join(dir, entry.name));
          files.push({ path, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
        }
      }
    }
    collect(hotRoot, '');
    cachedFileIndex = { hash: manifest.hash, files };
    return jsonResponse(cachedFileIndex);
  }

  // 分发 /client-hot/* 静态热更新包资源，严格防目录穿越
  if (url.pathname === '/client-hot' || url.pathname.startsWith('/client-hot/')) {
    let rawRel = url.pathname.slice('/client-hot'.length).replace(/^\/+/, '');
    if (!rawRel) rawRel = 'index.html';
    try {
      rawRel = decodeURIComponent(rawRel);
    } catch {
      return jsonResponse({ error: '路径编码无效。', code: 'INVALID_PATH' }, 400);
    }
    if (rawRel.includes('\0') || rawRel.split(/[\\/]/).includes('..')) {
      return jsonResponse({ error: '非法路径访问。', code: 'FORBIDDEN_PATH' }, 403);
    }

    const candidate = resolve(hotRoot, rawRel);
    if (candidate !== hotRoot && !candidate.startsWith(hotRoot + sep)) {
      return jsonResponse({ error: '禁止越权访问热更新目录。', code: 'FORBIDDEN_PATH' }, 403);
    }
    if (!existsSync(candidate) || !statSync(candidate).isFile()) {
      return jsonResponse({ error: '热更新文件不存在。', code: 'NOT_FOUND' }, 404);
    }

    const ext = extname(candidate).toLowerCase();
    const contentType = MIME_MAP[ext] || 'application/octet-stream';
    const isImmutableAsset = rawRel.startsWith('assets/') || rawRel.startsWith('assets\\');
    const cacheControl = ext === '.html' || rawRel === 'manifest.json'
      ? 'no-store'
      : isImmutableAsset
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=300';

    const body = method === 'HEAD' ? null : readFileSync(candidate);
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': cacheControl,
        'X-Content-Type-Options': 'nosniff',
        ...(ext === '.html' ? { 'Content-Security-Policy': clientHtmlCsp } : {}),
      },
    });
  }

  // 分发 /downloads/<filename> 本地安装包文件，严格校验单级文件名与扩展名
  if (url.pathname === '/downloads' || url.pathname.startsWith('/downloads/')) {
    let rawName = url.pathname.slice('/downloads'.length).replace(/^\/+/, '');
    if (!rawName) {
      return jsonResponse({ error: '缺少安装包文件名。', code: 'NOT_FOUND' }, 404);
    }
    try {
      rawName = decodeURIComponent(rawName);
    } catch {
      return jsonResponse({ error: '文件名编码无效。', code: 'INVALID_PATH' }, 400);
    }
    if (rawName.includes('\0') || rawName.includes('/') || rawName.includes('\\') || rawName.includes('..')) {
      return jsonResponse({ error: '非法下载路径。', code: 'FORBIDDEN_PATH' }, 403);
    }
    const ext = extname(rawName).toLowerCase();
    const contentType = DOWNLOAD_MIME_MAP[ext];
    if (!contentType) {
      return jsonResponse({ error: '不支持的安装包文件类型。', code: 'FORBIDDEN_FILE_TYPE' }, 403);
    }

    const downloadsRoot = getDownloadsRoot();
    const candidate = resolve(downloadsRoot, rawName);
    if (!candidate.startsWith(downloadsRoot + sep)) {
      return jsonResponse({ error: '禁止越权访问下载目录。', code: 'FORBIDDEN_PATH' }, 403);
    }
    if (!existsSync(candidate) || !statSync(candidate).isFile()) {
      return jsonResponse({ error: '安装包文件不存在。', code: 'NOT_FOUND' }, 404);
    }

    const stat = statSync(candidate);
    const asciiName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_') || `inkblades${ext}`;
    const body = method === 'HEAD' ? null : Readable.toWeb(createReadStream(candidate));
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(stat.size),
        'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(rawName)}`,
        'Cache-Control': 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  return jsonResponse({ error: '热更新接口不存在。', code: 'NOT_FOUND' }, 404);
}

/**
 * 统一网页端入口静态资源分发：直接从 client-hot/ 提供与 PC/移动端一致的新版 Vue 前端，不污染 site.mjs。
 * 仅在命中 `/`、`/index.html` 或 `client-hot/` 下真实存在的静态资源时返回 Response；其余路径返回 null 交回 site.mjs 处理。
 */
export async function serveUnifiedWebUi(request, url) {
  const method = request.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') return null;
  if (!existsSync(join(hotRoot, 'index.html'))) return null;

  let rawRel = url.pathname === '/' || url.pathname === '/index.html'
    ? 'index.html'
    : url.pathname.replace(/^\/+/, '');
  try {
    rawRel = decodeURIComponent(rawRel);
  } catch {
    return null;
  }
  if (!rawRel || rawRel === 'manifest.json' || rawRel === 'files.json' || rawRel.includes('\0') || rawRel.split(/[\\/]/).includes('..')) {
    return null;
  }

  const candidate = resolve(hotRoot, rawRel);
  if (candidate !== hotRoot && !candidate.startsWith(hotRoot + sep)) {
    return null;
  }
  if (!existsSync(candidate) || !statSync(candidate).isFile()) {
    return null;
  }

  const ext = extname(candidate).toLowerCase();
  const contentType = MIME_MAP[ext] || 'application/octet-stream';
  const isImmutableAsset = rawRel.startsWith('assets/') || rawRel.startsWith('assets\\');
  const cacheControl = ext === '.html'
    ? 'no-store'
    : isImmutableAsset
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=300';

  const body = method === 'HEAD' ? null : readFileSync(candidate);
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      ...(ext === '.html' ? { 'Content-Security-Policy': clientHtmlCsp } : {}),
    },
  });
}
