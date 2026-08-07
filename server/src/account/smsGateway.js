const crypto = require('node:crypto');

class DevelopmentSmsGateway {
  async sendCode() { return { code:String(crypto.randomInt(0,1000000)).padStart(6,'0'), providerMessageId:null }; }
}

module.exports={ DevelopmentSmsGateway };
