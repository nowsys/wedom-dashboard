import { verify } from 'node:crypto';
import { getCache } from '@vercel/functions';

const pub = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA/HOyDR3HRabngXQPIvFn486GL8nq/SBKp0xgsKMkDbg=
-----END PUBLIC KEY-----`;
const name = 'turtle-match-v1';
export default async function handler(req, res) {
  res.setHeader('Cache-Control','no-store');
  if (req.method === 'POST') {
    const raw = req.body;
    if (typeof raw !== 'string' || raw.length > 40000 ||
        !verify(null,Buffer.from(raw),pub,Buffer.from(req.headers['x-signature'] || '', 'base64'))) {
      return res.status(403).end();
    }
    const d = JSON.parse(raw);
    if (!Number.isSafeInteger(d.at) || Math.abs(Date.now()-d.at)>60000) return res.status(400).end();
    const cache = getCache();
    const old = await cache.get(name);
    if (!old || old.at < d.at) await cache.set(name,d,{ttl:3600});
    return res.status(200).json({at:d.at});
  }
  if (req.method !== 'GET') return res.status(405).end();
  const data = await getCache().get(name);
  return data ? res.status(200).json(data) : res.status(503).json({waiting:true});
}
