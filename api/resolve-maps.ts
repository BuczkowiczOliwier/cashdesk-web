// Vercel Function: expands a short Google Maps link (maps.app.goo.gl / goo.gl/maps / g.page) to the
// full place URL, so the app can read the company name from „/maps/place/<name>/…”.
// Only these hosts are followed (no open proxy). GET /api/resolve-maps?url=https://maps.app.goo.gl/…

const SHORT_HOSTS = new Set(['maps.app.goo.gl', 'goo.gl', 'g.page'])
const MAX_REDIRECTS = 5

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=86400' } })

export async function GET(request: Request): Promise<Response> {
  const target = new URL(request.url).searchParams.get('url') ?? ''
  let current: URL
  try { current = new URL(target) } catch { return json({ error: 'invalid url' }, 400) }
  if (current.protocol !== 'https:' || !SHORT_HOSTS.has(current.hostname)) return json({ error: 'unsupported host' }, 400)

  for (let i = 0; i < MAX_REDIRECTS; i++) {
    const response = await fetch(current, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (compatible; CashDesk)' } })
    const location = response.headers.get('location')
    if (!location) break
    current = new URL(location, current)
    // Google's EU consent page carries the real address in its `continue` parameter.
    if (current.hostname.startsWith('consent.google')) {
      const next = current.searchParams.get('continue')
      if (next) current = new URL(next)
    }
    if (!SHORT_HOSTS.has(current.hostname)) break
  }
  return json({ url: current.href })
}
