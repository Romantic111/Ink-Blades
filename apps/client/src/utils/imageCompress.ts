/** 客户端上传图片压缩结果 */
export interface CompressedImageResult {
  base64: string;
  dataUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  quality: number;
}

export interface CompressOptions {
  /** 长边最大像素（默认 1920） */
  maxLongEdge?: number;
  /** 初始 JPEG 质量（默认 0.85） */
  quality?: number;
  /** 服务端校验 base64 字符串最大长度（community-feed.mjs 上限 180000，默认留余量 175000） */
  maxBase64Length?: number;
}

function loadBitmap(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('无法读取该图片文件，请检查格式是否损坏。'));
    };
    img.src = objectUrl;
  });
}

function renderJpegDataUrl(
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
  quality: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('浏览器画布初始化失败，无法压缩图片。');
  }
  const bgColor =
    typeof document !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--surface').trim()
      : '';
  ctx.fillStyle = bgColor || 'white';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * 上传前将图片缩放至长边 <= 1920px 并压缩为 JPEG（默认质量 0.85），
 * 若仍超出服务端 base64 字符限制，自动逐档降低质量或分辨率适配。
 */
export async function compressImageToJpeg(
  file: Blob,
  options: CompressOptions = {}
): Promise<CompressedImageResult> {
  const initialEdge = options.maxLongEdge ?? 1920;
  const initialQuality = options.quality ?? 0.85;
  const maxBase64Length = options.maxBase64Length ?? 175000;

  const img = await loadBitmap(file);
  const srcWidth = img.naturalWidth || img.width || 1;
  const srcHeight = img.naturalHeight || img.height || 1;

  const edgeSteps = [initialEdge, Math.min(initialEdge, 1440), Math.min(initialEdge, 1080), 800];
  const uniqueEdges = [...new Set(edgeSteps)].filter((n) => n > 0);
  const qualitySteps = [initialQuality, 0.75, 0.65, 0.55, 0.45];

  let chosenDataUrl = '';
  let chosenBase64 = '';
  let chosenWidth = srcWidth;
  let chosenHeight = srcHeight;
  let chosenQuality = initialQuality;

  for (const edgeLimit of uniqueEdges) {
    const scale = Math.min(1, edgeLimit / Math.max(srcWidth, srcHeight));
    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));

    for (const q of qualitySteps) {
      const dataUrl = renderJpegDataUrl(img, width, height, q);
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
      chosenDataUrl = dataUrl;
      chosenBase64 = base64;
      chosenWidth = width;
      chosenHeight = height;
      chosenQuality = q;

      if (base64.length >= 44 && base64.length <= maxBase64Length) {
        const approxBytes = Math.floor((base64.length * 3) / 4);
        return {
          base64,
          dataUrl,
          width,
          height,
          originalBytes: file.size,
          compressedBytes: approxBytes,
          quality: q,
        };
      }
    }
  }

  if (chosenBase64.length > maxBase64Length) {
    throw new Error('图片体积过大，压缩后仍超过服务端限制，请换一张细节更简洁的图片。');
  }

  return {
    base64: chosenBase64,
    dataUrl: chosenDataUrl,
    width: chosenWidth,
    height: chosenHeight,
    originalBytes: file.size,
    compressedBytes: Math.floor((chosenBase64.length * 3) / 4),
    quality: chosenQuality,
  };
}

/**
 * 头像居中裁剪并压缩为 PNG（平台服务端限定 1–256px PNG，base64 <= 190000 字符）
 */
export async function compressImageToAvatarPng(
  file: Blob,
  maxBase64Length = 185000
): Promise<{ base64: string; dataUrl: string; size: number }> {
  const img = await loadBitmap(file);
  const srcWidth = img.naturalWidth || img.width || 1;
  const srcHeight = img.naturalHeight || img.height || 1;
  const cropSide = Math.min(srcWidth, srcHeight);
  const sx = Math.floor((srcWidth - cropSide) / 2);
  const sy = Math.floor((srcHeight - cropSide) / 2);

  for (const targetSize of [192, 128, 96, 64]) {
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器画布初始化失败，无法处理头像。');
    ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, targetSize, targetSize);
    const dataUrl = canvas.toDataURL('image/png');
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    if (base64.length >= 64 && base64.length <= maxBase64Length) {
      return { base64, dataUrl, size: targetSize };
    }
  }
  throw new Error('头像图片过大，请换一张细节更简洁的图片。');
}
