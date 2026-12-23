'use strict';

const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const isString = x => typeof x === 'string' && x.trim().length > 0;
const timestamp = x => typeof x === 'string' && /^\d+$/.test(x);
const media = new Set(['image','audio','video','document','sticker']);

/** Structural diagnostics, not an exhaustive Meta schema. Unknown extensions warn. */
function validate(payload) {
  const errors = [], warnings = [];
  const error = (path, message) => errors.push({path, message});
  const warn = (path, message) => warnings.push({path, message});
  const obj = (x,p) => isObject(x) || (error(p,'Expected an object'), false);
  const str = (x,p) => isString(x) || (error(p,'Expected a non-empty string'), false);
  const arr = (x,p,nonempty=true) => (Array.isArray(x) && (!nonempty || x.length > 0)) ||
    (error(p,nonempty ? 'Expected a non-empty array' : 'Expected an array'), false);
  const time = (x,p) => { if (!timestamp(x)) error(p,'Expected Unix seconds as a digit string'); };
  const counts = {entries:0, changes:0, messages:0, statuses:0};
  if (obj(payload,'$')) {
    if (payload.object !== 'whatsapp_business_account') error('$.object','Expected whatsapp_business_account');
    if (arr(payload.entry,'$.entry')) payload.entry.forEach((entry,i) => {
      const p = '$.entry['+i+']';
      counts.entries++;
      if (!obj(entry,p)) return;
      str(entry.id,p+'.id');
      if (!arr(entry.changes,p+'.changes')) return;
      entry.changes.forEach((change,j) => {
        const q = p+'.changes['+j+']';
        counts.changes++;
        if (!obj(change,q)) return;
        if (!str(change.field,q+'.field') || !obj(change.value,q+'.value')) return;
        if (change.field !== 'messages') {
          warn(q+'.field','Unrecognised or unsupported event field; only envelope checked');
          return;
        }
        const v = change.value, r = q+'.value';
        if (v.messaging_product !== 'whatsapp') error(r+'.messaging_product','Expected whatsapp');
        if (obj(v.metadata,r+'.metadata')) {
          str(v.metadata.phone_number_id,r+'.metadata.phone_number_id');
          str(v.metadata.display_phone_number,r+'.metadata.display_phone_number');
        }
        if (v.contacts !== undefined && arr(v.contacts,r+'.contacts',false)) v.contacts.forEach((c,k) => {
          const s = r+'.contacts['+k+']';
          if (obj(c,s)) str(c.wa_id,s+'.wa_id');
        });
        if (v.messages === undefined && v.statuses === undefined) warn(r,'No messages or statuses; event details not validated');
        if (v.messages !== undefined && arr(v.messages,r+'.messages')) v.messages.forEach((m,k) => {
          const s = r+'.messages['+k+']'; counts.messages++;
          if (!obj(m,s)) return;
          str(m.id,s+'.id'); str(m.from,s+'.from'); time(m.timestamp,s+'.timestamp');
          if (!str(m.type,s+'.type')) return;
          if (m.type === 'text') {
            if (obj(m.text,s+'.text')) str(m.text.body,s+'.text.body');
          } else if (m.type === 'interactive') {
            if (obj(m.interactive,s+'.interactive')) {
              const t = m.interactive.type;
              if (t === 'button_reply' || t === 'list_reply') {
                if (obj(m.interactive[t],s+'.interactive.'+t)) {
                  str(m.interactive[t].id,s+'.interactive.'+t+'.id');
                  str(m.interactive[t].title,s+'.interactive.'+t+'.title');
                }
              } else warn(s+'.interactive.type','Interactive subtype not validated');
            }
          } else if (media.has(m.type)) {
            if (obj(m[m.type],s+'.'+m.type)) str(m[m.type].id,s+'.'+m.type+'.id');
          } else if (m.type === 'button') {
            if (obj(m.button,s+'.button')) {str(m.button.payload,s+'.button.payload'); str(m.button.text,s+'.button.text');}
          } else if (m.type === 'location') {
            if (obj(m.location,s+'.location')) {
              for (const [key,max] of [['latitude',90],['longitude',180]]) {
                if (!Number.isFinite(m.location[key]) || Math.abs(m.location[key]) > max) error(s+'.location.'+key,'Coordinate out of range');
              }
            }
          } else warn(s+'.type','Message type not validated');
          if (m.referral !== undefined) obj(m.referral,s+'.referral');
        });
        if (v.statuses !== undefined && arr(v.statuses,r+'.statuses')) v.statuses.forEach((st,k) => {
          const s = r+'.statuses['+k+']'; counts.statuses++;
          if (!obj(st,s)) return;
          str(st.id,s+'.id'); str(st.recipient_id,s+'.recipient_id'); time(st.timestamp,s+'.timestamp');
          if (str(st.status,s+'.status') && !['sent','delivered','read','failed','deleted'].includes(st.status)) warn(s+'.status','Unknown status');
          if (st.status === 'failed' && !Array.isArray(st.errors)) warn(s+'.errors','Failed status has no errors array');
        });
      });
    });
  }
  return {valid: errors.length === 0, errors, warnings, counts};
}
module.exports = {validate};
