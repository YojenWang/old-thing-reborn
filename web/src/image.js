const MAX_BYTES = 8 * 1024 * 1024;
const MAX_EDGE = 960;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('这张照片无法读取，请换一张 JPG 或 PNG。'));
    };
    img.src = url;
  });
}

export async function readPhotoFile(file) {
  if (!(file instanceof File)) throw new Error('没有收到照片文件。');
  if (!/^image\//.test(file.type)) throw new Error('请选择 JPG、PNG 或 WebP 照片。');
  if (file.size > MAX_BYTES) throw new Error('照片请小于 8 MB，方便在手机上处理。');

  let source;
  let width;
  let height;
  let release = () => {};
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
    width = source.width;
    height = source.height;
    release = () => source.close();
  } catch {
    source = await loadImage(file);
    width = source.naturalWidth;
    height = source.naturalHeight;
  }
  if (!width || !height) {
    release();
    throw new Error('照片尺寸为空，请换一张。');
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  const outWidth = Math.max(1, Math.round(width * scale));
  const outHeight = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    release();
    throw new Error('当前浏览器无法处理照片。');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outWidth, outHeight);
  ctx.drawImage(source, 0, 0, outWidth, outHeight);
  release();

  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  if (dataUrl.length > 1_400_000) {
    throw new Error('照片压缩后仍然较大，请换一张分辨率更低的照片。');
  }
  return { dataUrl, width: outWidth, height: outHeight };
}

export async function readImageUrl(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('示例照片加载失败，请刷新后重试。');
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('示例照片读取失败，请刷新后重试。'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlBytes(dataUrl) {
  const base64 = String(dataUrl).split(',')[1] || '';
  return Math.floor(base64.length * 0.75);
}