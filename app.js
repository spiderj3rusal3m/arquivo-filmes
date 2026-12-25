{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const main = $('#main'), dlg = $('#dlg');
const F0 = {q: '', g: '', sg: '', c: '', dec: '', dur: '', who: '', st: '', p: '', kw: '', aw: '', tipo: '', tag: '', arq: '', av: '', qv: ''};
const DUR = {curta: ['Curtas (até 39 min)', 0, 39], d60: ['Até 1 hora', 0, 60], d90: ['Até 1h30', 0, 90], d120: ['Até 2 horas', 0, 120], longo: ['Mais de 2 horas', 121, 9999]};
// Marcas: as minhas sem prefixo, as da outra pessoa com «o:», e as que dependem dos dois
const ST = {quero: 'Quero ver', porver: 'Por ver', visto: 'Vistos', fav: 'Favoritos', notas: 'Com notas'};
const ST2 = {dq: 'Os dois queremos ver', dv: 'Os dois vimos', dn: 'Nenhum viu', da: 'Avaliados pelos dois'};
const ARQ = {1: 'No arquivo', 0: 'Fora do arquivo'}, AV = {1: 'Com avaliação', 4.5: '4,5 em 5 ou mais', 4: '4 em 5 ou mais', 3: '3 em 5 ou mais'};
const LK = {lista: 'Lista', ciclo: 'Ciclo ou programa'};
// Estado da página
let S = {f: {...F0}, cs: 'dif', sort: 'rand', view: 'still', hero: true, open: false, seed: Math.random() * 1e9 | 0, h: {dur: '', g: '', dec: '', c: '', who: '', st: 'dn'}, pick: [], drafts: {}};
let films = [], arch = [], raters = [], by = {}, themesBy = {}, map = null;
let db = null, me = null, docs = {}, pessoas = [], PS = [], notes = [], lists = [], tags = [], ready = false, canWrite = false;
let shown = 60, result = [], io = null, dirty = false;

/* Pessoas: PS[0] é quem está a usar o site e PS[1] a outra. As avaliações importadas pertencem a quem tem o mesmo nome;
   enquanto essa pessoa não entrar no site, aparece na mesma, só com o que foi importado.
   marks/all é o registo antigo, de quando era partilhado: fica com quem tem as avaliações importadas. */
const juntarPessoas = () => {
  const P = pessoas.map(p => ({id: p.id, nome: p.nome, lb: raters.find(r => norm(r) === norm(p.nome))}));
  if (!P.some(p => p.id === me)) P.push({id: me, nome: 'Eu'});
  for (const r of raters) if (!P.some(p => p.lb === r)) P.push({id: 'importado', nome: r, lb: r});
  PS = P.sort((a, b) => (b.id === me) - (a.id === me)).slice(0, 2);
};
// Dar uma pontuação conta como ter visto
const markOf = (p, k) => { const m = {...(p.lb && by[k]?.ra?.[p.lb] ? {s: 1} : {}), ...(p.lb && docs.all?.films?.[k] || {}), ...(docs[p.id]?.films?.[k] || {})}; if (m.r && m.s === undefined) m.s = 1; return m; };
const mark = k => markOf(PS[0], k);
// A pontuação dada no site vale mais do que a importada
const nota = (p, k) => { const v = by[k]?.ra?.[p.lb] || {}; return markOf(p, k).r || v.l || (v.i || 0) / 2; };
const temNota = (p, k) => notes.some(n => n.k === k && n.by === p.id);
const items = l => Object.entries(l.items || {}).filter(([k, v]) => v && by[k]).sort((a, b) => a[1].o - b[1].o);
const mins = m => !m ? '' : m < 60 ? m + '\u00a0min' : Math.floor(m / 60) + 'h' + (m % 60 ? String(m % 60).padStart(2, '0') : '');
const dec = f => f.y ? Math.floor(f.y / 10) * 10 : '';
const date = t => new Date(t).toLocaleDateString('pt-PT', {day: 'numeric', month: 'short', year: 'numeric'});
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const films_ = n => n === 1 ? '1 filme' : n.toLocaleString('pt-PT') + ' filmes';
const tagsOf = k => tags.filter(t => t.f?.[k]);
const themes = k => [...new Set([...(by[k].th || []), ...tagsOf(k).map(t => t.name)])];
const tagN = t => Object.entries(t.f || {}).filter(([k, v]) => v && by[k]).length;
const tagId = n => norm(n).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 't' + hash(n);
const allTags = () => { const m = new Map(tags.map(t => [t.name, tagN(t)])); for (const f of films) for (const t of f.th || []) m.set(t, (m.get(t) || 0) + 1); return [...m].sort((a, b) => a[0].localeCompare(b[0], 'pt')); };
// Média de quem avaliou, e distância entre os dois (-1 se faltar um)
const best = f => { const l = PS.map(p => nota(p, f.k)).filter(Boolean); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0; };
const dif = f => { const l = PS.map(p => nota(p, f.k)); return l.length > 1 && l.every(Boolean) ? Math.abs(l[0] - l[1]) : -1; };
const outside = () => arch.length < films.length;
const toast = t => { $('.toast')?.remove(); const e = document.createElement('div'); e.className = 'toast'; e.setAttribute('role', 'status'); e.textContent = t; document.body.append(e); setTimeout(() => e.remove(), 3500); };
const copy = (t, ok) => navigator.clipboard.writeText(t).then(() => toast(ok), () => toast('Não foi possível copiar.'));

// Uma imagem que falhe sai, e fica o cartaz tipográfico
document.addEventListener('error', e => { if (e.target.matches?.('img')) e.target.remove(); }, true);
const TM = (n, w) => `https://image.tmdb.org/t/p/${w}${esc(n)}`;

/* cartaz: imagem quando existe, senão um cartaz tipográfico */
const PAL = ['#1c1c1c', '#262626', '#303030', '#3a3a3a'];
const GI = {'Ficção': 0, 'Documentário': 1, 'Experimental': 2, 'Animação': 3};
const pic = (n, w) => n ? `<img alt="" loading="lazy" decoding="async" crossorigin="anonymous" src="${TM(n, w)}">` : '';
const poster = f => {
  const n = f.t.length;
  return `<span class="po ${n > 42 ? 'xl' : n > 20 ? 'l' : ''}" style="--a:${PAL[hash(f.k) % PAL.length]}"><span class="pt">${esc(f.t)}</span><span class="pd">${esc(f.d[0])}<br>${f.y || ''}</span>${pic(f.po, 'w342')}</span>`;
};
// Sem fotografia, o cartaz inteiro ao centro; sem nenhum dos dois, só o título
const still = f => `<span class="sl ${f.st ? '' : f.po ? 'pc' : ''}"><span class="pt">${esc(f.t)}</span>${f.st ? pic(f.st, 'w780') : pic(f.po, 'w342')}</span>`;
const inArch = f => outside() && !f.x && !['arquivo', 'hoje', 'retrato'].includes(view()) ? '<em class="inar">No arquivo</em>' : '';
// Símbolos: um só traço, na cor do texto. As etiquetas de fecho são explícitas para refresh() poder comparar o HTML
const IC = {
  w: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"></path><circle cx="12" cy="12" r="2.8"></circle>',
  s: '<path d="M4 12.8l5.2 5.2L20 6.5"></path>',
  f: '<path class="ch" d="M12 20S3 14.6 3 8.8A4.7 4.7 0 0 1 12 6.9 4.7 4.7 0 0 1 21 8.8C21 14.6 12 20 12 20z"></path>',
  n: '<path d="M4 20l1-4.6L16.4 4 20 7.6 8.6 19 4 20zM13.8 6.6l3.6 3.6"></path>',
  e: '<path class="ch" d="M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2l-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z"></path>',
  still: '<path d="M2 6h20v12H2z"></path>', wall: '<path d="M6 2h12v20H6z"></path>', list: '<path d="M3 6h18M3 12h18M3 18h18"></path>',
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
// Branco: só eu. Cinzento: só a outra pessoa. Fundo branco: os dois
const marks = k => {
  const o = (n, t, fn) => { const q = PS.filter(fn); return q.length ? `<span role="img" class="${q.length > 1 ? 'd' : q[0] === PS[0] ? '' : 'o'}" aria-label="${t}: ${esc(q.map(p => p.nome).join(' e '))}" title="${t}: ${esc(q.map(p => p.nome).join(' e '))}">${ic(n)}</span>` : ''; };
  return o('w', 'Quer ver', p => markOf(p, k).w) + o('s', 'Visto', p => markOf(p, k).s) + o('f', 'Favorito', p => markOf(p, k).f) + o('n', 'Com notas', p => temNota(p, k)) + o('e', '4,5 em 5 ou mais', p => nota(p, k) >= 4.5);
};
const n1 = n => String(Math.round(n * 10) / 10).replace('.', ',');
// As duas pontuações, lado a lado, quando os dois avaliaram
const duas = k => dif(by[k]) < 0 ? '' : PS.map(p => `${esc(p.nome)} <b>${n1(nota(p, k))}</b>`).join(' · ');
const cp = f => `<span class="cp" data-cp="${esc(f.k)}">${duas(f.k)}</span>`;
const mk = f => `<span class="mk" data-mk="${esc(f.k)}">${marks(f.k)}</span>`;
const card = (f, extra = '') => `<a class="card" href="#f-${esc(f.k)}">${poster(f)}${mk(f)}<span class="cap"><b>${esc(f.t)}</b>${esc(f.d.join(', '))}, ${f.ys || f.y || 's.d.'}${extra}${cp(f)}${inArch(f)}</span></a>`;
const scard = (f, extra = '') => `<a class="card" href="#f-${esc(f.k)}">${still(f)}${mk(f)}<span class="cap"><b>${esc(f.t)}</b>, ${esc(f.d.join(', '))}. ${[f.ys || f.y, (f.c || [])[0], mins(f.m)].filter(Boolean).map(esc).join('. ')}${extra}${cp(f)}${inArch(f)}</span></a>`;
const lrow = f => `<a class="lr" href="#f-${esc(f.k)}" data-lk="${esc(f.k)}"><b>${esc(f.t)}</b><span>${esc(f.d.join(', '))}</span><span class="n">${f.ys || f.y || ''}</span>${mk(f)}${cp(f)}</a>`;
const VW = {still: ['Fotografias', scard, 'stills'], wall: ['Cartazes', card, 'wall'], list: ['Lista', lrow, 'll']};
const opts = (o, v, all) => `<option value="">${all}</option>` + o.map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('');
const count = (fn, l = films) => { const m = new Map(); for (const f of l) for (const x of [].concat(fn(f) ?? [])) if (x !== '') m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
const facet = (fn, l) => count(fn, l).map(([k, n]) => [k, `${k} (${n})`]);
let FX = {};

/* filtros */
const persons = f => [...f.d, ...(f.ca || []), ...(f.dp || []), ...(f.wr || []), ...(f.ed || []), ...(f.mu || [])];
const okDur = (f, d) => !d || (f.m && f.m >= DUR[d][1] && f.m <= DUR[d][2]);
const okP = (p, k, s) => { const m = markOf(p, k); return !!(s === 'quero' ? m.w : s === 'porver' ? !m.s : s === 'visto' ? m.s : s === 'fav' ? m.f : temNota(p, k)); };
const okSt = (k, s) => {
  if (!s) return true;
  if (s.startsWith('o:')) return !!PS[1] && okP(PS[1], k, s.slice(2));
  if (s === 'dn') return PS.every(p => !markOf(p, k).s);
  if (ST2[s]) return PS.length > 1 && PS.every(p => s === 'da' ? nota(p, k) : okP(p, k, s === 'dq' ? 'quero' : 'visto'));
  return okP(PS[0], k, s);
};
const stLabel = s => ST2[s] || (s.startsWith('o:') ? `${PS[1]?.nome}: ${ST[s.slice(2)].toLowerCase()}` : ST[s]);
const porNome = () => [...PS].sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
const qvOpts = () => [...porNome().map(p => [p === PS[0] ? 'eu' : 'o', p.nome]), ['dois', 'Ambos']];
const okQv = (k, v) => !v || (v === 'dois' ? PS.length > 1 && PS.every(p => markOf(p, k).w) : !!(PS[v === 'eu' ? 0 : 1] && markOf(PS[v === 'eu' ? 0 : 1], k).w));
const stOpts = v => { const semQuero = Object.entries(ST).filter(([k]) => k !== 'quero'), g = (n, l) => `<optgroup label="${esc(n)}">${l.map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</optgroup>`; return '<option value="">Todos</option>' + (PS[1] ? g('Os dois', [['dv', ST2.dv], ['dn', ST2.dn]]) : '') + g(PS[0].nome, semQuero) + (PS[1] ? g(PS[1].nome, semQuero.map(([k, t]) => ['o:' + k, t])) : ''); };
const okWho = (f, w) => !w || (w === 'f' ? f.w : !f.w);
const run = () => {
  const x = S.f, ws = norm(x.q).split(/\s+/).filter(Boolean);
  result = films.filter(f => (!x.g || f.g === x.g) && (!x.sg || f.sg?.includes(x.sg)) && (!x.c || f.c?.includes(x.c)) && (!x.dec || dec(f) == x.dec) && okDur(f, x.dur) && okWho(f, x.who) && okSt(f.k, x.st) && okQv(f.k, x.qv)
    && (!x.p || persons(f).includes(x.p)) && (!x.kw || f.kw?.includes(x.kw) || themes(f.k).includes(x.kw)) && (!x.tag || themes(f.k).includes(x.tag)) && (!x.arq || (x.arq === '1') === !f.x) && (!x.av || (x.av === '1' ? best(f) : best(f) >= +x.av)) && (!x.aw || f.a) && (!x.tipo || (x.tipo === 'serie') === !!f.se)
    && ws.every(w => f._.includes(w) || norm(themes(f.k).join(' ')).includes(w)));
  const q = norm(x.q).trim(), T = (a, b) => a.t.localeCompare(b.t, 'pt');
  const by_ = {rand: (a, b) => a.r - b.r, t: T, y: (a, b) => (a.y || 0) - (b.y || 0) || T(a, b), yd: (a, b) => (b.y || 0) - (a.y || 0) || T(a, b), m: (a, b) => (a.m || 9999) - (b.m || 9999), av: (a, b) => best(b) - best(a) || T(a, b), d: (a, b) => a.dl.localeCompare(b.dl, 'pt') || (a.y || 0) - (b.y || 0)};
  // Com pesquisa e sem ordem escolhida, primeiro quem coincide no título ou no realizador
  const rel = f => f.nt.includes(q) && f.nt.split('|').some(t => t === q) ? 0 : f.nt.split('|').some(t => t.startsWith(q)) ? 1 : f.nt.includes(q) ? 2 : f.nd.includes(q) ? 3 : 4;
  result.sort(q && S.sort === 'rand' ? (a, b) => rel(a) - rel(b) || T(a, b) : by_[S.sort]);
};
const shuffle = () => films.forEach(f => f.r = (f.st || f.po ? 0 : 1e13) + hash(f.k + S.seed) % 1e6);

const vFilmes = () => {
  const x = S.f, sel = (id, l, o, all) => `<label class="f">${l}<select id="${id}" data-f="${id.slice(2)}">${opts(o, x[id.slice(2)], all)}</select></label>`;
  const hs = films.filter(f => f.he && f.st), h = hs[S.seed % (hs.length || 1)];
  main.innerHTML = `<div class="wrap"><h1 hidden>Filmes</h1>${h ? `<a class="hero" id="hero" href="#f-${esc(h.k)}"${S.hero && !Object.values(x).some(Boolean) ? '' : ' hidden'}><img src="${TM(h.st, 'w1280')}" crossorigin="anonymous" alt=""><span><b>${esc(h.t)}</b>, um filme de <b>${esc(h.d.join(', '))}</b>. ${[h.y, (h.c || []).join(', '), h.m && h.m + ' min'].filter(Boolean).map(esc).join('. ')}.</span></a>` : ''}
  <form class="find" id="find" role="search"><input id="q" type="search" value="${esc(x.q)}" placeholder="Título, realizador, ator, tag…" aria-label="Pesquisar" autocomplete="off"><button type="button" data-a="open" id="bf" aria-expanded="${S.open}">Filtros</button></form>
  <div class="panel" id="panel"${S.open ? '' : ' hidden'}>${sel('f-g', 'Género', FX.g, 'Todos')}${outside() ? sel('f-arq', 'Arquivo', Object.entries(ARQ).reverse(), 'Dentro e fora') : ''}${PS[1] ? sel('f-qv', 'Quer ver', qvOpts(), 'Todos os filmes') : ''}${sel('f-c', 'País', FX.c, 'Todos')}${sel('f-dec', 'Década', FX.dec, 'Todas')}${sel('f-sg', 'Subgénero', FX.sg, 'Todos')}${sel('f-dur', 'Duração', Object.entries(DUR).map(([k, v]) => [k, v[0]]), 'Qualquer')}${sel('f-who', 'Realização', [['f', 'Com mulheres a realizar'], ['m', 'Sem mulheres a realizar']], 'Todas')}${sel('f-aw', 'Prémios', [['1', 'Só premiados']], 'Todos')}<label class="f">Marcas<select id="f-st" data-f="st">${stOpts(x.st)}</select></label>${sel('f-tag', 'Tag', allTags().map(([t, n]) => [t, `${t} (${n})`]), 'Todas')}${sel('f-av', 'Avaliação', Object.entries(AV), 'Todas')}${sel('f-tipo', 'Formato', [['filme', 'Filmes'], ['serie', 'Séries']], 'Filmes e séries')}</div>
  <div id="res"></div></div>`;
  drawRes();
};
const label = (k, v) => ({dur: () => DUR[v][0], st: () => stLabel(v), qv: () => v === 'dois' ? 'Ambos querem ver' : `${PS[v === 'eu' ? 0 : 1]?.nome} quer ver`, who: () => v === 'f' ? 'Com mulheres a realizar' : 'Sem mulheres a realizar', dec: () => 'Anos ' + v, arq: () => ARQ[v], av: () => AV[v], tag: () => '#' + v, aw: () => 'Premiados', tipo: () => v === 'serie' ? 'Séries' : 'Filmes', q: () => '“' + v + '”'}[k] || (() => v))();
const drawRes = keep => {
  if (!keep) shown = 60;
  if (!VW[S.view]) S.view = 'still';
  run();
  const act = Object.entries(S.f).filter(([k, v]) => v), l = result.slice(0, shown);
  if (act.length && $('#hero')) $('#hero').hidden = true;
  $('#res').innerHTML = `<div class="row bar"><div class="row"><strong aria-live="polite">${films_(result.length)}</strong>${act.map(([k, v]) => `<button class="chip" data-a="unf" data-v="${k}" aria-label="Retirar ${esc(label(k, v))}">${esc(label(k, v))}</button>`).join('')}${act.length > 1 ? '<button class="link sm" data-a="clear">Limpar tudo</button>' : ''}</div>
  <div class="row"><select id="sort" aria-label="Ordenar">${[['rand', 'Baralhados'], ['t', 'Título'], ['d', 'Realizador'], ['yd', 'Mais recentes'], ['y', 'Mais antigos'], ['m', 'Mais curtos'], ['av', 'Melhor avaliados']].map(([k, n]) => `<option value="${k}"${S.sort === k ? ' selected' : ''}>${n}</option>`).join('')}</select><span class="views" role="group" aria-label="Vista">${Object.entries(VW).map(([k, v]) => `<button data-a="view" data-v="${k}" aria-pressed="${S.view === k}" aria-label="${v[0]}" title="${v[0]}">${ic(k)}</button>`).join('')}</span></div></div>
  ${act.length && result.length ? `<div class="row" style="margin-bottom:16px"><button data-a="addall">Juntar a uma lista</button><button data-a="tagall">Pôr uma tag</button><button data-a="csv">Copiar tabela</button></div>` : ''}
  ${!result.length ? `<p class="lead">${act.length === 1 && S.f.qv ? 'Ainda não há filmes marcados. O botão “Quero ver” está na página de cada filme.' : 'Nenhum filme corresponde a tudo isto. Experimente retirar um dos filtros.'}</p>` : `<div class="${VW[S.view][2]}" id="items">${l.map(f => VW[S.view][1](f)).join('')}</div>${S.view === 'list' ? '<div class="pv" id="pv"></div>' : ''}`}<div class="more"></div>`;
  io?.disconnect();
  io = new IntersectionObserver(e => {
    if (!e[0].isIntersecting || shown >= result.length) return;
    const a = result.slice(shown, shown + 60); shown += 60;
    $('#items').insertAdjacentHTML('beforeend', a.map(f => VW[S.view][1](f)).join(''));
    io.unobserve(e[0].target); io.observe(e[0].target);
  }, {rootMargin: '900px'});
  io.observe($('.more')); if (l[0]) preview(l[0].k);
};
// Na lista, a imagem do filme sob o cursor aparece ao lado
const preview = k => { const e = $('#pv'), f = by[k]; if (e && e.dataset.k !== k) { e.dataset.k = k; e.innerHTML = still(f) + `<p>${esc([f.o, (f.c || []).join(', '), mins(f.m)].filter(Boolean).join('. '))}</p>`; } };
for (const x of ['pointerover', 'focusin']) main.addEventListener(x, e => { const r = e.target.closest?.('[data-lk]'); if (r) preview(r.dataset.lk); });

/* ficha */
const similar = f => {
  const kw = new Set(f.kw), th = new Set(themes(f.k)), sg = new Set(f.sg), idf = k => 3 / Math.log2(1 + (themesBy[k] || 1));
  return films.filter(g => g !== f).map(g => {
    let s = 0; const why = [];
    if (g.d.some(d => f.d.includes(d))) { s += 5; why.push('mesma realização'); }
    const k = (g.kw || []).filter(x => kw.has(x)); for (const x of k) s += idf(x);
    const t = themes(g.k).filter(x => th.has(x)); s += t.length * 4;
    if (t.length) why.push(t[0]); else if (k.length) why.push(k.sort((a, b) => idf(b) - idf(a))[0]);
    s += (g.sg || []).filter(x => sg.has(x)).length * .4 + (g.g === f.g ? .5 : 0) + (g.c || []).filter(x => f.c?.includes(x)).length * .4 + (dec(g) === dec(f) ? .4 : 0);
    return [s, g, why];
  }).filter(x => x[2].length).sort((a, b) => b[0] - a[0]).slice(0, 6);
};
const plinks = a => a.map(p => `<button class="link" data-a="go" data-k="p" data-v="${esc(p)}">${esc(p)}</button>`).join(', ');
// Metade esquerda da estrela: meio ponto
const starsFor = r => `<span class="stars" role="group" aria-label="A minha pontuação">${[1, 2, 3, 4, 5].map(i => `<button data-a="rate" data-v="${i}" aria-label="${i} de 5" aria-pressed="${r === i}" class="${i <= r ? 's' : i - .5 === r ? 'h' : ''}">★</button>`).join('')}</span>`;
const off = () => canWrite ? '' : ' disabled';
// Uma coluna por pessoa: pontuação, marcas e o que veio do IMDb e do Letterboxd
const vCmp = k => {
  const c = PS.map(p => {
    const m = markOf(p, k), v = by[k].ra?.[p.lb], r = nota(p, k), im = v ? [v.i && `${n1(v.i)} em 10 no IMDb`, v.l && `${n1(v.l)} em 5 no Letterboxd`, v.h && 'gostou no Letterboxd'].filter(Boolean).join(', ') || 'Sem pontuação no Letterboxd' : '';
    const l = [m.w && 'Quer ver', m.s && (m.s === 1 ? 'Já viu' : 'Viu em ' + date(m.s + 'T12:00')), m.f && 'Favorito'].filter(Boolean).join('. ');
    return {tem: r || l, h: `<div><h2>${esc(p.nome)}</h2><p class="pn">${r ? `${n1(r)}<small> em 5</small>` : '<small>Sem pontuação</small>'}</p>${l ? `<p>${l}.</p>` : ''}${im ? `<p class="mut sm">${im}${v.d ? ', ' + date(v.d + 'T12:00') : ''}</p>` : ''}</div>`};
  });
  return c.some(x => x.tem) ? c.map(x => x.h).join('') : '';
};
const vActs = f => {
  const m = mark(f.k);
  return `<div class="row"><button data-a="mk" data-v="w" aria-pressed="${!!m.w}" class="${m.w ? 'on' : ''}"${off()}>${ic('w')}Quero ver</button><button data-a="mk" data-v="s" aria-pressed="${!!m.s}" class="${m.s ? 'on' : ''}"${off()}>${ic('s')}Já vi</button><button data-a="mk" data-v="f" aria-pressed="${!!m.f}" class="${m.f ? 'on' : ''}"${off()}>${ic('f')}Favorito</button><button data-a="tolist"${off()}>Juntar a uma lista</button>${canWrite ? starsFor(nota(PS[0], f.k)) : ''}</div>
  ${m.s ? `<label class="row sm" style="margin-top:8px">Visto em <input type="date" id="seen" value="${esc(m.s === 1 ? '' : m.s)}" style="width:auto"></label>` : ''}`;
};
// Um grupo por festival e ano: «Oscars 1967» e, ao lado, o que ganhou
const prizes = a => { const g = new Map(); for (const x of a) { const [f, ...r] = x.split(' — '); g.set(f, [...(g.get(f) || []), ...(r.length ? [r.join(' — ')] : [])]); } const r = [...g].map(([f, l]) => `<p>${esc(f)}${l.length ? ': ' + l.map(esc).join('; ') : ''}</p>`), n = r.length > 4 ? 3 : 4; return r.slice(0, n).join('') + (r[n] ? `<details><summary>Ver mais ${r.length - n}</summary>${r.slice(n).join('')}</details>` : ''); };
const vNotes = k => {
  const l = notes.filter(n => n.k === k).sort((a, b) => b.at - a.at);
  return l.map(n => `<article class="note"><div class="row sm"><b>${esc(PS.find(p => p.id === n.by)?.nome || 'Nota')}</b><span class="mut">${date(n.at)}</span><span class="grow"></span>${canWrite && (n.by === me || !PS.some(p => p.id === n.by)) ? `<button class="link" data-a="nedit" data-v="${esc(n.id)}">Editar</button><button class="link" data-a="ndel" data-v="${esc(n.id)}">Apagar</button>` : ''}</div><p>${esc(n.text)}</p></article>`).join('') + Object.entries(by[k].ra || {}).filter(([, v]) => v.t).map(([p, v]) => `<article class="note"><div class="row sm"><b>Crítica no Letterboxd</b><span class="mut">${esc(p)}</span></div><p>${esc(v.t)}</p></article>`).join('') || '<p class="mut">Ainda não há notas sobre este filme.</p>';
};
const vThemes = k => { const own = Object.fromEntries(tagsOf(k).map(t => [t.name, 1])), more = canWrite ? [...tags].filter(t => !t.f?.[k]).sort((a, b) => tagN(b) - tagN(a)).slice(0, 8) : []; return (themes(k).map(t => `<span class="row" style="gap:0"><button class="tag t" data-a="go" data-k="tag" data-v="${esc(t)}">#${esc(t)}</button>${own[t] && canWrite ? `<button class="link" style="padding:8px" data-a="tdel" data-v="${esc(t)}" aria-label="Retirar ${esc(t)}">×</button>` : ''}</span>`).join('') || '<span class="mut">Ainda sem tags.</span>') + (more.length ? `<div class="row" style="flex-basis:100%;margin-top:6px"><span class="mut sm">Juntar:</span>${more.map(t => `<button class="tag" data-a="tadd" data-v="${esc(t.name)}">+ ${esc(t.name)}</button>`).join('')}</div>` : ''); };
const vIn = k => { const l = lists.filter(l => l.items?.[k]); return l.length ? `<p style="margin-top:12px">Está em: ${l.map(l => `<a href="#l-${esc(l.id)}">${esc(l.name)}</a>`).join(', ')}</p>` : ''; };
const vFilm = k => {
  const f = by[k]; if (!f) { main.innerHTML = '<div class="wrap"><h1>Este filme já não está no catálogo</h1><p class="lead"><a href="#filmes">Voltar aos filmes</a></p></div>'; return; }
  const d = (t, v) => v ? `<dt>${t}</dt><dd>${v}</dd>` : '', dk = 'n-' + k;
  const sim = similar(f);
  const head = [f.ys || f.y, (f.c || []).join(', '), mins(f.m), f.ep && f.ep + ' episódios'].filter(Boolean);
  main.innerHTML = `<div class="wrap"><button class="link back" data-a="back">← Voltar</button><div class="imgs ${f.st ? '' : 'solo'}">${f.st ? still(f) : ''}${poster(f)}</div>
  <h1 class="ft">${esc(f.t)}</h1><p class="cr">${plinks(f.d)}. ${head.map(esc).join('. ')}.</p>${f.o || f.p ? `<p class="cr mut">${[f.o, f.p && 'Em português: ' + f.p].filter(Boolean).map(esc).join('. ')}</p>` : ''}
  <div class="film"><div>
  <p class="lead">${esc(f.s)}</p>
  ${f.a ? `<section class="pr" aria-label="Prémios"><h2>Prémios</h2>${prizes(f.a)}</section>` : ''}
  <p class="stat ${f.x ? '' : 'in'}"><b>${f.x ? 'Fora do arquivo' : 'No arquivo'}</b>${f.x ? '' : ' ' + esc((f.l || [])[0] || '')}</p>
  <div class="cmp" id="cmp">${vCmp(k)}</div>
  <div class="acts" id="acts">${vActs(f)}</div>
  <section class="sec"><h2>Notas</h2><form class="form" data-form="note"><textarea id="${esc(dk)}" data-d aria-label="Escrever uma nota" placeholder="O que ficou deste filme?"${off()}>${esc(S.drafts[dk])}</textarea><div class="row"><button class="go"${off()}>Guardar nota</button></div></form><div id="notes" style="margin-top:14px">${vNotes(k)}</div>${f.n ? `<p class="mut sm" style="margin-top:12px">No Excel: ${esc(f.n)}</p>` : ''}</section>
  </div><aside>
  <section class="sec"><h2>Géneros</h2><p class="row">${f.g ? `<button class="tag" data-a="go" data-k="g" data-v="${esc(f.g)}">${esc(f.g)}</button>` : ''}${(f.sg || []).map(c => `<button class="tag" data-a="go" data-k="sg" data-v="${esc(c)}">${esc(c)}</button>`).join('')}${(f.c || []).map(c => `<button class="tag" data-a="go" data-k="c" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</p></section>
  <section class="sec"><h2>Ficha técnica</h2><dl>${d('Elenco', f.ca && plinks(f.ca))}${d('Argumento', f.wr && plinks(f.wr))}${d('Fotografia', f.dp && plinks(f.dp))}${d('Montagem', f.ed && plinks(f.ed))}${d('Música', f.mu && plinks(f.mu))}${d('Ligações', [/^https:/.test(f.i || '') && `<a href="${esc(f.i)}">${/boxd/.test(f.i) ? 'Letterboxd' : 'IMDb'}</a>`, f.tm && `<a href="https://www.themoviedb.org/${esc(f.tm)}">TMDB</a>`].filter(Boolean).join(', '))}</dl></section>
  <section class="sec"><h2>Tags</h2><div class="row" id="themes">${vThemes(k)}</div><form class="form" data-form="theme" style="margin-top:12px"><div class="row"><input id="tn" data-d list="tl" value="${esc(S.drafts.tn)}" placeholder="Novas tags, separadas por vírgulas" aria-label="Novas tags" maxlength="200"${off()}><button${off()}>Acrescentar</button></div><datalist id="tl">${allTags().map(([t]) => `<option value="${esc(t)}">`).join('')}</datalist></form><div id="inl">${vIn(k)}</div>
  ${f.kw ? `<p class="mut sm" style="margin:16px 0 8px">Palavras-chave do TMDB, em inglês</p><div class="row">${f.kw.map(t => `<button class="tag" data-a="go" data-k="kw" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}</section>
  ${f.x ? '' : `<section class="sec"><h2>Onde está</h2>`}${(f.l || []).map(l => `<div class="row" style="flex-wrap:nowrap"><span class="grow" style="overflow-wrap:anywhere">${esc(l)}</span><button data-a="path" data-v="${esc(l)}">Copiar caminho</button></div>`).join('')}${f.x ? '' : '</section>'}
  </aside></div>${sim.length ? `<section class="sec"><h2>Para ver a seguir</h2><div class="stills">${sim.map(([s, g, w]) => scard(g, `<span class="mut wy">${esc(w.join(', '))}</span>`)).join('')}</div></section>` : ''}</div>`;
};

/* hoje */
const hPool = () => { const h = S.h; return arch.filter(f => !f.se && okDur(f, h.dur) && (!h.g || f.g === h.g || f.sg?.includes(h.g)) && (!h.dec || dec(f) == h.dec) && (!h.c || f.c?.includes(h.c)) && okWho(f, h.who) && okSt(f.k, h.st)); };
const vHoje = () => {
  const h = S.h, sel = (k, l, o, all) => `<label class="f">${l}<select id="h-${k}" data-h="${k}">${opts(o, h[k], all)}</select></label>`;
  const pool = hPool();
  $('#hj').innerHTML = `<div class="hoje"><div class="wrap"><h1>O que vemos hoje?</h1><div class="panel">${sel('dur', 'Tempo que temos', Object.entries(DUR).map(([k, v]) => [k, v[0]]), 'Todo o tempo')}${sel('g', 'Género', FX.hg, 'Qualquer')}${sel('dec', 'Década', FX.adec, 'Qualquer')}${sel('c', 'País', FX.ac, 'Qualquer')}${sel('who', 'Realização', [['f', 'Com mulheres a realizar']], 'Todas')}${sel('st', 'Escolher entre', [['dn', 'Nenhum viu'], ...(PS[1] ? [['dq', 'Os dois querem']] : []), ['porver', 'Eu não vi'], ...(PS[1] ? [['o:porver', PS[1].nome + ' não viu']] : []), ['quero', 'Quero ver'], ['fav', 'Meus favoritos']], 'Todo o arquivo')}</div>
  <div class="row"><button class="big" data-a="draw"${pool.length ? '' : ' disabled'}>Sortear três</button><span style="margin-top:16px">entre ${films_(pool.length)} do arquivo${{dn: ' que nenhum viu', porver: ' que ainda não vi'}[h.st] || ''}</span><span class="grow"></span><button class="alt" data-a="go" data-k="arq" data-v="1">Pesquisar no arquivo</button></div></div></div>
  <div class="wrap">${S.pick.length ? `<div class="pick">${S.pick.map(k => by[k]).filter(Boolean).map(f => scard(f, `<span class="sy">${esc(f.s)}</span>`)).join('')}</div>` : `<p class="lead">${pool.length ? 'Escolham as condições e tirem três filmes à sorte.' : 'Nenhum filme cumpre todas as condições. Alarguem uma delas.'}</p>`}</div>`;
};
const draw = () => { const p = hPool(), o = []; const fresh = p.filter(f => !S.pick.includes(f.k)), src = fresh.length >= 3 ? fresh : p; while (o.length < 3 && src.length) o.push(src.splice(Math.random() * src.length | 0, 1)[0].k); S.pick = o; };

/* listas */
const vListas = () => {
  main.innerHTML = `<div class="wrap"><h1>Listas e ciclos</h1><p class="lead" style="margin-top:10px">Para juntar filmes por tema, preparar uma sessão ou desenhar um programa inteiro, com datas e textos.</p>
  <form class="form" data-form="list" style="margin-top:18px"><div class="row"><input id="ln" data-d value="${esc(S.drafts.ln)}" placeholder="Nome da nova lista" aria-label="Nome da nova lista" maxlength="120"${off()}><select id="lk" data-d aria-label="Tipo">${Object.entries(LK).map(([a, b]) => `<option value="${a}"${S.drafts.lk === a ? ' selected' : ''}>${b}</option>`).join('')}</select><button class="go"${off()}>Criar</button></div></form>
  ${!ready ? '<p class="mut" style="margin-top:24px">As listas aparecem aqui assim que houver ligação.</p>' : lists.length ? `<div class="lists">${[...lists].sort((a, b) => b.at - a.at).map(l => { const it = items(l); return `<a class="lc" href="#l-${esc(l.id)}"><div class="fan">${it.slice(0, 5).map(([k]) => poster(by[k])).join('')}</div><h3>${esc(l.name)}</h3><span class="mut">${LK[l.kind] || 'Lista'}, ${films_(it.length)}</span></a>`; }).join('')}</div>` : '<p style="margin-top:24px" class="lead">Ainda não há listas. Crie a primeira aqui, ou pesquise em Filmes e junte os resultados de uma vez.</p>'}</div>`;
};
const vLista = id => {
  const l = lists.find(l => l.id === id);
  if (!l) { main.innerHTML = `<div class="wrap"><h1>${ready ? 'Esta lista já não existe' : 'A abrir a lista'}</h1><p class="lead"><a href="#listas">Ver todas as listas</a></p></div>`; return; }
  const it = items(l), fs = it.map(([k]) => by[k]), c = l.kind === 'ciclo', tot = fs.reduce((a, f) => a + (f.m || 0), 0), cs = new Set(fs.flatMap(f => f.c || [])), ys = fs.map(f => f.y).filter(Boolean);
  main.innerHTML = `<div class="wrap"><a href="#listas">← Listas e ciclos</a><form class="form" style="margin-top:14px" data-form="none"><input id="l-name" data-l="name" value="${esc(l.name)}" aria-label="Nome" maxlength="120" class="lname"${off()}><textarea id="l-desc" data-l="desc" aria-label="Apresentação" placeholder="${c ? 'Texto de apresentação do ciclo' : 'Sobre esta lista'}"${off()}>${esc(l.desc)}</textarea><div class="row"><select id="l-kind" data-l="kind" aria-label="Tipo"${off()}>${Object.entries(LK).map(([a, b]) => `<option value="${a}"${l.kind === a ? ' selected' : ''}>${b}</option>`).join('')}</select><button type="button" data-a="copyl">Copiar programa</button><button type="button" data-a="dellist"${off()}>Apagar</button></div></form>
  ${it.length ? `<p class="sum">${films_(it.length)}, ${mins(tot)} no total. ${cs.size} ${cs.size === 1 ? 'país' : 'países'}, de ${Math.min(...ys)} a ${Math.max(...ys)}. ${fs.filter(f => f.w).length} com mulheres a realizar.${fs.some(f => f.x) ? ` ${fs.filter(f => !f.x).length} no arquivo, ${fs.filter(f => f.x).length} por arranjar.` : ''}</p>` : '<p class="lead">A lista está vazia. Abra um filme e escolha “Juntar a uma lista”, ou junte os resultados de uma pesquisa em <a href="#filmes">Filmes</a>.</p>'}
  ${it.map(([k, v], i) => { const f = by[k]; return `<div class="it"><a href="#f-${esc(k)}" aria-label="${esc(f.t)}">${poster(f)}</a><div><h3><a href="#f-${esc(k)}" style="text-decoration:none">${esc(f.t)}</a></h3><span class="mut">${esc(f.d.join(', '))}, ${f.y || ''}${f.m ? ', ' + mins(f.m) : ''}${f.x ? ', <b>fora do arquivo</b>' : ''}</span><div class="inp" ${c ? '' : 'style="grid-template-columns:1fr"'}>${c ? `<input type="datetime-local" id="d-${esc(k)}" data-i="d" data-k="${esc(k)}" value="${esc(v.d)}" aria-label="Data da sessão"${off()}>` : ''}<input id="i-${esc(k)}" data-i="n" data-k="${esc(k)}" value="${esc(v.n)}" placeholder="${c ? 'Porquê neste programa?' : 'Comentário'}" aria-label="Comentário a ${esc(f.t)}"${off()}></div></div><div class="mv"><button data-a="up" data-v="${i}" aria-label="Subir"${i && canWrite ? '' : ' disabled'}>↑</button><button data-a="down" data-v="${i}" aria-label="Descer"${i < it.length - 1 && canWrite ? '' : ' disabled'}>↓</button><button data-a="rmi" data-k="${esc(k)}" aria-label="Retirar da lista"${off()}>×</button></div></div>`; }).join('')}</div>`;
};
const listText = l => [l.name, l.desc, ...items(l).map(([k, v], i) => { const f = by[k]; return `${v.d ? new Date(v.d).toLocaleString('pt-PT', {dateStyle: 'full', timeStyle: 'short'}) + '\n' : (i + 1) + '. '}${f.t}${f.o ? ' (' + f.o + ')' : ''}\n${f.d.join(', ')}, ${(f.c || []).join('/')}, ${f.y || 's.d.'}${f.m ? ', ' + f.m + ' min' : ''}${v.n ? '\n' + v.n : ''}`; })].filter(Boolean).join('\n\n');

/* retrato */
const MAPN = {'United States of America': 'Estados Unidos', 'Russia': 'Rússia', 'Dem. Rep. Congo': 'RD Congo', 'Dominican Rep.': 'República Dominicana', 'Bosnia and Herz.': 'Bósnia e Herzegovina', 'Macedonia': 'Macedónia do Norte'};
const EN = {'Canada': 'Canadá', 'Kazakhstan': 'Cazaquistão', 'Indonesia': 'Indonésia', 'Kenya': 'Quénia', 'Norway': 'Noruega', 'Mexico': 'México', 'Uruguay': 'Uruguai', 'Brazil': 'Brasil', 'Colombia': 'Colômbia', 'France': 'França', 'Mauritania': 'Mauritânia', 'Benin': 'Benim', 'Niger': 'Níger', 'Lebanon': 'Líbano', 'Madagascar': 'Madagáscar', 'Palestine': 'Palestina', 'Tunisia': 'Tunísia', 'Algeria': 'Argélia', 'Jordan': 'Jordânia', 'United Arab Emirates': 'Emirados Árabes Unidos', 'Qatar': 'Catar', 'Cambodia': 'Camboja', 'Thailand': 'Tailândia', 'Myanmar': 'Mianmar', 'Vietnam': 'Vietname', 'North Korea': 'Coreia do Norte', 'South Korea': 'Coreia do Sul', 'India': 'Índia', 'Bhutan': 'Butão', 'Afghanistan': 'Afeganistão', 'Iran': 'Irão', 'Sweden': 'Suécia', 'Ukraine': 'Ucrânia', 'Poland': 'Polónia', 'Austria': 'Áustria', 'Hungary': 'Hungria', 'Romania': 'Roménia', 'Lithuania': 'Lituânia', 'Estonia': 'Estónia', 'Germany': 'Alemanha', 'Bulgaria': 'Bulgária', 'Greece': 'Grécia', 'Turkey': 'Turquia', 'Albania': 'Albânia', 'Croatia': 'Croácia', 'Switzerland': 'Suíça', 'Luxembourg': 'Luxemburgo', 'Belgium': 'Bélgica', 'Netherlands': 'Países Baixos', 'Spain': 'Espanha', 'Ireland': 'Irlanda', 'New Zealand': 'Nova Zelândia', 'Australia': 'Austrália', 'Italy': 'Itália', 'Denmark': 'Dinamarca', 'United Kingdom': 'Reino Unido', 'Philippines': 'Filipinas', 'Malaysia': 'Malásia', 'Slovenia': 'Eslovénia', 'Finland': 'Finlândia', 'Czechia': 'Chéquia', 'Japan': 'Japão', 'Yemen': 'Iémen', 'Cyprus': 'Chipre', 'Morocco': 'Marrocos', 'Egypt': 'Egito', 'Serbia': 'Sérvia'};
const bars = (l, k, fmt = x => x) => { const m = Math.max(...l.map(x => x[1])); return l.map(([v, n]) => `<button class="b" data-a="go" data-k="${k}" data-v="${esc(v)}"><span>${esc(fmt(v))}</span><i style="width:${n / m * 100}%"></i><span>${n}</span></button>`).join(''); };
const count0 = count;
const vRetrato = () => {
  const films = arch, count = (fn) => count0(fn, arch), cc = count(f => f.c), cm = Object.fromEntries(cc), hrs = Math.round(films.reduce((a, f) => a + (f.m || 0), 0) / 60), seen = films.filter(f => PS.some(p => markOf(p, f.k).s)).length, w = films.filter(f => f.w).length;
  const step = n => !n ? 'var(--line)' : `color-mix(in oklab,#fff ${n < 5 ? 30 : n < 20 ? 50 : n < 80 ? 74 : 100}%,#111)`, drawn = new Set();
  const paths = (map || []).map(p => { const c = MAPN[p.n] || EN[p.n] || p.n, n = cm[c]; if (n) drawn.add(c); return `<path d="${p.d}" style="fill:${step(n)}"${n ? ` data-c="${esc(c)}" data-n="${n}" data-a="go" data-k="c" data-v="${esc(c)}"` : ''}/>`; }).join('');
  $('#rt').innerHTML = `<div class="wrap" style="margin-top:56px"><h1>O arquivo em ${cc.length} países</h1><div class="nums"><div><b>${films.length.toLocaleString('pt-PT')}</b>filmes e séries</div><div><b>${hrs.toLocaleString('pt-PT')}</b>horas de filmes</div><div><b>${count(f => f.d).length.toLocaleString('pt-PT')}</b>pessoas a realizar</div><div><b>${Math.round(w / films.length * 100)}%</b>com mulheres a realizar</div>${canWrite ? `<div><b>${seen}</b>já vistos</div>` : ''}</div>
  ${map ? `<div class="map"><svg viewBox="0 0 1000 436" role="img" aria-label="Mapa dos países de produção; os mesmos números estão na lista de países">${paths}</svg></div><p class="mut sm" style="margin-top:8px">Mais claro, mais filmes: de 1 a 4, de 5 a 19, de 20 a 79, 80 ou mais. Uma coprodução conta em cada país. Fora do mapa: ${cc.filter(([c]) => !drawn.has(c)).map(([c, n]) => `<button class="link" data-a="go" data-k="c" data-v="${esc(c)}">${esc(c)}</button> (${n})`).join(', ')}.</p>` : ''}
  <div class="cols"><section class="sec"><h2>Décadas</h2>${bars(count(dec).sort((a, b) => a[0] - b[0]), 'dec', v => 'Anos ' + v)}</section><section class="sec"><h2>Países</h2>${bars(cc.slice(0, 15), 'c')}</section><section class="sec"><h2>Realizadores</h2>${bars(count(f => f.d).filter(x => x[0] !== 'Unknown' && x[0] !== 'Various').slice(0, 15), 'p')}</section><section class="sec"><h2>Subgéneros</h2>${bars(count(f => f.sg).slice(0, 15), 'sg')}</section></div></div>`;
};

const vArquivo = () => { main.innerHTML = '<div id="hj"></div><div id="rt"></div>'; vHoje(); vRetrato(); };

/* comparar: cada filme numa escala de 0 a 5, com um ponto por pessoa. A cor é da pessoa, seja quem for que esteja a ver */
const vComparar = () => {
  const P = porNome(), o = PS[1], cab = '<h1>Comparar pontuações</h1>';
  const l = films.filter(f => dif(f) >= 0), T = (a, b) => a.t.localeCompare(b.t, 'pt'), med = p => l.reduce((a, f) => a + nota(p, f.k), 0) / l.length;
  if (!o || !l.length) { main.innerHTML = `<div class="wrap">${cab}<p class="lead">${!ready ? 'A comparação aparece aqui assim que houver ligação.' : 'Ainda não há filmes avaliados pelos dois. Quando ambos derem estrelas ao mesmo filme, ele aparece aqui.'}</p>${o && ready ? `<p style="margin-top:20px"><button class="go" data-a="go" data-k="st" data-v="o:visto">Ver o que ${esc(o.nome)} já viu</button></p>` : ''}</div>`; return; }
  l.sort({dif: (a, b) => dif(b) - dif(a) || T(a, b), igual: (a, b) => dif(a) - dif(b) || best(b) - best(a) || T(a, b), av: (a, b) => best(b) - best(a) || T(a, b)}[S.cs]);
  main.innerHTML = `<div class="wrap">${cab}<div class="nums"><div><b>${l.length.toLocaleString('pt-PT')}</b>${l.length === 1 ? 'filme avaliado' : 'filmes avaliados'} pelos dois</div><div><b>${n1(l.reduce((a, f) => a + dif(f), 0) / l.length)}</b>de diferença, em média</div>${P.map((p, i) => `<div><b>${n1(med(p))}</b><i class="pt${i}"></i>média: ${esc(p.nome)}</div>`).join('')}</div>
  <div class="row bar"><span></span><select id="csort" aria-label="Ordenar">${[['dif', 'Maior desacordo'], ['igual', 'Maior acordo'], ['av', 'Melhor avaliados']].map(([k, n]) => `<option value="${k}"${S.cs === k ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
  <div>${l.map(f => { const v = P.map(p => nota(p, f.k)), a = Math.min(...v), b = Math.max(...v); return `<a class="dr" href="#f-${esc(f.k)}"><span class="dt"><b>${esc(f.t)}</b><span class="mut">${esc(f.d.join(', '))}, ${f.ys || f.y || 's.d.'}</span></span><span class="es" aria-hidden="true"><i class="li" style="left:${a * 20}%;width:${(b - a) * 20}%"></i>${v.map((x, i) => `<i class="pt${i}${a === b ? ' j' : ''}" style="left:${x * 20}%"></i>`).join('')}</span><span class="dn">${P.map((p, i) => `<span>${esc(p.nome)} <b>${n1(v[i])}</b></span>`).join('')}</span></a>`; }).join('')}</div></div>`;
};

/* tags */
const vTags = () => {
  const l = allTags(), m = Math.max(1, ...l.map(x => x[1])), own = Object.fromEntries(tags.map(t => [t.name, t.id]));
  main.innerHTML = `<div class="wrap"><h1>Tags</h1><p class="lead" style="margin-top:10px">As vossas palavras para os filmes. Tocar numa tag mostra os filmes que a têm, e a pesquisa também as encontra.</p>
  <form class="form" data-form="newtag" style="margin-top:18px"><div class="row"><input id="nt" data-d value="${esc(S.drafts.nt)}" placeholder="Nome da nova tag" aria-label="Nome da nova tag" maxlength="60"${off()}><button class="go"${off()}>Criar</button></div></form>
  ${!ready ? '<p class="mut" style="margin-top:24px">As tags aparecem aqui assim que houver ligação.</p>' : l.length ? `<div class="tl">${l.map(([t, n]) => `<div class="tr"><button class="link nm" style="font-size:${22 + 18 * Math.sqrt(n / m) | 0}px" data-a="go" data-k="tag" data-v="${esc(t)}">#${esc(t)}</button><span class="mut">${films_(n)}</span>${own[t] && canWrite ? `<button class="link sm" data-a="tren" data-v="${esc(own[t])}">Mudar nome</button><button class="link sm" data-a="tkill" data-v="${esc(own[t])}">Apagar</button>` : ''}</div>`).join('')}</div>` : '<p style="margin-top:24px" class="lead">Ainda não há tags. Crie uma aqui, acrescente-as na página de um filme, ou marque de uma vez todos os resultados de uma pesquisa em Filmes.</p>'}</div>`;
};
const tagFilms = (name, ks, on = true) => {
  name = name.trim().replace(/^#/, '').trim().toLowerCase(); if (!name) return Promise.resolve();
  const id = tags.find(t => norm(t.name) === norm(name))?.id || tagId(name), f = Object.fromEntries(ks.map(k => [k, on ? 1 : 0]));
  return write('t' + id, () => tags.some(t => t.id === id) ? db.doc('tags/' + id).update({f}) : db.doc('tags/' + id).set({name, by: me, at: Date.now(), f}));
};

/* navegação */
const view = () => location.hash.slice(1) || 'filmes';
let last = '', pos = {};
const render = () => {
  const v = view(), p = v.split('-')[0]; io?.disconnect(); dirty = false; $('.tip')?.remove();
  if (v.startsWith('f-')) vFilm(v.slice(2)); else if (v.startsWith('l-')) vLista(v.slice(2)); else if (['arquivo', 'hoje', 'retrato'].includes(v)) vArquivo(); else if (v === 'listas') vListas(); else if (v === 'tags') vTags(); else if (v === 'comparar') vComparar(); else vFilmes();
  $$('.top nav a').forEach(a => a.toggleAttribute('aria-current', a.hash === '#' + ({f: 'filmes', l: 'listas', hoje: 'arquivo', retrato: 'arquivo'}[p] || p)));
};
addEventListener('scroll', () => { if (last === view()) pos[last] = [scrollY, shown]; }, {passive: true});
addEventListener('hashchange', () => {
  const v = view(), keep = pos[v]; const isFilmes = v === 'filmes';
  render(); last = v;
  if (isFilmes && keep) { shown = Math.max(60, keep[1]); drawRes(true); }
  scrollTo(0, isFilmes && keep && !navTop ? keep[0] : 0); navTop = false;
});
let navTop = false;
// Dados novos: nunca redesenhar por baixo de quem está a escrever
const refresh = () => {
  if (!films.length) return;
  $$('[data-mk]').forEach(e => { const h = marks(e.dataset.mk); if (e.innerHTML !== h) e.innerHTML = h; });
  $$('[data-cp]').forEach(e => { const h = duas(e.dataset.cp); if (e.innerHTML !== h) e.innerHTML = h; });
  const v = view();
  if (v.startsWith('f-') && by[v.slice(2)]) {
    const k = v.slice(2), set = (s, h) => { const e = $(s); if (e && !e.contains(document.activeElement?.closest('input,textarea'))) e.innerHTML = h; };
    const dis = $('#main form button')?.disabled; if (dis === canWrite) return busy() ? dirty = true : render();
    set('#acts', vActs(by[k])); set('#cmp', vCmp(k)); set('#notes', vNotes(k)); set('#themes', vThemes(k)); set('#inl', vIn(k)); return;
  }
  if (v === 'filmes') { if (S.f.st || S.f.qv || S.f.av || S.sort === 'av' || S.f.kw || S.f.tag || S.f.q) drawRes(true); return; }
  if (['arquivo', 'hoje', 'retrato'].includes(v)) return;
  if (busy()) dirty = true; else render();
};
const busy = () => document.activeElement?.matches('#main input,#main textarea,#main select');
main.addEventListener('focusout', () => setTimeout(() => { if (dirty && !busy()) render(); }, 150));

/* escrita, uma de cada vez por documento */
const chain = {};
const write = (key, fn) => chain[key] = (chain[key] || Promise.resolve()).catch(() => {}).then(fn).catch(e => {
  toast(e?.code === 'quota_exceeded' ? 'O espaço para notas está cheio. Não ficou guardado.' : 'Não ficou guardado. Tente de novo.'); refresh(); throw e;
});
const quiet = p => p.catch(() => {});
const setMark = (k, d) => quiet(write('marks', () => db.doc('marks/' + me).update({films: {[k]: d}})));
const upList = (id, d) => write('l' + id, () => db.doc('lists/' + id).update(d));
const addTo = (l, ks) => { let o = Math.max(0, ...items(l).map(x => x[1].o)); const add = {}; for (const k of ks) if (!l.items?.[k]) add[k] = {o: ++o, n: '', d: ''}; const n = Object.keys(add).length; if (!n) return toast('Já lá estava.'); quiet(upList(l.id, {items: add}).then(() => toast(`${films_(n)} em “${l.name}”.`))); };
const newList = (name, kind, ks = []) => { const r = db.collection('lists').doc(); return write('l' + r.id, () => r.set({name, kind, desc: '', by: me, at: Date.now(), items: Object.fromEntries(ks.map((k, i) => [k, {o: i + 1, n: '', d: ''}]))})).then(() => r.id); };
let pend = [];
const askList = ks => {
  pend = ks;
  dlg.innerHTML = `<h2 id="dlgt">Juntar ${ks.length === 1 ? 'a uma lista' : films_(ks.length) + ' a uma lista'}</h2>${[...lists].sort((a, b) => b.at - a.at).map(l => `<button class="opt" data-a="pickl" data-v="${esc(l.id)}"><span>${esc(l.name)}</span><span class="mut">${items(l).length}</span></button>`).join('')}<form data-form="dlist" class="form" style="margin-top:14px"><input id="dn" placeholder="Nome de uma lista nova" aria-label="Nome de uma lista nova" maxlength="120"><div class="row"><button class="go">Criar e juntar</button><button type="button" data-a="close">Cancelar</button></div></form>`;
  dlg.showModal();
};
const askDel = (t, a, v) => { dlg.innerHTML = `<h2 id="dlgt">${esc(t)}</h2><p style="margin:10px 0 16px">Não é possível recuperar.</p><div class="row"><button class="go" data-a="${a}" data-v="${esc(v)}">Apagar</button><button data-a="close">Cancelar</button></div>`; dlg.showModal(); };

// Cada conta diz uma vez de quem é
const guardarNome = n => write('p' + me, () => db.doc('pessoas/' + me).update({nome: n.trim()})).then(() => dlg.close());
const askNome = () => {
  if (!canWrite) return toast('Para mudar o perfil é preciso haver ligação.');
  const eu = pessoas.find(p => p.id === me)?.nome || '', l = raters.filter(r => !pessoas.some(p => p.id !== me && norm(p.nome) === norm(r)));
  dlg.innerHTML = `<h2 id="dlgt">De quem é este perfil?</h2><p class="mut" style="margin:8px 0 14px">As marcas, pontuações e notas feitas nesta conta ficam com este nome.</p>${l.map(r => `<button class="opt" data-a="sou" data-v="${esc(r)}"><span>${esc(r)}</span><span class="mut">Com as avaliações importadas</span></button>`).join('')}<form data-form="nome" class="form" style="margin-top:14px"><input id="pn" value="${esc(l.includes(eu) ? '' : eu)}" placeholder="${l.length ? 'Outra pessoa: escreva o nome' : 'Nome'}" aria-label="Nome" maxlength="30"><div class="row"><button class="go">Guardar</button><button type="button" data-a="close">${eu ? 'Cancelar' : 'Agora não'}</button></div></form>`;
  dlg.showModal();
};

const go = (k, v) => { S.f = {...F0, ...(view() === 'arquivo' && outside() ? {arq: '1'} : {}), [k]: v}; navTop = true; if (view() === 'filmes') { render(); scrollTo(0, 0); } else location.hash = 'filmes'; };
const A = {
  home() { S.f = {...F0}; S.hero = true; pos = {}; navTop = true; if (view() === 'filmes') { render(); scrollTo(0, 0); navTop = false; } else location.hash = 'filmes'; },
  open(b) { S.open = !S.open; $('#panel').hidden = !S.open; b.setAttribute('aria-expanded', S.open); },
  unf(b) { S.f[b.dataset.v] = ''; vFilmes(); }, clear() { S.f = {...F0}; vFilmes(); },
  view(b) { S.view = b.dataset.v; drawRes(); },
  find() { S.hero = false; if (view() !== 'filmes') { navTop = true; location.hash = 'filmes'; } setTimeout(() => { const h = $('#hero'); if (h) h.hidden = true; scrollTo(0, 0); $('#q')?.focus(); }, 60); },
  addall() { if (!canWrite) return toast('As listas precisam de ligação.'); if (result.length > 300) return toast('São filmes a mais para uma lista. Aperte os filtros até 300.'); askList(result.map(f => f.k)); },
  csv() { copy(['Título\tTítulo original\tRealização\tAno\tPaíses\tMinutos\tGénero\tTags\tLocalização\tNo arquivo', ...result.map(f => [f.t, f.o, f.d.join('; '), f.y, (f.c || []).join('; '), f.m, f.g, themes(f.k).join('; '), (f.l || []).join('; '), f.x ? 'não' : 'sim'].map(x => x ?? '').join('\t'))].join('\n'), 'Tabela copiada. Pode colar numa folha de cálculo.'); },
  go(b) { go(b.dataset.k, b.dataset.v); },
  back() { history.length > 1 ? history.back() : location.hash = 'filmes'; },
  mk(b) { const k = view().slice(2), v = b.dataset.v, m = mark(k), d = v === 's' ? {s: m.s ? 0 : today(), ...(m.s ? {} : {w: 0})} : {[v]: m[v] ? 0 : 1}; setMark(k, d); },
  nome() { askNome(); }, sou(b) { quiet(guardarNome(b.dataset.v)); },
  rate(b, e) { const k = view().slice(2), q = b.getBoundingClientRect(), r = +b.dataset.v - (e.detail && e.clientX < q.left + q.width / 2 ? .5 : 0); setMark(k, {r: mark(k).r === r ? 0 : r}); },
  tolist() { askList([view().slice(2)]); }, close() { dlg.close(); },
  pickl(b) { dlg.close(); addTo(lists.find(l => l.id === b.dataset.v), pend); },
  path(b) { copy('/Volumes/' + b.dataset.v.split(' > ').join('/'), 'Caminho copiado.'); },
  nedit(b) { const n = notes.find(n => n.id === b.dataset.v); dlg.innerHTML = `<h2 id="dlgt">Editar</h2><form class="form" data-form="nedit" data-v="${esc(n.id)}" style="margin-top:12px"><textarea id="ne" aria-label="Texto" style="min-height:200px">${esc(n.text)}</textarea><div class="row"><button class="go">Guardar</button><button type="button" data-a="close">Cancelar</button></div></form>`; dlg.showModal(); },
  ndel(b) { askDel('Apagar esta nota?', 'ndel2', b.dataset.v); }, ndel2(b) { dlg.close(); quiet(write('n' + b.dataset.v, () => db.doc('notes/' + b.dataset.v).delete())); },
  tdel(b) { quiet(tagFilms(b.dataset.v, [view().slice(2)], false)); }, tadd(b) { quiet(tagFilms(b.dataset.v, [view().slice(2)])); },
  tagall() { if (!canWrite) return toast('As tags precisam de ligação.'); pend = result.map(f => f.k); dlg.innerHTML = `<h2 id="dlgt">Pôr uma tag em ${films_(pend.length)}</h2><form class="form" data-form="tagall" style="margin-top:12px"><input id="ta" list="tal" placeholder="Nome da tag" aria-label="Nome da tag" maxlength="60"><datalist id="tal">${allTags().map(([t]) => `<option value="${esc(t)}">`).join('')}</datalist><div class="row"><button class="go">Pôr tag</button><button type="button" data-a="close">Cancelar</button></div></form>`; dlg.showModal(); },
  tren(b) { const t = tags.find(t => t.id === b.dataset.v); dlg.innerHTML = `<h2 id="dlgt">Mudar o nome da tag</h2><p class="mut" style="margin:6px 0 12px">Se já houver uma tag com o nome novo, ficam juntas.</p><form class="form" data-form="tren" data-v="${esc(t.id)}"><input id="tr" value="${esc(t.name)}" aria-label="Nome" maxlength="60"><div class="row"><button class="go">Guardar</button><button type="button" data-a="close">Cancelar</button></div></form>`; dlg.showModal(); },
  tkill(b) { askDel(`Apagar a tag “${tags.find(t => t.id === b.dataset.v).name}”?`, 'tkill2', b.dataset.v); }, tkill2(b) { dlg.close(); quiet(write('t' + b.dataset.v, () => db.doc('tags/' + b.dataset.v).delete())); },

  draw() { draw(); vHoje(); $('.pick')?.scrollIntoView({block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'}); },
  dellist() { askDel('Apagar esta lista?', 'dellist2', view().slice(2)); }, dellist2(b) { dlg.close(); quiet(write('l' + b.dataset.v, () => db.doc('lists/' + b.dataset.v).delete()).then(() => location.hash = 'listas')); },
  copyl() { copy(listText(lists.find(l => l.id === view().slice(2))), 'Programa copiado.'); },
  up(b) { swap(+b.dataset.v, -1); }, down(b) { swap(+b.dataset.v, 1); },
  rmi(b) { quiet(upList(view().slice(2), {items: {[b.dataset.k]: null}})); },
};
const swap = (i, d) => { const l = lists.find(l => l.id === view().slice(2)), it = items(l); const x = it.splice(i, 1)[0]; it.splice(i + d, 0, x); quiet(upList(l.id, {items: Object.fromEntries(it.map(([k], j) => [k, {o: j + 1}]))})); };
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) A[b.dataset.a]?.(b, e); if (e.target.closest('.top nav a')) { navTop = true; if (e.target.closest('a').hash === '#' + view()) { scrollTo(0, 0); navTop = false; } } });
let qt;
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { S.f.q = t.value; clearTimeout(qt); qt = setTimeout(drawRes, 160); }
  if ('d' in t.dataset) S.drafts[t.id] = t.value;
});
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.f) { S.f[d.f] = t.value; drawRes(); }
  if (d.h) { S.h[d.h] = t.value; S.pick = []; vHoje(); $('#h-' + d.h).focus(); }
  if (t.id === 'csort') { S.cs = t.value; vComparar(); $('#csort').focus(); }
  if (t.id === 'sort') { if (t.value === 'rand') { S.seed = Math.random() * 1e9 | 0; shuffle(); } S.sort = t.value; drawRes(); }
  if (t.id === 'seen') setMark(view().slice(2), {s: t.value || 1});
  if (d.l) quiet(upList(view().slice(2), {[d.l]: d.l === 'name' ? t.value.trim() || 'Sem nome' : t.value}));
  if (d.i) quiet(upList(view().slice(2), {items: {[d.k]: {[d.i]: t.value}}}));
});
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target.dataset.form, k = view().slice(2);
  if (f === 'note') { const t = $('textarea', e.target), v = t.value.trim(); if (!v) return t.focus(); const r = db.collection('notes').doc(); quiet(write('n' + r.id, () => r.set({k, title: by[k].t, by: me, at: Date.now(), text: v})).then(() => { if (t.value.trim() === v) { t.value = ''; delete S.drafts[t.id]; } toast('Guardado.'); })); }
  if (f === 'nome') { const v = $('#pn').value.trim(); if (!v) return $('#pn').focus(); quiet(guardarNome(v)); }
  if (f === 'nedit') { const id = e.target.dataset.v, v = $('#ne').value.trim(); if (!v) return; quiet(write('n' + id, () => db.doc('notes/' + id).update({text: v, ed: Date.now()})).then(() => dlg.close())); }
  if (f === 'theme') { const t = $('#tn'), v = t.value.split(',').filter(x => x.trim()); if (!v.length) return; quiet(Promise.all(v.map(x => tagFilms(x, [k]))).then(() => { t.value = ''; delete S.drafts.tn; })); }
  if (f === 'newtag') { const t = $('#nt'); if (!t.value.trim()) return t.focus(); quiet(tagFilms(t.value, []).then(() => { t.value = ''; delete S.drafts.nt; t.blur(); })); }
  if (f === 'tagall') { const v = $('#ta').value; if (!v.trim()) return $('#ta').focus(); quiet(tagFilms(v, pend).then(() => { dlg.close(); toast(`Tag posta em ${films_(pend.length)}.`); })); }
  if (f === 'tren') { const id = e.target.dataset.v, v = $('#tr').value.trim().replace(/^#/, '').toLowerCase(), t = tags.find(t => t.id === id), o = tags.find(x => x.id !== id && norm(x.name) === norm(v)); if (!v) return; quiet((o ? tagFilms(o.name, Object.keys(t.f || {}).filter(k => t.f[k])).then(() => write('t' + id, () => db.doc('tags/' + id).delete())) : write('t' + id, () => db.doc('tags/' + id).update({name: v}))).then(() => dlg.close())); }
  if (f === 'list') { const v = $('#ln').value.trim(); if (!v) return $('#ln').focus(); quiet(newList(v, $('#lk').value).then(id => { delete S.drafts.ln; location.hash = 'l-' + id; })); }
  if (f === 'dlist') { const v = $('#dn').value.trim(); if (!v) return $('#dn').focus(); quiet(newList(v, 'lista', pend).then(() => { dlg.close(); toast(`${films_(pend.length)} em “${v}”.`); })); }
});
main.addEventListener('pointermove', e => {
  const p = e.target.closest?.('path[data-c]'); let t = $('.tip'); if (!p) return t?.remove();
  if (!t) { t = document.createElement('div'); t.className = 'tip'; document.body.append(t); }
  t.textContent = `${p.dataset.c}: ${films_(+p.dataset.n)}`; t.style.left = Math.min(e.clientX + 12, innerWidth - 190) + 'px'; t.style.top = e.clientY + 14 + 'px';
});
main.addEventListener('pointerleave', () => $('.tip')?.remove());

const warn = t => { $('#warn').hidden = !t; $('#warn .wrap').textContent = t || ''; };
const connect = () => {
  ({db, eu: me} = window.arquivo);
  let slow = setTimeout(() => warn('As notas e as listas estão a demorar a responder. A pesquisa funciona na mesma.'), 10000), off;
  const got = new Set();
  const sub = (col, fn) => db.collection(col).onSnapshot(s => {
    fn(s.docs.map(d => ({id: d.id, ...d.data()})));
    if (!s.metadata.fromCache) got.add(col);
    if (got.size === 5 && !ready) { ready = canWrite = true; clearTimeout(slow); warn(''); if (!pessoas.some(p => p.id === me)) setTimeout(askNome, 300); }
    refresh();
  }, () => { clearTimeout(slow); canWrite = false; warn('Perdeu-se a ligação às notas e listas. Recarregue a página para continuar a escrever.'); refresh(); });
  // Uma quebra curta, como mudar de aplicação no telemóvel, não chega a avisar
  window.arquivo.ligado(on => {
    clearTimeout(off);
    if (on) { if (ready && !canWrite) { canWrite = true; warn(''); refresh(); } return; }
    off = setTimeout(() => { clearTimeout(slow); canWrite = false; warn('Sem ligação. Pode consultar tudo, mas não escrever.'); refresh(); }, 4000);
  });
  sub('pessoas', d => {
    const antes = JSON.stringify(PS); pessoas = d.filter(p => p.nome); juntarPessoas();
    $('#quem').textContent = 'Perfil: ' + (pessoas.find(p => p.id === me)?.nome || 'por escolher');
    if (JSON.stringify(PS) !== antes) busy() ? dirty = true : render();
  });
  sub('marks', d => docs = Object.fromEntries(d.map(x => [x.id, x])));
  sub('notes', d => notes = d); sub('lists', d => lists = d);
  sub('tags', d => tags = d);
};
const start = async d => {
  if (d?.f) S = {...S, ...d, f: {...F0, ...d.f}};
  films = window.arquivo.filmes; map = await fetch('map.json').then(r => r.json()).catch(() => null);
  for (const f of films) {
    by[f.k] = f; f.nt = norm([f.t, f.o, f.p].filter(Boolean).join('|')); f.nd = norm(f.d.join(' ')); f.dl = norm(f.d[0].split(' ').pop());
    f._ = norm([f.t, f.o, f.p, ...persons(f), f.s, f.n, ...(f.kw || []), ...(f.a || []), ...(f.c || []), ...(f.sg || []), f.g, f.y].join(' '));
    for (const k of f.kw || []) themesBy[k] = (themesBy[k] || 0) + 1;
  }
  arch = films.filter(f => !f.x); raters = [...new Set(films.flatMap(f => Object.keys(f.ra || {})))]; me = window.arquivo.eu; juntarPessoas();
  shuffle();
  const az = l => l.sort((a, b) => a[0].localeCompare(b[0], 'pt'));
  FX = {g: Object.keys(GI).map(g => [g, `${g} (${films.filter(f => f.g === g).length})`]), ac: az(facet(f => f.c, arch)), adec: count(dec, arch).sort((a, b) => b[0] - a[0]).map(([k, n]) => [k, `Anos ${k} (${n})`]), c: az(facet(f => f.c)), dec: count(dec).sort((a, b) => b[0] - a[0]).map(([k, n]) => [k, `Anos ${k} (${n})`]), sg: az(facet(f => f.sg)), hg: [...Object.keys(GI), ...az(count(f => f.sg).filter(x => x[1] > 5)).map(x => x[0])].map(x => [x, x])};
  if (!S.pick.length) draw();
  last = view(); render(); connect();
};
start();
}
