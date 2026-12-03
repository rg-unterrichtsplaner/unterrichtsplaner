/* Pure sync decisions, independently testable. */
(function(root){
  'use strict';
  function canonical(v){if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}'}
  function same(a,b){return canonical(a)===canonical(b)}
  function decide(local,remote,base){
    if(!remote){if(base)return 'conflict';return 'create'}
    if(same(local,remote.payload))return 'ack';
    if(!base)return 'conflict';
    const lc=!same(local,base.payload), rc=remote.id!==base.id||remote.revision!==base.revision;
    if(!lc)return 'pull';if(!rc)return 'push';return 'conflict';
  }
  root.PlannerSyncCore={canonical,same,decide};
  if(typeof module!=='undefined')module.exports=root.PlannerSyncCore;
})(globalThis);
