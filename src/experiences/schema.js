export const record = value => value && typeof value === 'object' && !Array.isArray(value);
export const fields = (item, allowed) => record(item) && Object.keys(item).every(k => allowed.includes(k));
export const list = (items, valid) => Array.isArray(items) && items.length > 0 && items.every(valid);
export const text = value => typeof value === 'string' && value.trim().length > 0 && !/[\0\ud800-\udfff]/u.test(value);

const label = '[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?';
const https = new RegExp(String.raw`^https://${label}(?:\.${label})*(?:[/?#][^\s\\\x00-\x1f\x7f-\x9f<>"']*)?$`);

export function media(item) {
  if (!record(item) || !['image', 'video'].includes(item.type)) return false;
  const image = item.type === 'image', description = image ? 'alt' : 'transcript';
  const {src, caption} = item;
  if (!fields(item, ['type', 'src', description, 'caption']) || !text(item[description])
      || !text(src) || (caption !== undefined && !text(caption))) return false;
  if (https.test(src)) return true;
  const prefix = image ? /^data:image\/(png|jpeg|webp|gif);base64,/ : /^data:video\/(mp4|webm);base64,/;
  const data = src.slice(src.indexOf(',') + 1);
  return prefix.test(src) && data.length % 4 === 0 && /^[a-zA-Z0-9+/]+={0,2}$/.test(data);
}
