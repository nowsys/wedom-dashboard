import { verify } from 'node:crypto';
import { getCache } from '@vercel/functions';

const pub = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA/HOyDR3HRabngXQPIvFn486GL8nq/SBKp0xgsKMkDbg=
-----END PUBLIC KEY-----`;
const key='turtle-execution-v1';
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(req.method==='GET'){
    const data=await getCache().get(key);
    return data ? res.status(200).json(data) : res.status(503).json({waiting:true});
  }
  if(req.method!=='POST')return res.status(405).end();
  const raw=req.body;
  if(typeof raw!=='string'||raw.length>160000||
     !verify(null,Buffer.from(raw),pub,Buffer.from(req.headers['x-signature']||'','base64')))
    return res.status(403).end();
  const d=JSON.parse(raw);
  if(d.kind!=='execution-v1'||!Number.isSafeInteger(d.at)||Math.abs(Date.now()-d.at)>60000)
    return res.status(400).end();
  const cache=getCache();
  const old=await cache.get(key);
  if(!old||old.at<d.at)await cache.set(key,d,{ttl:3600});
  return res.status(200).json({kind:d.kind,at:d.at});
}
