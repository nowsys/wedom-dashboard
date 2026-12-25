import { verify } from 'node:crypto';
import { getCache } from '@vercel/functions';

const pub = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAIbodKD6DSPRKsMJFmfDmKjorw+3vBUDjqia9p0WmC6s=
-----END PUBLIC KEY-----
`;
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).end();
  const raw=req.body;
  if(typeof raw!=='string'||raw.length>5000||
     !verify(null,Buffer.from(raw),pub,Buffer.from(req.headers['x-signature']||'','base64')))
    return res.status(403).end();
  const d=JSON.parse(raw);
  if(!Number.isSafeInteger(d.sent)||Math.abs(Date.now()-d.sent)>120000||
     !Number.isSafeInteger(d.start)||!Number.isSafeInteger(d.at)||d.at<d.start||d.at>d.sent+5000)
    return res.status(400).end();
  const cache=getCache(),key='progress-v1-'+d.start;
  const old=await cache.get(key);
  if(old&&(old.at>d.at||old.completed>d.completed))return res.status(409).end();
  await cache.set(key,d,{ttl:604800});
  return res.status(200).json({at:d.at,completed:d.completed});
}
