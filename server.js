// AMORET — deploy-ready letterbox server. Zero dependencies (http module only).
// Differences from the localhost build:
//   · Listens on process.env.PORT (Render/Railway/Fly assign one) and 0.0.0.0
//   · Data dir from process.env.DATA_DIR (point it at a persistent disk) or ./data
//   · /admin is behind HTTP Basic Auth: ADMIN_USER (default "admin") + ADMIN_PASSWORD
//     If ADMIN_PASSWORD is not set, /admin stays CLOSED (fail-closed by design).
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILE = path.join(DATA_DIR, 'letters.json');
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const STYLES = ['velvet', 'blush', 'noir', 'botanical'];

function ensureSeeds() {
  if (fs.existsSync(FILE)) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const now = Date.now();
  const seeds = [
    { id: 'Lseed01', to: 'Nadine', from: 'the idiot who waited two years', style: 'velvet', public: true,
      message: 'I rehearsed this in elevators, in traffic, in line for coffee. There is no smooth way left to say it, so: it was always you. It was only ever you.',
      ts: new Date(now - 86400000 * 1).toISOString() },
    { id: 'Lseed02', to: 'Yara', from: 'your lab partner', style: 'botanical', public: true,
      message: 'You steal my hoodie, my fries, and the middle of the bed, and I hope you never stop. Home was never a place. It is wherever you are complaining about the wifi.',
      ts: new Date(now - 86400000 * 2).toISOString() },
    { id: 'Lseed03', to: 'Mama', from: 'your eldest', style: 'blush', public: true,
      message: 'I never say it out loud because we are not that kind of family, but everything good in me is something you planted. Thank you. I love you. There, I said it in writing.',
      ts: new Date(now - 86400000 * 3).toISOString() },
    { id: 'Lseed04', to: 'Karim', from: 'a secret admirer (row 3)', style: 'noir', public: true,
      message: 'You laughed at my joke in the lecture hall in October and I have thought about it every day since. If you know, you know. Row 3, by the window.',
      ts: new Date(now - 86400000 * 4).toISOString() },
    { id: 'Lseed05', to: 'Salma', from: 'your husband of 11 years', style: 'velvet', public: true,
      message: 'Eleven years and you still take my breath when you walk into a room arguing with someone on the phone. Renewing my vows in a letter because I forgot the anniversary again. Forgive me. Marry me again.',
      ts: new Date(now - 86400000 * 5).toISOString() },
    { id: 'Lseed06', to: 'D.', from: 'someone practising', style: 'noir', public: false,
      message: 'Draft number fourteen. One day I will actually send one of these. Today is not that day, but the writing is getting braver.',
      ts: new Date(now - 86400000 * 6).toISOString() }
  ];
  fs.writeFileSync(FILE, JSON.stringify(seeds, null, 1));
}

