'use strict';
// Preserves the original GET challenge and POST callback routes, with no runtime dependencies.
const http = require('node:http');
const {validate} = require('./lib/validate');
const {verify,equalToken} = require('./lib/signature');

const loopback = new Set(['127.0.0.1','::1','localhost']);
function createServer({verifyToken, appSecret, allowUnsigned=false, strict=false, rawLogs=false, logger=console.log, maxBytes=1024*1024}={}) {
  if (!appSecret && !allowUnsigned) throw new Error('Set APP_SECRET or explicitly enable local unsigned mode');
  return http.createServer({requestTimeout:15000,headersTimeout:10000},async (req,res) => {
    const reply = (status,body='') => {
      res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
      res.end(body);
    };
    let url;
    try { url = new URL(req.url,'http://localhost'); } catch { return reply(400,'Bad URL'); }
    if (req.method === 'GET' && url.pathname === '/health') return reply(200,'ok');
    if (!['/','/webhook'].includes(url.pathname)) return reply(404,'Not found');
    if (req.method === 'GET') {
      const q=url.searchParams;
      if (q.get('hub.mode')==='subscribe' && q.has('hub.challenge') && equalToken(q.get('hub.verify_token'), verifyToken)) {
        logger('WEBHOOK VERIFIED'); return reply(200,q.get('hub.challenge'));
      }
      return reply(403,'Verification failed');
    }
    if (req.method !== 'POST') return reply(405,'Method not allowed');
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')) return reply(415,'Expected application/json');
    const chunks=[]; let size=0;
    try {
      // Consume incrementally, cap retained bytes and close on overflow.
      for await (const chunk of req) {
        size+=chunk.length;
        if (size>maxBytes) {res.setHeader('Connection','close'); reply(413,'Payload too large'); return;}
        chunks.push(chunk);
      }
      const raw=Buffer.concat(chunks);
      if (appSecret && !verify(raw,appSecret,req.headers['x-hub-signature-256'])) return reply(401,'Invalid signature');
      let payload;
      try {payload=JSON.parse(raw.toString('utf8'));} catch {return reply(400,'Invalid JSON');}
      const report=validate(payload);
      logger(JSON.stringify({receivedAt:new Date().toISOString(),...report}));
      if (rawLogs) logger(JSON.stringify(payload,null,2)); // explicit local opt-in; may include personal data
      return reply(strict && !report.valid ? 422 : 200);
    } catch {
      if (!res.headersSent && !res.destroyed) reply(400,'Incomplete or unreadable request');
    }
  });
}

if (require.main === module) {
  const host=process.env.HOST || '127.0.0.1';
  const port=Number(process.env.PORT || 3000);
  const appSecret=process.env.APP_SECRET;
  const allowUnsigned=process.env.ALLOW_UNSIGNED==='1';
  if (allowUnsigned && !loopback.has(host)) throw new Error('Unsigned mode must bind to loopback');
  if (!loopback.has(host) && !appSecret) throw new Error('APP_SECRET required outside loopback');
  if (!Number.isInteger(port)||port<1||port>65535) throw new Error('Invalid PORT');
  createServer({verifyToken:process.env.VERIFY_TOKEN,appSecret,allowUnsigned,
    strict:process.env.STRICT_VALIDATION==='1',rawLogs:process.env.RAW_LOGS==='1'}).listen(port,host,()=>{
      console.log('Webhook listener: http://'+host+':'+port);
    });
}
module.exports={createServer};
