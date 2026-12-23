'use strict';
const {createHmac,timingSafeEqual} = require('node:crypto');

function sign(raw, secret) {
  if (typeof secret !== 'string' || !secret) throw new Error('An app secret is required');
  return 'sha256=' + createHmac('sha256',secret).update(raw).digest('hex');
}
function verify(raw, secret, signature) {
  if (typeof signature !== 'string' || !/^sha256=[a-f0-9]{64}$/i.test(signature) || !secret) return false;
  const expected = Buffer.from(sign(raw,secret).slice(7),'hex');
  return timingSafeEqual(expected,Buffer.from(signature.slice(7),'hex'));
}
function equalToken(a,b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !b) return false;
  const x=Buffer.from(a), y=Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x,y);
}
module.exports = {sign,verify,equalToken};