function readAll() { ensureSeeds(); return JSON.parse(fs.readFileSync(FILE, 'utf8')); }
function saveAll(list) {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list, null, 1));
  fs.renameSync(tmp, FILE);
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function send(res, code, type, body, extraHeaders) {
  const h = { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' };
  if (extraHeaders) Object.assign(h, extraHeaders);
  res.writeHead(code, h);
  res.end(body);
}
const json = (res, code, obj) => send(res, code, 'application/json', JSON.stringify(obj));

function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '', n = 0;
    req.on('data', c => { n += c.length; if (n > 65536) { reject(new Error('too large')); req.destroy(); } b += c; });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

function adminAllowed(req) {
  if (!ADMIN_PASSWORD) return false;
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  const pair = Buffer.from(h.slice(6), 'base64').toString('utf8');
  const i = pair.indexOf(':');
  if (i < 0) return false;
  return pair.slice(0, i) === ADMIN_USER && pair.slice(i + 1) === ADMIN_PASSWORD;
}

const KEEPSAKE_THEMES = {
  velvet:    { bg: '#2a0e18', card: '#3a1220', ink: '#f3e3d3', accent: '#d9a86c', seal: '#8a1f33' },
  blush:     { bg: '#f6dde2', card: '#fdf1f3', ink: '#5c1f33', accent: '#b3455f', seal: '#d97f96' },
  noir:      { bg: '#0d0d0f', card: '#17171c', ink: '#e8e3d8', accent: '#d9b36c', seal: '#b08d3e' },
  botanical: { bg: '#eef3e6', card: '#f7faf1', ink: '#2f4231', accent: '#5c7a52', seal: '#7a946e' }
};

function keepsakePage(L) {
  const t = KEEPSAKE_THEMES[L.style] || KEEPSAKE_THEMES.velvet;
  const paras = String(L.message).split(/\n+/).filter(Boolean).map(p => '<p>' + esc(p) + '</p>').join('\n      ');
  const initial = esc((L.to || '?').trim().charAt(0).toUpperCase() || '?');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>For ${esc(L.to)} — a sealed letter</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:${t.bg};color:${t.ink};font-family:Georgia,'Iowan Old Style',serif;
display:flex;align-items:center;justify-content:center;min-height:100vh;padding:32px}
.stage{display:grid;width:100%;max-width:640px;justify-items:center}
.stage>*{grid-area:1/1}
.env-zone{display:flex;flex-direction:column;align-items:center;gap:26px;cursor:pointer;outline:none;
transition:opacity .6s 1.1s,transform .6s 1.1s}
.stage.open .env-zone{opacity:0;transform:translateY(36px) scale(.92);pointer-events:none}
.env{position:relative;width:min(340px,84vw);height:226px;filter:drop-shadow(0 24px 40px rgba(0,0,0,.4))}
.env-back{position:absolute;inset:0;background:${t.card};border:1px solid ${t.accent}44;border-radius:6px}
.env-letter{position:absolute;left:5%;right:5%;top:6%;bottom:10%;background:#f7f1e3;border-radius:3px;z-index:1;
transform:translateY(16%);transition:transform .7s .45s;display:flex;align-items:flex-start;justify-content:center;padding-top:18px}
.env-letter span{font-family:Didot,'Bodoni MT',serif;font-style:italic;font-size:19px;color:#8a7358}
.stage.open .env-letter{transform:translateY(-52%)}
.env-front{position:absolute;inset:0;z-index:2;border-radius:6px;
background:color-mix(in srgb,${t.card} 82%,${t.ink});
clip-path:polygon(0 0,50% 46%,100% 0,100% 100%,0 100%)}
.env-flap{position:absolute;left:0;right:0;top:0;height:52%;z-index:3;transform-origin:top center;
background:color-mix(in srgb,${t.card} 68%,${t.ink});
clip-path:polygon(0 0,100% 0,50% 100%);border-radius:6px 6px 0 0;
transition:transform .6s .25s cubic-bezier(.5,.05,.3,1),opacity .3s .7s}
.stage.open .env-flap{transform:rotateX(168deg);opacity:0}
.seal{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);z-index:4;width:54px;height:54px;border-radius:50%;
background:radial-gradient(circle at 35% 30%, ${t.seal}, ${t.bg});border:2px solid ${t.accent};
display:flex;align-items:center;justify-content:center;font-family:Didot,'Bodoni MT',serif;font-size:25px;color:${t.accent};
transition:opacity .45s .05s,transform .45s .05s cubic-bezier(.5,0,.8,.4)}
.stage.open .seal{opacity:0;transform:translate(-50%,60%) rotate(38deg) scale(.45)}
.burst{position:absolute;left:50%;top:44%;z-index:6;pointer-events:none}
.heart{position:absolute;width:14px;height:14px;background:${t.accent};opacity:0;
transform:rotate(45deg);animation:rise var(--d) ease-out var(--dl) forwards}
.heart::before,.heart::after{content:'';position:absolute;width:14px;height:14px;border-radius:50%;background:inherit}
.heart::before{top:-7px;left:0}
.heart::after{left:-7px;top:0}
.heart.petal{border-radius:60% 0 60% 0;background:${t.seal}}
.heart.petal::before,.heart.petal::after{display:none}
@keyframes rise{0%{opacity:0;transform:translate(0,0) rotate(45deg) scale(.35)}
12%{opacity:1}
100%{opacity:0;transform:translate(var(--x),-240px) rotate(45deg) scale(1.05)}}
.hint{font-family:ui-monospace,Menlo,monospace;font-size:11px;letter-spacing:.3em;text-transform:uppercase;color:${t.accent};
animation:breathe 2.6s ease-in-out infinite}
@keyframes breathe{0%,100%{opacity:.55}50%{opacity:1}}
.card{opacity:0;transform:translateY(30px) scale(.96);pointer-events:none;width:100%;
transition:opacity .75s 1.3s,transform .75s 1.3s}
.stage.open .card{opacity:1;transform:none;pointer-events:auto}
.card-in{background:${t.card};border-radius:6px;padding:60px 50px;position:relative;
box-shadow:0 30px 80px rgba(0,0,0,.45);border:1px solid ${t.accent}33}
.card-in .seal2{position:absolute;top:-24px;left:50%;transform:translateX(-50%);width:48px;height:48px;border-radius:50%;
background:radial-gradient(circle at 35% 30%, ${t.seal}, ${t.bg});border:2px solid ${t.accent};
display:flex;align-items:center;justify-content:center;font-family:Didot,'Bodoni MT',serif;font-size:22px;color:${t.accent}}
.to{font-family:Didot,'Bodoni MT',serif;font-style:italic;font-size:30px;color:${t.accent};margin-bottom:28px}
.body p{font-size:18px;line-height:1.75;margin:0 0 18px}
.from{margin-top:36px;text-align:right;font-family:Didot,'Bodoni MT',serif;font-style:italic;font-size:22px}
.foot{margin-top:44px;padding-top:18px;border-top:1px solid ${t.accent}44;font-size:11px;letter-spacing:.28em;
text-transform:uppercase;color:${t.accent};text-align:center;font-family:ui-monospace,Menlo,monospace}
@media(max-width:560px){.card-in{padding:44px 26px}.env{height:200px}}
</style></head><body>
<div class="stage" id="stage">
  <div class="env-zone" id="envZone" tabindex="0" role="button" aria-label="Open the sealed letter">
    <div class="env">
      <div class="env-back"></div>
      <div class="env-letter"><span>for you</span></div>
      <div class="env-front"></div>
      <div class="env-flap"></div>
      <div class="seal">${initial}</div>
      <div class="burst" id="burst"></div>
    </div>
    <div class="hint">a sealed letter for ${esc(L.to)} · tap to open</div>
  </div>
  <div class="card" id="card">
    <div class="card-in">
      <div class="seal2">${initial}</div>
      <div class="to">For ${esc(L.to)},</div>
      <div class="body">
      ${paras}
      </div>
      <div class="from">— ${esc(L.from)}</div>
      <div class="foot">sealed with amoret</div>
    </div>
  </div>
</div>
<script>
(function(){
  var s=document.getElementById('stage');
  function burstHearts(){
    var b=document.getElementById('burst');
    for(var i=0;i<16;i++){
      var h=document.createElement('span');
      h.className='heart'+(i%3===2?' petal':'');
      h.style.setProperty('--x',(Math.round((Math.random()-0.5)*180))+'px');
      h.style.setProperty('--d',(1.3+Math.random()*1.1).toFixed(2)+'s');
      h.style.setProperty('--dl',(0.15+Math.random()*0.7).toFixed(2)+'s');
      h.style.width=h.style.height=(9+Math.random()*9).toFixed(0)+'px';
      b.appendChild(h);
    }
    setTimeout(function(){b.innerHTML='';},3200);
  }
  function openIt(){if(!s.classList.contains('open')){s.classList.add('open');burstHearts();
    try{if(history.replaceState)history.replaceState(null,'','#opened');}catch(e){}}}
  var z=document.getElementById('envZone');
  z.addEventListener('click',openIt);
  z.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();openIt();}});
})();
</script>
</body></html>`;
}

function adminPage(list) {
  const rows = list.slice().reverse().map(L =>
    '<tr><td>' + esc(L.id) + '</td><td>' + esc(L.to) + '</td><td>' + esc(L.from) + '</td><td>' + esc(L.style) +
    '</td><td>' + (L.public ? 'wall' : 'private') + '</td><td>' + esc(L.ts) + '</td><td><a href="/letter/' + encodeURIComponent(L.id) + '">view</a></td></tr>'
  ).join('\n');
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Amoret — letterbox office</title>
<style>body{font-family:ui-monospace,Menlo,monospace;background:#171015;color:#e8ddd2;padding:40px}
h1{font-weight:400}table{border-collapse:collapse;width:100%}td,th{border:1px solid #444;padding:8px 10px;font-size:13px;text-align:left}
a{color:#e59db2}</style></head><body>
<h1>Letterbox office</h1>
<p>${list.length} letters on file.</p>
<table><tr><th>id</th><th>to</th><th>from</th><th>style</th><th>visibility</th><th>sealed</th><th></th></tr>
${rows}
</table></body></html>`;
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) {
      return send(res, 200, 'text/html', fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'));
    }
    if (req.method === 'GET' && u.pathname === '/api/letters') {
      const all = readAll();
      const pub = all.filter(L => L.public).slice(-12).reverse();
      return json(res, 200, { ok: true, total: all.length, letters: pub });
    }
    if (req.method === 'POST' && u.pathname === '/api/letters') {
      const b = await readBody(req);
      const to = String(b.to || '').trim().slice(0, 60);
      const from = String(b.from || '').trim().slice(0, 60);
      const message = String(b.message || '').trim().slice(0, 1200);
      const style = STYLES.includes(b.style) ? b.style : null;
      if (!to || !from) return json(res, 400, { ok: false, error: 'A letter needs a to and a from' });
      if (message.length < 10) return json(res, 400, { ok: false, error: 'A letter needs at least ten characters of courage' });
      if (!style) return json(res, 400, { ok: false, error: 'Unknown stationery' });
      const all = readAll();
      const L = {
        id: 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        to, from, style, message, public: b.public !== false,
        ts: new Date().toISOString()
      };
      all.push(L); saveAll(all);
      return json(res, 201, { ok: true, id: L.id, url: '/letter/' + L.id });
    }
    const m = u.pathname.match(/^\/letter\/([A-Za-z0-9_-]+)$/);
    if (req.method === 'GET' && m) {
      const L = readAll().find(x => x.id === m[1]);
      if (!L) return send(res, 404, 'text/html', '<h1 style="font-family:Georgia">This letter was never sealed. Check the link.</h1>');
      return send(res, 200, 'text/html', keepsakePage(L));
    }
    if (req.method === 'GET' && u.pathname === '/admin') {
      if (!adminAllowed(req)) {
        return send(res, 401, 'text/plain', 'The letterbox office is locked.',
          { 'WWW-Authenticate': 'Basic realm="amoret-admin"' });
      }
      return send(res, 200, 'text/html', adminPage(readAll()));
    }
    json(res, 404, { ok: false, error: 'not found' });
  } catch (e) {
    json(res, 500, { ok: false, error: 'letterbox error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log('Amoret letterbox sealing on ' + HOST + ':' + PORT + ' (admin ' + (ADMIN_PASSWORD ? 'protected' : 'LOCKED, set ADMIN_PASSWORD') + ', data in ' + DATA_DIR + ')');
});
