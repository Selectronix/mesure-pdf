/* Mesure PDF — plans partagés en direct (Sélectronix)
   Les plans, dessins et pointeurs passent par Firebase Realtime Database.
   La liste des plans partagés est gardée par le script Google (accès avec nom + code). */
{
const MP = window.MP, S = MP.S, H = MP.H, $ = MP.$;

/* Rempli après la création du projet Firebase « selectronix-plans ». */
const FB_CONFIG = {
  apiKey: 'AIzaSyAjYwDIru9mzw5TogNO8wnMG2t-SiATHVQ',
  authDomain: 'selectronix-plans.firebaseapp.com',
  databaseURL: 'https://selectronix-plans-default-rtdb.firebaseio.com',
  projectId: 'selectronix-plans',
  appId: '1:644971921332:web:4fcd063d70058439553ce1'
};

const API = 'https://script.google.com/macros/s/AKfycbwuhipD8Yrh1ipmfRlpBz8WVnb93vZpa-RWKJ2B6_9w8c5hkeBXI0kquXE0Ha-FAPkP2w/exec';
const run = (fn, ...a) => fetch(API, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({fn, args: a})})
  .then(r => { if (!r.ok) throw new Error('reseau'); return r.json(); })
  .then(r => { if (r.err) throw new Error(r.err); return r.ok; });
