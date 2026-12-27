import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import * as checkin from '../src/lib/checkin.ts'
import { isOrganizerPage, withoutLinkKey } from '../src/lib/private-link.ts'

const require = createRequire(import.meta.url)
const nextServer = require('next/server')

// Check-in on the organizer's private list (808 showcase, 29 and 30.12.2026): the rules, who is on an event's list,
// and the actual route handlers against an in-memory database and photo folder. Nothing here can reach a database.

const loadSource = (path, imports) => {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const exports = {}
  vm.runInNewContext(code, {
    exports, module: { exports }, URL, Uint8Array, console: { error() {} },
    process: { env: { ORGANIZER_LINK_SECRET: 'fixture-secret' } }, Buffer,
    require(name) {
      if (!Object.hasOwn(imports, name)) throw new Error(`Unexpected dependency of ${path}: ${name}`)
      return imports[name]
    },
  }, { filename: path })
  return exports
}
const plain = (v) => JSON.parse(JSON.stringify(v))

const BOYS = 'aaaaaaaa-1111-4111-8111-111111111111'
const GIRLS = 'aaaaaaaa-2222-4222-8222-222222222222'
const OTHER = 'aaaaaaaa-3333-4333-8333-333333333333'
const id = (n) => `bbbbbbbb-0000-4000-8000-00000000000${n}`
const JPEG = new Uint8Array([0xff, 0xd8, 0x11, 0x22, 0xff, 0xd9])

const world = ({ storageDown = false } = {}) => {
  const tables = {
    showcase_events: [
      { id: BOYS, slug: 'camp-boys', start_date: '2026-12-29' }, { id: GIRLS, slug: 'camp-girls', start_date: '2026-12-30' }, { id: OTHER, slug: 'other', start_date: '2026-12-31' },
    ],
    showcase_players: [
      { id: id(1), event_id: BOYS, name: 'Test One', created_by: 'registration', jersey_number: 7, payment_status: 'pending', parent_email: 'p1@example.test', parent_name: 'Parent One' },
      { id: id(2), event_id: BOYS, name: 'Test Two', created_by: 'registration', jersey_number: null, payment_status: 'pending', parent_email: null, parent_name: null },
      { id: id(3), event_id: GIRLS, name: 'Test Three', created_by: null, jersey_number: null, payment_status: 'paid', parent_email: null, parent_name: null },
      { id: id(4), event_id: OTHER, name: 'Test Four', created_by: 'invite', jersey_number: 7, payment_status: 'pending' },
      { id: id(5), event_id: OTHER, name: 'Test Five', created_by: 'invite', jersey_number: 8, payment_status: 'pending' },
    ],
    showcase_invites: [
      { id: 'i4', event_id: OTHER, player_id: id(4), status: 'accepted' }, { id: 'i5', event_id: OTHER, player_id: id(5), status: 'declined' },
    ],
  }
  const files = new Map()
  const storageCalls = []
  const query = (table) => {
    const filters = []
    let update = null
    let remove = false
    let columns = '*'
    let single = false
    const run = () => {
      let rows = tables[table].filter((r) => filters.every((f) => f(r)))
      if (update) rows.forEach((r) => Object.assign(r, update))
      if (remove) tables[table] = tables[table].filter((r) => !rows.includes(r))
      if (columns.includes('player:showcase_players(')) rows = rows.map((r) => ({ player_id: r.player_id, player: tables.showcase_players.find((p) => p.id === r.player_id) ?? null }))
      const data = rows.map((r) => ({ ...r }))
      return { data: single ? data[0] ?? null : data, error: null }
    }
    const chain = {
      select: (c) => { columns = c; return chain },
      update: (v) => { update = v; return chain },
      delete: () => { remove = true; return chain },
      eq: (c, v) => { filters.push((r) => r[c] === v); return chain },
      neq: (c, v) => { filters.push((r) => r[c] !== v); return chain },
      is: (c, v) => { filters.push((r) => (r[c] ?? null) === v); return chain },
      in: (c, list) => { filters.push((r) => list.includes(r[c])); return chain },
      not: (c) => { filters.push((r) => r[c] !== null); return chain },
      or: (expr) => { assert.equal(expr, 'created_by.is.null,created_by.neq.invite'); filters.push((r) => r.created_by !== 'invite'); return chain },
      order: () => chain,
      limit: () => chain,
      maybeSingle: () => { single = true; return chain },
      then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject),
    }
    return chain
  }
  const client = {
    from: query,
    storage: {
      from(bucket) {
        assert.equal(bucket, 'showcase-checkin')
        const down = async () => ({ data: null, error: { message: 'storage down' } })
        if (storageDown) return { list: down, upload: down, download: down, remove: down }
        return {
          list: async (folder) => ({ data: [...files].filter(([p]) => p.startsWith(`${folder}/`)).map(([p, f]) => ({ name: p.split('/')[1], updated_at: f.at })), error: null }),
          upload: async (path, bytes, options) => {
            storageCalls.push({ path, options })
            if (files.has(path) && !options.upsert) return { data: null, error: { message: 'The resource already exists' } }
            files.set(path, { bytes, at: `t${storageCalls.length}` })
            return { data: {}, error: null }
          },
          download: async (path) => (files.has(path) ? { data: new Blob([files.get(path).bytes]), error: null } : { data: null, error: { message: 'not found' } }),
          remove: async (paths) => { paths.forEach((p) => files.delete(p)); return { data: [], error: null } },
        }
      },
    },
  }
  const admin = { createAdminClient: () => client }
  const link = loadSource('../src/lib/organizer-link.ts', {
    crypto: require('node:crypto'),
    '@/lib/event-overrides': { getEventOverride: (slug) => (slug.startsWith('camp-') ? { days: [{ slug: 'camp-boys' }, { slug: 'camp-girls' }] } : {}) },
  })
  const photo = loadSource('../src/lib/checkin-photo.ts', { 'next/server': nextServer })
  const roster = loadSource('../src/lib/event-roster.ts', {})
  const access = loadSource('../src/lib/organizer-player.ts', { 'next/server': nextServer, '@/lib/supabase-admin': admin, '@/lib/organizer-link': link, '@/lib/checkin': checkin })
  const shared = { 'next/server': nextServer, '@/lib/organizer-player': access, '@/lib/checkin': checkin, '@/lib/checkin-photo': photo }
  return {
    files, storageCalls, tables, client, roster, link, key: link.organizerKey('camp-boys'),
    player: loadSource('../src/app/api/organizer/[slug]/players/[id]/route.ts', shared),
    photoRoute: loadSource('../src/app/api/organizer/[slug]/players/[id]/photo/route.ts', shared),
    list: loadSource('../src/app/api/organizer/[slug]/route.ts', {
      'next/server': nextServer, '@/lib/supabase-admin': admin, '@/lib/organizer-link': link, '@/lib/checkin-photo': photo,
      '@/lib/event-overrides': { getEventOverride: () => ({}) },
    }),
    adminPlayer: loadSource('../src/app/api/admin/players/[id]/route.ts', {
      'next/server': nextServer, '@/lib/supabase-admin': admin, '@/lib/admin-auth': { adminAuthError: () => null }, '@/lib/checkin-photo': photo,
    }),
  }
}

