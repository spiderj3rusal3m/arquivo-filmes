// Entrada por palavra-passe, ligação à Firebase e cópia local dos dados para abrir sem internet.
// app.js só é carregado depois de alguém entrar e usa o que está em window.arquivo.
import cfg from './config.js';
import * as F from './vendor/firebase.js';

const $ = s => document.querySelector(s);
const main = $('#main');
const app = F.initializeApp(cfg);
const auth = F.initializeAuth(app, {persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence]});
const db = F.getDatabase(app);
if (cfg.emulador) { F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', {disableWarnings: true}); F.connectDatabaseEmulator(db, '127.0.0.1', 9000); }
const at = p => F.ref(db, p);

/* cópia local */
const local = new Promise((ok, no) => { const r = indexedDB.open('arquivo', 1); r.onupgradeneeded = () => r.result.createObjectStore('c'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const loja = async (modo, fn) => { try { const d = await local; return await new Promise((ok, no) => { const r = fn(d.transaction('c', modo).objectStore('c')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } catch { return undefined; } };
const ler = k => loja('readonly', s => s.get(k)), guardar = (k, v) => loja('readwrite', s => s.put(v, k)), limpar = () => loja('readwrite', s => s.clear());

/* documentos: coleção/id, com alterações parciais que não apagam o resto */
const partes = (o, base = '', r = {}) => { for (const [k, v] of Object.entries(o)) { const p = base + k; if (v && typeof v === 'object' && !Array.isArray(v)) partes(v, p + '/', r); else r[p] = v ?? null; } return r; };
const doc = p => ({
  id: p.split('/')[1],
  set: d => F.set(at(p), d),
  update: async d => { const r = partes(d); if (Object.keys(r).length) await F.update(at(p), r); },
  delete: () => F.remove(at(p)),
});
const collection = c => ({
  doc: () => doc(c + '/' + F.push(at(c)).key),
  onSnapshot(fn, erro) {
    let vivo = false;
    const dar = (v, fromCache) => fn({docs: Object.entries(v || {}).map(([id, d]) => ({id, data: () => d})), metadata: {fromCache}});
    ler('col:' + c).then(v => { if (v && !vivo) dar(v, true); });
    F.onValue(at(c), s => { vivo = true; const v = s.val(); guardar('col:' + c, v || {}); dar(v, false); }, erro);
  },
});

/* catálogo: um só texto JSON, só pedido outra vez quando a versão muda */
const semResposta = ms => new Promise((_, no) => setTimeout(() => no(new Error('tempo')), ms));
const catalogo = async () => {
  const c = await ler('catalogo');
  let v;
  try { const p = F.get(at('catalogo/v')); v = (await (c ? Promise.race([p, semResposta(4000)]) : p)).val(); }
  catch (e) { if (/permission/i.test(e.message)) throw e; if (c) return JSON.parse(c.dados); throw e; }
  if (!v) return null;
  if (c?.v === v) return JSON.parse(c.dados);
  const dados = (await F.get(at('catalogo/dados'))).val();
  await guardar('catalogo', {v, dados});
  return JSON.parse(dados);
};
/* registos novos do Letterboxd: juntam a nota ao filme, ou acrescentam o filme se ainda não estiver no catálogo */
const diario = async () => {
  try { const v = (await Promise.race([F.get(at('diario')), semResposta(4000)])).val() || {}; guardar('diario', v); return v; }
  catch { return await ler('diario') || {}; }
};
const juntar = (filmes, dia) => {
  const por = new Map(filmes.filter(f => f.tm).map(f => [f.tm, f]));
  for (const x of Object.values(dia)) {
    let f = por.get(x.tm);
    if (!f) { if (!x.f) continue; f = JSON.parse(x.f); filmes.push(f); por.set(x.tm, f); }
    const quem = Object.keys(f.ra || {})[0] || x.quem, a = f.ra?.[quem] || {};
    if (!a.d || !x.d || x.at > a.d) f.ra = {...f.ra, [quem]: {...a, ...(x.l ? {l: x.l} : {}), ...(x.h ? {h: 1} : {}), d: x.d || a.d}};
  }
  return filmes;
};
const enviar = async f => {
  let l; try { l = JSON.parse(await f.text()); } catch { l = null; }
  if (!Array.isArray(l) || !l.length || !l.every(x => x.k && x.t && Array.isArray(x.d))) return aviso('Este ficheiro não é o catálogo. Escolha o ficheiro catalogo.json.');
  if (!confirm(`Carregar ${l.length.toLocaleString('pt-PT')} títulos? Substituem o catálogo que está no site. As notas, listas, tags e marcas não mudam.`)) return;
  aviso('A enviar o catálogo…');
  try { await F.set(at('catalogo'), {v: Date.now(), dados: JSON.stringify(l)}); location.reload(); }
  catch { aviso('Não foi possível enviar o catálogo. Verifique a ligação e tente de novo.'); }
};
const aviso = t => { $('#warn').hidden = !t; $('#warn .wrap').textContent = t; };
$('#ficheiro').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) enviar(f); });
$('#atualizar').addEventListener('click', () => $('#ficheiro').click());

/* entrada e saída */
const sair = async () => { await limpar(); await F.signOut(auth); location.reload(); };
$('#sair').addEventListener('click', sair);
const ERRO = {'auth/network-request-failed': 'Sem ligação à internet.', 'auth/too-many-requests': 'Demasiadas tentativas. Espere uns minutos e tente de novo.', 'auth/user-disabled': 'Esta conta está desativada.'};
const vEntrar = () => {
  main.innerHTML = `<div class="wrap entrar"><h1>Filminhos</h1><form class="form" id="fe"><label class="f">Email<input id="em" type="email" autocomplete="username" required></label><label class="f">Palavra-passe<input id="pw" type="password" autocomplete="current-password" required></label><p id="er" role="alert" class="erro" hidden></p><div class="row"><button class="go">Entrar</button><button type="button" class="link" id="esq">Esqueci-me da palavra-passe</button></div></form></div>`;
  const er = t => { $('#er').hidden = !t; $('#er').textContent = t; };
  $('#fe').addEventListener('submit', async e => {
    e.preventDefault(); er(''); const b = $('#fe .go'); b.disabled = true;
    try { await F.signInWithEmailAndPassword(auth, $('#em').value.trim(), $('#pw').value); }
    catch (x) { er(ERRO[x.code] || 'O email ou a palavra-passe não estão certos.'); b.disabled = false; }
  });
  $('#esq').addEventListener('click', async () => {
    const m = $('#em').value.trim(); if (!m) { er('Escreva primeiro o seu email.'); return $('#em').focus(); }
    try { await F.sendPasswordResetEmail(auth, m); er('Se este email tiver acesso, vai receber uma mensagem para escolher outra palavra-passe.'); } catch (x) { er(ERRO[x.code] || 'Não foi possível enviar a mensagem. Confirme o email.'); }
  });
};
const vVazio = () => { main.innerHTML = '<div class="wrap entrar"><h1>Falta o catálogo</h1><p class="lead">Escolha o ficheiro catalogo.json. Só é preciso fazer isto uma vez, num dos aparelhos.</p><p style="margin-top:20px"><button class="go" id="esc">Escolher ficheiro</button></p></div>'; $('#esc').addEventListener('click', () => $('#ficheiro').click()); };
const vErro = e => {
  const sem = /permission/i.test(e.message);
  main.innerHTML = `<div class="wrap entrar"><h1>${sem ? 'Esta conta ainda não tem acesso' : 'Não foi possível abrir o catálogo'}</h1><p class="lead">${sem ? 'Falta juntá-la às regras da base de dados.' : 'Verifique a ligação à internet e recarregue a página.'}</p></div>`;
};

let aberto = false;
F.onAuthStateChanged(auth, async u => {
  if (!u) return aberto ? location.reload() : vEntrar();
  if (aberto) return; aberto = true;
  $('#quem').textContent = u.email; document.body.classList.remove('fora');
  main.innerHTML = '<div class="wrap"><p class="mut" id="load" style="padding-top:40px">A carregar os filmes…</p></div>';
  try {
    const [c, dia] = await Promise.all([catalogo(), diario()]); if (!c) return vVazio();
    const filmes = juntar(c, dia);
    window.arquivo = {eu: u.uid, filmes, db: {doc, collection}, ligado: fn => F.onValue(at('.info/connected'), s => fn(s.val()))};
    const s = document.createElement('script'); s.src = 'app.js'; document.body.append(s);
  } catch (e) { vErro(e); }
});

// Versão nova do site: recarrega sozinha, a não ser que alguém esteja a escrever
if ('serviceWorker' in navigator) {
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => {
    const vazia = () => ![...document.querySelectorAll('textarea,#pw')].some(e => e.value !== e.defaultValue) && !document.querySelector('dialog[open]');
    if (vazia()) return location.reload();
    const t = setInterval(() => { if (vazia()) { clearInterval(t); location.reload(); } }, 3000);
  }, {once: true});
  navigator.serviceWorker.register('sw.js').then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
}
