const crypto = require('node:crypto');
const { AppError } = require('../errors');

function normalizePhone(value) {
  const compact = String(value || '').replace(/[\s-]/g, '');
  const local = compact.startsWith('+86') ? compact.slice(3) : compact.startsWith('86') ? compact.slice(2) : compact;
  if (!/^1\d{10}$/.test(local)) throw new AppError(422, 'VALIDATION_ERROR', '请输入有效的中国大陆手机号', { phone:['请输入 11 位手机号'] });
  return `+86${local}`;
}

function keyBuffer(value, purpose) {
  if (!value) throw new Error(`Missing ${purpose} key`);
  return crypto.createHash('sha256').update(String(value)).digest();
}

function createPhoneCrypto({ hmacKey, hmacKeys = {}, encryptionKey, hmacKeyVersion = 1, cipherKeyVersion = 1 }) {
  const currentVersion=String(hmacKeyVersion);
  const readableKeys={...hmacKeys,[currentVersion]:hmacKey};
  const hmacSecrets=new Map(Object.entries(readableKeys).map(([version,key])=>[String(version),keyBuffer(key,`phone HMAC ${version}`)]));
  const cipherSecret = keyBuffer(encryptionKey, 'phone encryption');
  const candidates=(phone)=>{
    const normalized=normalizePhone(phone);
    return [...hmacSecrets.entries()].map(([version,secret])=>({phoneHmacKeyVersion:version,phoneHmac:crypto.createHmac('sha256',secret).update(normalized).digest('hex')}));
  };
  return {
    normalize: normalizePhone,
    candidates,
    matches(phone,version,hmac){return candidates(phone).some((item)=>item.phoneHmacKeyVersion===String(version)&&item.phoneHmac===hmac);},
    protect(phone) {
      const normalized = normalizePhone(phone);
      const phoneHmac = crypto.createHmac('sha256', hmacSecrets.get(currentVersion)).update(normalized).digest('hex');
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', cipherSecret, iv);
      const encrypted = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      return {
        normalized,
        phoneHmac,
        phoneHmacKeyVersion:currentVersion,
        phoneCiphertext:Buffer.concat([iv, tag, encrypted]).toString('base64'),
        cipherKeyVersion,
      };
    },
    decrypt(payload) {
      const bytes = Buffer.from(payload, 'base64');
      if (bytes.length < 29) throw new Error('Invalid phone ciphertext');
      const decipher = crypto.createDecipheriv('aes-256-gcm', cipherSecret, bytes.subarray(0, 12));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
    },
  };
}

module.exports = { createPhoneCrypto, normalizePhone };