const store = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const PAL = ['#d7262e', '#1f6feb', '#0a8f5b', '#c26a00', '#7a3cff', '#e0287d', '#00838f', '#6d4c41'];
const couleur = n => { let h = 0; for (const c of String(n)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PAL[h % PAL.length]; };
const CHUNK = 512 * 1024, MAXB = 40 * 1024 * 1024;
const r1 = v => Math.round(v * 10) / 10;

/* ---------- base de données : Firebase, ou imitation locale pour les essais (#essai) ---------- */
function fbDB() {
  firebase.initializeApp(FB_CONFIG);
  const db = firebase.database();
  return {
    async init() { const c = await firebase.auth().signInAnonymously(); return c.user.uid; },
    on(p, ev, cb) { const r = db.ref(p), f = s => cb(s.key, s.val()); r.on(ev, f); return () => r.off(ev, f); },
    get: p => db.ref(p).get().then(s => s.val()),
    set: (p, v) => db.ref(p).set(v),
    update: (p, v) => db.ref(p).update(v),
    remove: p => db.ref(p).remove(),
    onDisc: p => db.ref(p).onDisconnect().remove(),
    offDisc: p => db.ref(p).onDisconnect().cancel()
  };
}
function fakeDB() {
  let tree = {}; const ls = [], disc = new Set(), bc = new BroadcastChannel('mesurepdf-essai');
  const parts = p => p.split('/').filter(Boolean);
  const clone = v => v == null ? null : JSON.parse(JSON.stringify(v));
  const getv = p => { let n = tree; for (const k of parts(p)) { if (n == null || typeof n !== 'object') return null; n = n[k]; } return n === undefined ? null : clone(n); };
  const setv = (p, v) => { const ks = parts(p); let n = tree; for (const k of ks.slice(0, -1)) { if (typeof n[k] !== 'object' || n[k] === null) n[k] = {}; n = n[k]; } const l = ks[ks.length - 1]; if (v == null) delete n[l]; else n[l] = clone(v); };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const op = (o, remote) => {
    const before = ls.map(l => getv(l.p));
    if (o.t === 'set') setv(o.p, o.v); else for (const k in o.v) setv(o.p + '/' + k, o.v[k]);
    ls.slice().forEach((l, i) => {
      const now = getv(l.p), was = before[i]; if (same(now, was)) return;
      if (l.ev === 'value') return l.cb(parts(l.p).pop(), now);
      const a = was || {}, b = now || {};
      for (const k in b) { if (!(k in a)) { if (l.ev === 'child_added') l.cb(k, b[k]); } else if (!same(a[k], b[k]) && l.ev === 'child_changed') l.cb(k, b[k]); }
      for (const k in a) if (!(k in b) && l.ev === 'child_removed') l.cb(k, a[k]);
    });
    if (!remote) bc.postMessage({op: o});
  };
  bc.onmessage = e => { const d = e.data; if (d.op) op(d.op, true); else if (d.hello) bc.postMessage({state: tree}); else if (d.state && !Object.keys(tree).length) tree = d.state; };
  addEventListener('pagehide', () => disc.forEach(p => op({t: 'set', p, v: null})));
  return {
    async init() { bc.postMessage({hello: 1}); await new Promise(r => setTimeout(r, 400)); return 'u' + Math.random().toString(36).slice(2, 10); },
    on(p, ev, cb) { const l = {p, ev, cb}; ls.push(l); const v = getv(p); if (ev === 'value') cb(parts(p).pop(), v); else if (ev === 'child_added' && v) for (const k in v) cb(k, v[k]); return () => { const i = ls.indexOf(l); if (i >= 0) ls.splice(i, 1); }; },
    get: async p => getv(p), set: async (p, v) => op({t: 'set', p, v}), update: async (p, v) => op({t: 'update', p, v}),
    remove: async p => op({t: 'set', p, v: null}), onDisc: p => disc.add(p), offDisc: p => disc.delete(p)
  };
}
const ESSAI = /essai/.test(location.hash);
let DB = null, AUTH = null;
async function base() {
  if (!DB) {
    if (ESSAI) DB = fakeDB();
    else if (FB_CONFIG && window.firebase) DB = fbDB();
    else throw new Error('Le partage n\'est pas encore activé (Firebase à configurer).');
    AUTH = await DB.init();
  }
  return DB;
}

/* ---------- utilitaires ---------- */
const sid = () => { const a = new Uint8Array(24); crypto.getRandomValues(a); return Array.from(a, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''); };
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
function busy(t) { const b = $('busy'); if (t) { b.textContent = t; b.classList.add('on'); } else b.classList.remove('on'); }
function clean(m) {
  const o = {id: m.id, type: m.type, page: m.page, name: String(m.name || '').slice(0, 200), uid: m.uid || '', par: m.par || '', t: m.t || Date.now(),
    pts: m.pts.map(p => ({x: r1(p.x), y: r1(p.y)}))};
  if (m.coul) o.coul = m.coul;
  return o;
}
function throttle(fn, ms) { let last = 0, tm = 0, args; return (...a) => { args = a; const now = Date.now(); if (now - last >= ms) { last = now; fn(...args); } else { clearTimeout(tm); tm = setTimeout(() => { last = Date.now(); fn(...args); }, ms - (now - last)); } }; }
const moi = () => ({nom: store('mesurepdf:nom') || 'Moi', coul: couleur(store('mesurepdf:nom') || 'Moi')});

/* ---------- partager le plan ouvert ---------- */
async function partager(titre) {
  if (!S.pdf || !S.bytes) throw new Error('Ouvrez d\'abord un plan.');
  if (S.bytes.length > MAXB) throw new Error('Ce PDF dépasse 40 Mo : trop lourd pour le partage.');
  const db = await base(), id = sid(), n = Math.ceil(S.bytes.length / CHUNK), m = moi();
  for (let i = 0; i < n; i++) {
    busy(`Envoi du plan… ${Math.round(i / n * 100)} %`);
    await db.set(`s/${id}/pdf/${i}`, b64(S.bytes.subarray(i * CHUNK, (i + 1) * CHUNK)));
  }
  const items = {};
  for (const x of S.ms) items[x.id] = clean(Object.assign({uid: AUTH, par: m.nom}, x));
  const sc = {}; for (const k in S.scales) sc['p' + k] = S.scales[k]; if (S.def) sc.def = S.def;
  await db.set(`s/${id}/items`, items); await db.set(`s/${id}/scales`, sc);
  await db.set(`s/${id}/meta`, {titre, nom: S.fname, taille: S.bytes.length, n, pages: S.n, par: m.nom, cree: Date.now()});
  busy('');
  try { await run('planAjouter', store('mesurepdf:jeton'), {id, titre}); } catch (e) { /* la liste n'est pas essentielle */ }
  await rejoindre(id, true);
}

/* ---------- rejoindre un plan partagé ---------- */
async function rejoindre(id, dejaOuvert) {
  if (S.share) quitter();
  const db = await base();
  busy('Ouverture du plan partagé…');
  const meta = await db.get(`s/${id}/meta`);
  if (!meta) { busy(''); throw new Error('Ce plan partagé n\'existe plus.'); }
  if (!dejaOuvert) {
    const u = new Uint8Array(meta.taille); let off = 0;
    for (let i = 0; i < meta.n; i++) {
      busy(`Téléchargement du plan… ${Math.round(i / meta.n * 100)} %`);
      const c = unb64(await db.get(`s/${id}/pdf/${i}`) || ''); u.set(c, off); off += c.length;
    }
    if (!await MP.openBytes(u, meta.nom, meta.taille, true)) throw new Error('Impossible d\'ouvrir ce plan.');
  } else { S.key = null; }
  busy('');
  const m = moi(), tab = AUTH + '_' + Math.random().toString(36).slice(2, 7);
  const sh = S.share = {id, titre: meta.titre, uid: AUTH, tab, nom: m.nom, users: {}, guide: null, suivre: true, offs: []};
  const map = new Map(); S.ms = [];
  const sync = () => { S.ms = Array.from(map.values()).sort((a, b) => (a.t || 0) - (b.t || 0)); MP.renderList(); MP.draw(); };
  const fix = v => { v.pts = Array.isArray(v.pts) ? v.pts : Object.values(v.pts || {}); return v; };
  sh.offs.push(db.on(`s/${id}/items`, 'child_added', (k, v) => { if (v) { map.set(k, fix(v)); sync(); } }));
  sh.offs.push(db.on(`s/${id}/items`, 'child_changed', (k, v) => { if (v) { map.set(k, fix(v)); sync(); } }));
  sh.offs.push(db.on(`s/${id}/items`, 'child_removed', k => { map.delete(k); sync(); }));
  sh.offs.push(db.on(`s/${id}/scales`, 'value', (k, v) => {
    v = v || {}; S.scales = {}; for (const x in v) if (x[0] === 'p') S.scales[x.slice(1)] = v[x]; S.def = v.def || null;
    MP.updUI(); MP.draw(); MP.renderList();
  }));
  sh.offs.push(db.on(`s/${id}/pres`, 'value', (k, v) => { sh.users = v || {}; suivreGuide(); MP.draw(); majLive(); if ($('dlgS').classList.contains('on')) ecranPartage(); }));
  sh.offs.push(db.on(`s/${id}/guide`, 'value', (k, v) => { sh.guide = v; sh.suivre = true; suivreGuide(); majLive(); if ($('dlgS').classList.contains('on')) ecranPartage(); }));
  await db.set(`s/${id}/pres/${tab}`, {nom: m.nom, coul: m.coul, t: Date.now()});
  db.onDisc(`s/${id}/pres/${tab}`);

  H.add = x => { x = clean(Object.assign(x, {uid: AUTH, par: m.nom, t: Date.now()}, x.type in {pen: 1, arrow: 1, note: 1} ? {coul: m.coul} : {})); map.set(x.id, x); sync(); db.set(`s/${id}/items/${x.id}`, x); };
  H.del = k => { map.delete(k); sync(); db.remove(`s/${id}/items/${k}`); };
  H.upd = x => { const c = clean(x); map.set(x.id, Object.assign(map.get(x.id) || {}, {name: c.name, pts: c.pts})); db.update(`s/${id}/items/${x.id}`, {name: c.name, pts: c.pts}); };
  H.clr = () => { map.clear(); sync(); db.remove(`s/${id}/items`); };
  H.scale = (sc, all) => {
    if (all) return db.set(`s/${id}/scales`, {def: sc});
    if (sc === null) return db.remove(`s/${id}/scales/p${S.page}`);
    const u = {['p' + S.page]: sc}; if (!S.def) u.def = sc; db.update(`s/${id}/scales`, u);
  };
  H.ptr = throttle(p => db.update(`s/${id}/pres/${tab}`, {x: r1(p.x), y: r1(p.y), pg: S.page, t: Date.now()}), 70);
  H.view = throttle(() => {
    const r = MP.stage.getBoundingClientRect(); if (!r.width || !S.z) return;
    db.update(`s/${id}/pres/${tab}`, {v: {pg: S.page, cx: r1((r.width / 2 - S.tx) / S.z), cy: r1((r.height / 2 - S.ty) / S.z), w: r1(r.width / S.z)}, t: Date.now()});
  }, 250);
  H.moved = () => { if (sh.guide && sh.guide.tab !== tab && sh.suivre) { sh.suivre = false; majLive(); } };
  H.overlay = () => {
    let h = ''; const now = Date.now();
    for (const k in sh.users) {
      const u = sh.users[k]; if (k === tab || u.pg !== S.page || u.x == null || now - (u.t || 0) > 8000) continue;
      const [x, y] = MP.sc({x: u.x, y: u.y}), c = MP.esc(u.coul || '#d7262e');
      h += `<circle cx="${x}" cy="${y}" r="16" fill="${c}" opacity=".18"/><circle cx="${x}" cy="${y}" r="7" fill="${c}" stroke="#fff" stroke-width="2.5"/>` + MP.tag(x + 8 + String(u.nom).length * 3.8, y - 20, u.nom, c);
    }
    return h;
  };
  H.leave = quitter;
  document.querySelectorAll('.shonly').forEach(b => b.hidden = false);
  MP.updUI(); MP.draw(); majLive();
  tick = setInterval(() => { if (S.share) MP.draw(); }, 2000);
  history.replaceState(null, '', '#plan-' + id);
}
let tick = 0;

function quitter() {
  const sh = S.share; if (!sh) return;
  sh.offs.forEach(f => f());
  if (DB) { DB.offDisc(`s/${sh.id}/pres/${sh.tab}`); DB.remove(`s/${sh.id}/pres/${sh.tab}`); if (sh.guide && sh.guide.tab === sh.tab) DB.remove(`s/${sh.id}/guide`); }
  for (const k of ['add', 'del', 'upd', 'clr', 'scale', 'ptr', 'view', 'moved', 'overlay', 'leave']) delete H[k];
  clearInterval(tick); S.share = null; S.ms = []; S.key = null;
  document.querySelectorAll('.shonly').forEach(b => b.hidden = true);
  if (S.tool === 'ptr') S.tool = 'pan';
  history.replaceState(null, '', location.pathname + (ESSAI ? '#essai' : ''));
  MP.updUI(); MP.renderList(); MP.draw(); majLive();
}

/* ---------- Suivez-moi ---------- */
async function suivreGuide() {
  const sh = S.share; if (!sh || !sh.guide || sh.guide.tab === sh.tab || !sh.suivre) return;
  const u = sh.users[sh.guide.tab]; if (!u || !u.v) return;
  const v = u.v; if (v.pg !== S.page) await MP.showPage(v.pg);
  const r = MP.stage.getBoundingClientRect(); if (!r.width || !v.w) return;
  const keep = H.view; H.view = null;
  S.z = r.width / v.w; S.tx = r.width / 2 - v.cx * S.z; S.ty = r.height / 2 - v.cy * S.z; MP.apply();
  H.view = keep;
}

/* ---------- interface ---------- */
function majLive() {
  const b = $('live'), sh = S.share;
  if (!sh) { b.hidden = true; $('share').hidden = false; return; }
  const n = Object.keys(sh.users).length;
  b.hidden = false; $('share').hidden = true;
  const g = sh.guide && sh.guide.tab !== sh.tab && sh.suivre ? ' · vous suivez ' + sh.guide.nom : sh.guide && sh.guide.tab === sh.tab ? ' · on vous suit' : '';
  b.textContent = `En direct · ${n}${g}`;
}
$('share').addEventListener('click', ecranPartage);
$('live').addEventListener('click', ecranPartage);
$('dlgSx').addEventListener('click', () => $('dlgS').classList.remove('on'));
$('dlgS').addEventListener('click', e => { if (e.target.id === 'dlgS') $('dlgS').classList.remove('on'); });

async function ecranPartage() {
  const box = $('dlgSc'), sh = S.share; $('dlgS').classList.add('on');
  if (sh) {
    const users = Object.entries(sh.users);
    const moiGuide = sh.guide && sh.guide.tab === sh.tab, autreGuide = sh.guide && !moiGuide;
    box.innerHTML = `<h3>${MP.esc(sh.titre)}</h3><p>Tout ce que vous dessinez ou mesurez ici est vu par les autres en direct et reste sur le plan.</p>
      <div class="ppl">${users.map(([k, u]) => `<div><b style="background:${MP.esc(u.coul)}"></b>${MP.esc(u.nom)}${k === sh.tab ? ' (vous)' : ''}${sh.guide && sh.guide.tab === k ? ' · guide' : ''}</div>`).join('')}</div>
      <div class="srow">
        <button class="btn pri" id="sgo">${moiGuide ? 'Arrêter Suivez-moi' : 'Suivez-moi'}</button>
        ${autreGuide ? `<button class="btn" id="sfol">${sh.suivre ? 'Ne plus suivre ' : 'Suivre '}${MP.esc(sh.guide.nom)}</button>` : ''}
        <button class="btn" id="sq">Quitter le plan partagé</button>
      </div><div class="err" id="serr"></div>`;
    $('sgo').onclick = async () => {
      if (moiGuide) await DB.remove(`s/${sh.id}/guide`);
      else { await DB.set(`s/${sh.id}/guide`, {tab: sh.tab, nom: sh.nom, t: Date.now()}); if (H.view) H.view(); }
      $('dlgS').classList.remove('on');
    };
    if ($('sfol')) $('sfol').onclick = () => { sh.suivre = !sh.suivre; suivreGuide(); majLive(); $('dlgS').classList.remove('on'); };
    $('sq').onclick = () => { quitter(); $('dlgS').classList.remove('on'); };
    return;
  }
  box.innerHTML = `<h3>Plans partagés</h3>
    ${S.pdf ? `<div class="sblk"><b>Partager le plan ouvert</b><p>Les autres le verront en direct avec vos pointeurs, dessins et mesures.</p>
      <input type="text" id="stit" maxlength="80" value="${MP.esc((S.fname || 'Plan').replace(/\.pdf$/i, ''))}" aria-label="Titre du plan partagé">
      <button class="btn pri" id="sgo">Partager ce plan</button></div>` : ''}
    <div class="sblk"><b>Ouvrir un plan déjà partagé</b><div class="plist" id="plist"><p>Chargement…</p></div></div>
    <div class="err" id="serr"></div>`;
  if ($('sgo')) $('sgo').onclick = async () => {
    const t = $('stit').value.trim() || 'Plan'; $('sgo').disabled = true; $('serr').textContent = '';
    try { $('dlgS').classList.remove('on'); await partager(t); } catch (e) { busy(''); $('dlgS').classList.add('on'); $('serr').textContent = e.message; if ($('sgo')) $('sgo').disabled = false; }
  };
  let L = [];
  try { L = await run('planListe', store('mesurepdf:jeton')) || []; if (L.erreur) throw new Error(L.erreur); }
  catch (e) { $('plist').innerHTML = '<p>Liste non disponible (connexion Internet ?).</p>'; return; }
  $('plist').innerHTML = L.length ? L.map(p => `<div class="pl" data-id="${MP.esc(p.id)}"><div><b>${MP.esc(p.titre)}</b><small>${MP.esc(p.par || '')} · ${MP.esc(p.date || '')}</small></div><button class="btn" data-a="o">Ouvrir</button>${p.peutRetirer ? '<button class="btn" data-a="x" aria-label="Retirer">×</button>' : ''}</div>`).join('') : '<p>Aucun plan partagé pour l\'instant.</p>';
}
$('dlgSc').addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'), row = e.target.closest('.pl'); if (!b || !row) return;
  const id = row.dataset.id;
  if (b.dataset.a === 'o') { $('dlgS').classList.remove('on'); try { await rejoindre(id); } catch (err) { busy(''); alertMsg(err.message); } }
  if (b.dataset.a === 'x') {
    if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'Retirer ?'; return; }
    try { const r = await run('planRetirer', store('mesurepdf:jeton'), id); if (r && r.erreur) throw new Error(r.erreur); try { const db = await base(); await db.remove(`s/${id}`); } catch (_) {} row.remove(); }
    catch (err) { $('serr').textContent = err.message; }
  }
});
function alertMsg(t) { const c = $('copied'); c.textContent = t; c.classList.add('on'); setTimeout(() => { c.classList.remove('on'); c.textContent = 'Copié — collez dans Excel'; }, 4000); }

/* Lien direct #plan-xxxx : rejoindre au démarrage (après la connexion). */
const m0 = location.hash.match(/plan-([a-z0-9]{20,})/);
if (m0) { const go = () => { if ($('lock').classList.contains('on')) return setTimeout(go, 700); rejoindre(m0[1]).catch(e => { busy(''); alertMsg(e.message); }); }; setTimeout(go, 800); }
window.MPShare = {partager, rejoindre, quitter};
}