const ORIGIN = 'https://coordinator.example'
const call = (handler, playerId, key, init = {}, slug = 'camp-boys') =>
  handler(new nextServer.NextRequest(`${ORIGIN}/api/organizer/${slug}/players/${playerId}?key=${key}`, init), { params: Promise.resolve({ slug, id: playerId }) })
const patch = (w, playerId, body, key = w.key) => call(w.player.PATCH, playerId, key, { method: 'PATCH', body: JSON.stringify(body) })
const post = (w, playerId, bytes, key = w.key) => call(w.photoRoute.POST, playerId, key, { method: 'POST', body: bytes })
const list = async (w, slug = 'camp-boys') =>
  (await w.list.GET(new nextServer.NextRequest(`${ORIGIN}/api/organizer/${slug}?key=${w.link.organizerKey(slug)}`), { params: Promise.resolve({ slug }) })).json()
const del = (w, playerId) =>
  w.adminPlayer.DELETE(new nextServer.NextRequest(`${ORIGIN}/api/admin/players/${playerId}`, { method: 'DELETE' }), { params: Promise.resolve({ id: playerId }) })

test('what the private link may change: paid, shirt number and a complete parent contact, nothing else', () => {
  const parse = checkin.parseCheckinChange
  assert.deepEqual(parse({ payment_status: 'paid' }), { values: { payment_status: 'paid' } })
  assert.deepEqual(parse({ jersey_number: 0 }), { values: { jersey_number: 0 } })
  assert.deepEqual(parse({ jersey_number: null }), { values: { jersey_number: null } })
  assert.deepEqual(parse({ parent_name: ' Example Parent ', parent_email: ' p@example.test ', parent_phone: ' ' }),
    { values: { parent_name: 'Example Parent', parent_email: 'p@example.test', parent_phone: null } })
  for (const bad of [
    null, [], {}, 'x', { name: 'New' }, { payment_status: 'paid', email: 'x@example.test' }, { payment_status: 'free' },
    { jersey_number: 100 }, { jersey_number: -1 }, { jersey_number: 1.5 }, { jersey_number: '7' },
    { parent_name: 'Only a name' }, { parent_email: 'p@example.test' }, { parent_name: 'A', parent_email: 'no mail' }, { parent_phone: '1' },
    { parent_name: 'A', parent_email: 'p@example.test', parent_phone: '1'.repeat(41) },
  ]) assert.ok('error' in parse(bad), JSON.stringify(bad))
})

