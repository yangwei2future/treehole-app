const crypto = require('crypto');
const { AppError, validation } = require('../errors');

const normalizeText = (value) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
const contentPatterns = [/\b1[3-9]\d{9}\b/, /(?:https?:\/\/|www\.)/i, /(?:微信|vx|wechat|qq)\s*[:：]?\s*[a-z0-9_-]{5,}/i];
const mediaPatterns = [/(?:data|blob):/i, /(?:https?:\/\/|www\.)/i];

function guardedText(value, field, min, max) {
  const text = normalizeText(value);
  if (text.length < min || text.length > max) throw validation({ [field]: [`请输入 ${min}–${max} 个字符`] });
  if (contentPatterns.some((pattern) => pattern.test(text))) throw validation({ [field]: ['请移除联系方式或外部链接'] }, '内容包含不允许公开分享的信息');
  return text;
}

function nicknameText(value) {
  if (typeof value !== 'string' || /[\r\n\t\u0000-\u001f\u007f]/u.test(value)) {
    throw validation({ nickname:['昵称仅支持单行文字和表情'] });
  }
  const text = value.trim().normalize('NFC');
  if (text.length < 1 || text.length > 20) throw validation({ nickname:['昵称需要 1–20 个字符'] });
  if (mediaPatterns.some((pattern) => pattern.test(text))) {
    throw validation({ nickname:['昵称不能包含图片、音频或外部链接'] });
  }
  return text;
}

function requireIdempotencyKey(req) {
  const key = req.get('Idempotency-Key');
  if (!key || key.length > 128) throw new AppError(422, 'IDEMPOTENCY_KEY_REQUIRED', '需要有效的 Idempotency-Key');
  return key;
}

const canonicalHash = (body) => crypto.createHash('sha256').update(JSON.stringify(sortObject(body))).digest('hex');
function sortObject(value) {
  if (Array.isArray(value)) return value.map(sortObject);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortObject(value[key])]));
  return value;
}

const encodeCursor = (payload) => Buffer.from(JSON.stringify(payload)).toString('base64url');
function decodeCursor(value) {
  if (!value) return null;
  try { return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')); } catch { throw validation({ cursor: ['游标无效'] }); }
}

function redactReportSnapshot(value) {
  return normalizeText(value).replace(/\b1[3-9]\d{9}\b/g, '[已隐藏]').replace(/(?:https?:\/\/|www\.)\S+/gi, '[已隐藏]').slice(0, 500);
}

module.exports = { guardedText, nicknameText, normalizeText, requireIdempotencyKey, canonicalHash, encodeCursor, decodeCursor, redactReportSnapshot };
