const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const TYPES = { jpeg:'jpg', png:'png', webp:'webp' };

class LocalAvatarStore {
  constructor({ root }) { this.root = root; }

  async save(dataUrl) {
    const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!match) throw new Error('INVALID_AVATAR_DATA');
    const bytes = Buffer.from(match[2], 'base64');
    if (!bytes.length || bytes.length > 2000000) throw new Error('INVALID_AVATAR_SIZE');
    await fs.mkdir(this.root, { recursive:true });
    const filename = `${crypto.randomUUID()}.${TYPES[match[1]]}`;
    await fs.writeFile(path.join(this.root, filename), bytes, { flag:'wx' });
    return `/uploads/avatars/${filename}`;
  }

  async remove(publicPath) {
    const filename = path.basename(String(publicPath || ''));
    if (!filename || publicPath !== `/uploads/avatars/${filename}`) return;
    await fs.unlink(path.join(this.root, filename)).catch((error) => { if (error.code !== 'ENOENT') throw error; });
  }
}

module.exports = { LocalAvatarStore };
