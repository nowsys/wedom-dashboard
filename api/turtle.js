import { verify } from 'node:crypto';
import { getCache, waitUntil } from '@vercel/functions';

const pub = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA/HOyDR3HRabngXQPIvFn486GL8nq/SBKp0xgsKMkDbg=
-----END PUBLIC KEY-----`;
const name = 'turtle-match-v1';
// Disposable display history. Never block acceptance of an authenticated snapshot.
const historyKey = d => 'turtle-archive-v1-'+d.start;
const hour = 3600000;
async function record(cache,d,old) {
  const fresh = !old || old.start !== d.start;
  const events = [];
  if (!fresh) {
    d.accounts.forEach((a,i)=>{
      const b=old.accounts[i], n=i?55:40;
      if(a.signals>b.signals) events.push([d.at,n,'signal',a.signals-b.signals]);
      if(a.gaps>b.gaps) events.push([d.at,n,'gap',a.gaps-b.gaps]);
      if(a.ready && !a.frozen.length && (a.gaps>b.gaps || b.frozen.length || !b.ready))
        events.push([d.at,n,'ready',0]);
    });
  }
  if(!fresh && !events.length && d.recent.length===old.recent.length &&
      d.accounts.every((a,i)=>a.fills===old.accounts[i].fills) &&
      Math.floor(d.at/hour)===Math.floor(old.at/hour)) return;
  const h=await cache.get(historyKey(d)) || {curve:[],events:[],fills:[]};
  const m=new Map();
  for(const row of [...h.curve,...d.curve]) {
    const bucket=row[0]<d.at-32*24*hour?24*hour:hour;
    m.set(Math.floor(row[0]/bucket)*bucket,row);
  }
  h.curve=[...m.values()].sort((a,b)=>a[0]-b[0]).slice(-2400);
  h.events=[...h.events,...events].slice(-200);
  const fills=new Map([...h.fills,...d.recent].map(f=>[JSON.stringify(f),f]));
  h.fills=[...fills.values()].slice(-400);
  await cache.set(historyKey(d),h,{ttl:2592000});
}
export default async function handler(req, res) {
  res.setHeader('Cache-Control','no-store');
  if (req.method === 'POST') {
    const raw = req.body;
    if (typeof raw !== 'string' || raw.length > 40000 ||
        !verify(null,Buffer.from(raw),pub,Buffer.from(req.headers['x-signature'] || '', 'base64'))) {
      return res.status(403).end();
    }
    const d = JSON.parse(raw);
    if (!Array.isArray(d.accounts) || !Number.isSafeInteger(d.at) || Math.abs(Date.now()-d.at)>60000) return res.status(400).end();
    const cache = getCache();
    const old = await cache.get(name);
    if (!old || old.at < d.at) {
      await cache.set(name,d,{ttl:3600});
      waitUntil(record(cache,d,old).catch(()=>console.warn('Comparison history unavailable')));
    }
    return res.status(200).json({at:d.at});
  }
  if (req.method !== 'GET') return res.status(405).end();
  const data = await getCache().get(name);
  if(data && req.query.history==='1'){
    const history=await getCache().get(historyKey(data)).catch(()=>null);
    const feed=await getCache().get('turtle-execution-v1').catch(()=>null);
    const executions=feed?.start===data.start ? feed : null;
    const progress=await getCache().get('progress-v1-'+data.start).catch(()=>null);
    return res.status(200).json({...data,history,executions,progress});
  }
  return data ? res.status(200).json(data) : res.status(503).json({waiting:true});
}