test('typed shirt numbers', () => {
  for (const [typed, value] of [['7', 7], [' 07 ', 7], ['#12', 12], ['0', 0], ['', null], ['  ', null]]) assert.deepEqual(checkin.parseShirtNumber(typed), { value }, typed)
  for (const bad of ['100', '-1', '1.5', 'x']) assert.ok('error' in checkin.parseShirtNumber(bad), bad)
})

test('the Tests page lists accepted invites and direct sign-ups, not a declined invite, not another event', async () => {
  const w = world()
  const names = async (event) => plain((await w.roster.loadRoster(w.client, event, 'id, name')).players.map((p) => p.name))
  assert.deepEqual(await names(BOYS), ['Test One', 'Test Two'])
  assert.deepEqual(await names(GIRLS), ['Test Three'], 'added by staff')
  assert.deepEqual(await names(OTHER), ['Test Four'])
  const on = async (event, player) => (await w.roster.isOnRoster(w.client, event, player)).onRoster
  assert.deepEqual([await on(BOYS, id(1)), await on(OTHER, id(4)), await on(OTHER, id(5)), await on(GIRLS, id(1))], [true, true, false, false])
})

test('the private link reaches only its own events: wrong key, foreign player and bad id are refused, nothing changes', async () => {
  const w = world()
  const before = plain(w.tables)
  assert.equal((await patch(w, id(1), { payment_status: 'paid' }, 'wrong')).status, 403)
  assert.equal((await patch(w, id(4), { payment_status: 'paid' })).status, 404)
  assert.equal((await patch(w, 'x', { payment_status: 'paid' })).status, 404)
  assert.equal((await post(w, id(1), JPEG, 'wrong')).status, 403)
  assert.equal((await post(w, id(4), JPEG)).status, 404)
  assert.equal((await call(w.photoRoute.GET, id(1), 'wrong')).status, 403)
  assert.equal((await call(w.photoRoute.DELETE, id(4), w.key, { method: 'DELETE' })).status, 404)
  assert.equal((await patch(w, id(3), { payment_status: 'pending' })).status, 200, 'the other day of the same camp')
  w.tables.showcase_players[2].payment_status = 'paid'
  delete w.tables.showcase_players[2].updated_at
  assert.deepEqual(plain(w.tables), before)
  assert.equal(w.files.size, 0)
})

test('check-in: shirt number once per day, parent contact and paid are saved; other fields are refused', async () => {
  const w = world()
  const row = (n) => w.tables.showcase_players.find((p) => p.id === id(n))
  const taken = await patch(w, id(2), { jersey_number: 7 })
  assert.deepEqual([taken.status, (await taken.json()).error], [409, 'Number 7 is already taken by Test One'])
  assert.equal(row(2).jersey_number, null)
  assert.equal((await patch(w, id(3), { jersey_number: 7 })).status, 200, 'the other day has its own numbers')
  assert.equal((await patch(w, id(1), { jersey_number: 7 })).status, 200, 'his own number again')
  const saved = await patch(w, id(2), { jersey_number: 9 })
  assert.deepEqual(await saved.json(), { jersey_number: 9 }, 'only what was changed comes back')
  assert.equal((await patch(w, id(2), { parent_name: 'Example Parent', parent_email: 'p2@example.test', parent_phone: '' })).status, 200)
  assert.deepEqual([row(2).jersey_number, row(2).parent_name, row(2).parent_email, row(2).parent_phone], [9, 'Example Parent', 'p2@example.test', null])
  assert.equal((await patch(w, id(2), { name: 'Other' })).status, 400)
  assert.equal((await patch(w, id(2), { event_id: OTHER })).status, 400)
  assert.equal(row(2).name, 'Test Two')
})

