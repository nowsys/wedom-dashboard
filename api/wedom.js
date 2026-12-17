// 웨돔 포지션 프록시: coinsect 페이지는 CORS가 없어 브라우저에서 직접 못 읽으므로
// Vercel 서버리스 함수에서 대신 읽어 JSON으로 돌려준다.
export default async function handler(req, res) {
  try {
    const r = await fetch("https://coinsect.io/indicators/positions/wedom", {
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    const page = await r.text();
    const text = page
      .replace(/<script.*?<\/script>|<style.*?<\/style>/gs, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
    const m = text.match(/현재 포지션\s+(.*?)\s+(\d{2}-\d{2} \d{2}:\d{2}) KST 기준/);
    if (!m) throw new Error("position section not found");
    const positions = [];
    const re = /([A-Z0-9]+USDT)\s+(롱|숏)\s+([\d,]+(?:\.\d+)?)\s+·\s+진입\s+([\d,]+(?:\.\d+)?)(?:\s+·\s+청산\s+([\d,]+(?:\.\d+)?))?/g;
    let g;
    while ((g = re.exec(m[1]))) {
      const entry = parseFloat(g[4].replace(/,/g, ""));
      const liq = g[5] ? parseFloat(g[5].replace(/,/g, "")) : null;
      positions.push({
        symbol: g[1],
        side: g[2] === "롱" ? 1 : -1,
        qty: parseFloat(g[3].replace(/,/g, "")),
        entry,
        liq,
        implied_lev: liq ? Math.round((1 / Math.abs(liq / entry - 1)) * 10) / 10 : null,
      });
    }
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=300");
    res.status(200).json({ ok: true, asof: m[2], positions });
  } catch (e) {
    res.status(502).json({ ok: false, error: String(e) });
  }
}
