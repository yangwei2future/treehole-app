const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const fileQueues = new Map();

async function exclusive(file, work) {
  const prior=fileQueues.get(file)||Promise.resolve();
  let release;
  const current=new Promise((resolve)=>{release=resolve;});
  const queued=prior.then(()=>current);
  fileQueues.set(file,queued);
  await prior;
  try{return await work();}finally{release();if(fileQueues.get(file)===queued)fileQueues.delete(file);}
}

function canonical(command) {
  return JSON.stringify({
    command_id:String(command.command_id),
    account_id:String(command.account_id),
    deletion_generation:Number(command.deletion_generation),
    request_kind:String(command.request_kind),
    requested_at:new Date(command.requested_at).toISOString(),
    phone_ban_hmac:command.phone_ban_hmac || null,
    phone_ban_hmac_key_version:command.phone_ban_hmac_key_version || null,
  });
}

class LocalSignedFileDeletionLedger {
  constructor({ file, signingKey }) {
    if (!file || !signingKey) throw new Error('Local deletion ledger requires file and signing key');
    this.file=file;
    this.signingKey=signingKey;
  }

  async append(command) {
    return exclusive(this.file,async()=>{
    const body=canonical(command);
    const signature=crypto.createHmac('sha256',this.signingKey).update(body).digest('hex');
    await fs.mkdir(path.dirname(this.file),{recursive:true});
    let existing='';
    try { existing=await fs.readFile(this.file,'utf8'); } catch(error) { if(error.code!=='ENOENT') throw error; }
    for (const line of existing.split('\n').filter(Boolean)) {
      const row=JSON.parse(line);
      const expected=crypto.createHmac('sha256',this.signingKey).update(String(row.body)).digest('hex');
      if(row.signature!==expected)throw new Error('Deletion ledger integrity check failed');
      if(row.command_id===String(command.command_id)) {
        if(row.body!==body||row.signature!==signature) throw new Error('Deletion ledger command id conflict');
        return { commandId:row.command_id, confirmedAt:row.confirmed_at, replayed:true };
      }
    }
    const confirmedAt=new Date().toISOString();
    const record=JSON.stringify({command_id:String(command.command_id),body,signature,confirmed_at:confirmedAt});
    const handle=await fs.open(this.file,'a',0o600);
    try { await handle.appendFile(`${record}\n`,'utf8'); await handle.sync(); } finally { await handle.close(); }
    return { commandId:String(command.command_id), confirmedAt, replayed:false };
    });
  }
}

class ExternalHttpDeletionLedger {
  constructor({ url, signingKey, fetchImpl=globalThis.fetch, timeoutMs=10_000 }) {
    if(!url||!signingKey||typeof fetchImpl!=='function') throw new Error('External deletion ledger is not configured');
    this.url=url; this.signingKey=signingKey; this.fetchImpl=fetchImpl;this.timeoutMs=timeoutMs;
  }
  async append(command) {
    const body=canonical(command);
    const signature=crypto.createHmac('sha256',this.signingKey).update(body).digest('hex');
    const response=await this.fetchImpl(this.url,{method:'POST',headers:{'content-type':'application/json','x-treehole-ledger-signature':signature,'idempotency-key':String(command.command_id)},body,signal:AbortSignal.timeout(this.timeoutMs)});
    if(!response.ok) throw new Error(`External deletion ledger rejected command (${response.status})`);
    const result=await response.json();
    if(result?.command_id!==String(command.command_id)||!result?.confirmed_at) throw new Error('External deletion ledger returned an invalid confirmation');
    return { commandId:result.command_id,confirmedAt:result.confirmed_at,replayed:Boolean(result.replayed) };
  }
}

function createDeletionLedger(config, options={}) {
  if(config.deletionLedgerMode==='external') return new ExternalHttpDeletionLedger({url:config.deletionLedgerUrl,signingKey:config.deletionLedgerSigningKey,fetchImpl:options.fetchImpl,timeoutMs:config.deletionLedgerTimeoutMs});
  if(config.nodeEnv==='production') throw new Error('Production requires an external deletion ledger');
  return new LocalSignedFileDeletionLedger({file:config.deletionLedgerFile,signingKey:config.deletionLedgerSigningKey});
}

module.exports={ LocalSignedFileDeletionLedger, ExternalHttpDeletionLedger, createDeletionLedger };