test('the key of the private link stays out of error reports and page statistics', () => {
  assert.ok(isOrganizerPage('/event/camp-boys/organizer') && isOrganizerPage('/event/camp-boys/organizer/'))
  for (const p of ['/', '/event/camp-boys', '/event/camp-boys/organizer/x', '/invites/tests']) assert.ok(!isOrganizerPage(p), p)
  const loop = {}
  loop.self = loop
  const event = {
    request: { url: 'https://c.example/api/organizer/x?key=SECRET-1_a&v=2', query_string: 'v=2&key=SECRET-1_a' },
    spans: [{ data: { 'http.query': '?key=SECRET-1_a', url: 'https://c.example/?next=%3Fkey%3DSECRET-1_a' } }], monkey: 'key', sdkProcessingMetadata: loop,
  }
  const clean = withoutLinkKey(event)
  assert.equal(clean.sdkProcessingMetadata, loop)
  assert.ok(!JSON.stringify({ ...clean, sdkProcessingMetadata: null }).includes('SECRET'))
  assert.equal(clean.request.url, 'https://c.example/api/organizer/x?key=removed&v=2')
  for (const file of ['sentry.server.config.ts', 'sentry.edge.config.ts']) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
    assert.match(source, /beforeSend: withoutLinkKey,\s+beforeSendTransaction: withoutLinkKey/)
  }
  assert.match(readFileSync(new URL('../instrumentation-client.ts', import.meta.url), 'utf8'), /enabled: isMeasured &&[\s\S]+if \(isMeasured && posthogKey\)/)
})

test('photo: saved in the private folder, served only with the key, replaced and removed', async () => {
  const w = world()
  assert.equal((await post(w, id(1), new Uint8Array([1, 2, 3, 4, 5]))).status, 400, 'not a photo')
  assert.equal((await post(w, id(1), JPEG.subarray(0, 5))).status, 400, 'cut off on the way')
  assert.equal((await post(w, id(1), new Uint8Array(2 * 1024 * 1024 + 1).fill(0xff))).status, 413)
  assert.equal(w.files.size, 0)

  const res = await post(w, id(1), JPEG)
  assert.equal(res.status, 200)
  assert.ok((await res.json()).photo)
  assert.deepEqual(plain(w.storageCalls[0]), { path: `${BOYS}/${id(1)}.jpg`, options: { contentType: 'image/jpeg', upsert: true, cacheControl: '0' } })
  const served = await call(w.photoRoute.GET, id(1), w.key)
  assert.deepEqual([served.status, served.headers.get('content-type'), served.headers.get('cache-control')], [200, 'image/jpeg', 'private, no-store'])
  assert.deepEqual([...new Uint8Array(await served.arrayBuffer())], [...JPEG])
  const shown = await list(w)
  assert.deepEqual(shown.events.map((e) => e.players.map((p) => [p.name, p.photo])), [[['Test One', 't1'], ['Test Two', null]], [['Test Three', null]]])
  assert.equal(shown.photosFailed, false)

  const retake = new Uint8Array([0xff, 0xd8, 0x33, 0xff, 0xd9])
  assert.equal((await post(w, id(1), retake)).status, 200)
  assert.deepEqual([...w.files.values()].map((f) => [...f.bytes]), [[...retake]], 'a retake replaces the photo')
  assert.deepEqual(await (await call(w.photoRoute.DELETE, id(1), w.key, { method: 'DELETE' })).json(), { photo: null })
  assert.equal(w.files.size, 0)
  assert.equal((await call(w.photoRoute.GET, id(1), w.key)).status, 404)
})

test('when the photo folder does not answer, the list still loads and says so', async () => {
  const w = world({ storageDown: true })
  const shown = await list(w)
  assert.equal(shown.photosFailed, true)
  assert.equal(shown.events[0].players.length, 2)
  assert.equal((await post(w, id(1), JPEG)).status, 500)
})

test('deleting a player: the photo goes first, and if it cannot be removed nothing is deleted', async () => {
  const w = world()
  await post(w, id(1), JPEG)
  assert.equal((await del(w, id(1))).status, 200)
  assert.equal(w.files.size, 0)
  assert.ok(!w.tables.showcase_players.some((p) => p.id === id(1)))
  const down = world({ storageDown: true })
  assert.equal((await del(down, id(1))).status, 500)
  assert.ok(down.tables.showcase_players.some((p) => p.id === id(1)))
})

test('the photo folder is private, small photos only, and opens to nobody but the server', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261227000001_showcase_checkin_photos.sql', import.meta.url), 'utf8')
  const live = sql.split('\n').filter((l) => !l.startsWith('--')).join('\n')
  assert.match(live, /values \('showcase-checkin', 'showcase-checkin', false, 2097152, array\['image\/jpeg'\]\)/)
  assert.doesNotMatch(live, /policy|grant|alter|drop|update|delete/i)
})
