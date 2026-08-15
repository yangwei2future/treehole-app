const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const TYPES = { jpeg:'jpg', png:'png', webp:'webp' };
const SIGNATURES = {
  jpeg: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  png: (bytes) => bytes.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])),
  webp: (bytes) => bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP',
};

class LocalMessageImageStore {
  constructor({ root }) { this.root = root; }

  async save(dataUrl) {
    const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!match) throw new Error('INVALID_MESSAGE_IMAGE_DATA');
    const bytes = Buffer.from(match[2], 'base64');
    if (!bytes.length || bytes.length > 3_000_000 || !SIGNATURES[match[1]](bytes)) throw new Error('INVALID_MESSAGE_IMAGE_SIZE');
    await fs.mkdir(this.root, { recursive:true });
    const filename = `${crypto.randomUUID()}.${TYPES[match[1]]}`;
    await fs.writeFile(path.join(this.root, filename), bytes, { flag:'wx' });
    return `/uploads/messages/${filename}`;
  }

  async remove(publicPath) {
    const filename = path.basename(String(publicPath || ''));
    if (!filename || publicPath !== `/uploads/messages/${filename}`) return;
    await fs.unlink(path.join(this.root, filename)).catch((error) => { if (error.code !== 'ENOENT') throw error; });
  }
}

module.exports = { LocalMessageImageStore };
