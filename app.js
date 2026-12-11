// Vicini di Banco — logica dell'app (JavaScript semplice, nessun framework)
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, VAPID_PUBLIC_KEY } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const app = document.getElementById('app');
const dialog = document.getElementById('dialog');
const toastEl = document.getElementById('toast');

let me = null;        // il mio profilo (my_context)
let session = null;
let feedFilter = 'tutto';

// ---------------------------------------------------------------------
// Utilità
// ---------------------------------------------------------------------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { toastEl.hidden = true; }, 3500);
}

function friendlyError(err) {
  const m = (err && (err.message || err.error_description)) || String(err);
  if (/duplicate key.*reports/i.test(m)) return 'Hai già segnalato questa persona.';
  if (/rate limit|too many|after \d+ seconds/i.test(m)) return 'Troppi tentativi: riprova tra qualche minuto.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Connessione assente. Riprova.';
  if (/Token has expired|invalid.*otp|otp.*invalid|expired/i.test(m)) return 'Codice sbagliato o scaduto.';
  if (/permission denied|row-level security|not authorized|JWT/i.test(m)) return 'Non hai il permesso per farlo. Se pensi sia un errore, esci e rientra.';
  if (/invalid.*email|email.*invalid/i.test(m)) return "Controlla l'email: sembra scritta male.";
  // I messaggi che arrivano dal nostro database sono già in italiano
  if (/^(Account|Invito|Sei già|Codice|Devi|Hai già|Fai già|Non fai|Non puoi|Puoi|Questa|Solo|Controlla|Foto non valida)/.test(m)) return m;
  return 'Qualcosa non ha funzionato. Riprova tra poco.';
}

function timeAgo(iso) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'ora';
  if (min < 60) return `${min} min fa`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} ${h === 1 ? 'ora' : 'ore'} fa`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ieri' : `${d} giorni fa`;
}

const hhmm = (iso) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const initial = (name) => esc((name || '?').trim().charAt(0).toUpperCase());
const REL = { nonno: 'nonna/o', familiare: 'familiare' };
const relTag = (r) => (REL[r] ? ` <span class="tag">${REL[r]}</span>` : '');

// Le mie sezioni (una persona può averne più di una: fratelli in sezioni o scuole diverse)
const mySections = () => ((me && me.sections && me.sections.length)
  ? me.sections : [{ id: me.class_id, class: me.class, school: me.school, city: me.city }]);
const manySchools = () => new Set(mySections().map((x) => x.school)).size > 1;
function sectionsLabel() {
  const s = mySections();
  return [...new Set(s.map((x) => x.school))]
    .map((sc) => `${s.filter((x) => x.school === sc).map((x) => x.class).join(', ')} · ${sc}`).join(' — ');
}
function sectionChips(name, selectedId, label) {
  const s = mySections();
  if (s.length < 2) return '';
  return `<fieldset><legend class="legend">${label}</legend><div class="chips">${s.map((x) =>
    `<button type="button" class="chip" data-${name}="${x.id}" aria-pressed="${x.id === selectedId}">${esc(x.class)}${manySchools() ? ' · ' + esc(x.school) : ''}</button>`).join('')}</div></fieldset>`;
}
function bindChips(name, onPick) {
  app.querySelectorAll(`[data-${name}]`).forEach((b) => b.onclick = () => {
    app.querySelectorAll(`[data-${name}]`).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    onPick(b.dataset[name]);
  });
}
async function refreshMe() {
  const { data } = await sb.rpc('my_context');
  if (data) me = data;
}

const KIND = {
  cerco: { label: 'CERCO', short: 'Cerco', hint: 'in prestito o in regalo', what: 'Cosa ti serve?', ph: 'Es. seggiolino auto' },
  presto: { label: 'PRESTO', short: 'Presto', hint: 'una cosa mia', what: 'Cosa presti?', ph: 'Es. lettino da campeggio' },
  regalo: { label: 'REGALO', short: 'Regalo', hint: 'non mi serve più', what: 'Cosa regali?', ph: 'Es. grembiuli taglia 4 anni' },
  vendo: { label: 'VENDO', short: 'Vendo', hint: 'usato, a poco', what: 'Cosa vendi?', ph: 'Es. passeggino leggero' },
};
const SCOPE = { classe: 'Classe', scuola: 'Scuola', citta: 'Città' };
const WHEN = { oggi: 'Oggi', domani: 'Domani', settimana: 'Questa settimana' };

const ICON = {
  home: '<path d="M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  pin: '<path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
};
const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

// Codici arrivati da un link di invito (?invito=...&classe=...)
(function keepInviteFromUrl() {
  const p = new URLSearchParams(location.search);
  if (p.get('invito')) localStorage.setItem('vdb_invito', p.get('invito'));
  if (p.get('invito') || p.get('classe')) history.replaceState(null, '', location.pathname + location.hash);
})();

// ---------------------------------------------------------------------
// Avvio e navigazione
// ---------------------------------------------------------------------

async function start() {
  if ((location.hash || '').startsWith('#/privacy')) return renderPrivacy();
  const { data } = await sb.auth.getSession();
  session = data.session;
  if (!session) return renderLogin();

  const { data: ctx, error } = await sb.rpc('my_context');
  if (error) { app.innerHTML = `<p class="error">${esc(friendlyError(error))}</p>`; return; }
  me = ctx;
  if (!me) return renderJoin();
  if (me.status === 'suspended') return renderSuspended();
  if (!me.privacy_at) return renderPrivacyConsent();
  if ((me.sections || []).length && me.sections.every((x) => x.approved === false)) return renderPending();
  route();
  offerInviteSection();
}

// Se chi è già iscritto apre un invito di un'altra sezione, propone di aggiungerla
async function offerInviteSection() {
  const t = localStorage.getItem('vdb_invito');
  if (!t) return;
  const info = await inviteInfo();
  localStorage.removeItem('vdb_invito');
  if (!info || mySections().some((x) => x.class === info.class && x.school === info.school)) return;
  openDialog(`<form class="stack">
    <h2>Aggiungere questa sezione?</h2>
    <p style="margin:0">Hai aperto un invito per <b>${esc(info.school)} · ${esc(info.class)}</b>.</p>
    <p class="muted" style="margin:0">Serve se hai un altro figlio in quella sezione: vedrai anche i suoi annunci.</p>
    <p class="error" hidden></p>
    <div class="row"><button type="button" class="btn ghost" data-close>No, grazie</button><button class="btn">Aggiungi</button></div>
  </form>`, async () => {
    const { error } = await sb.rpc('add_section_with_invite', { p_token: t });
    if (!error) { toast(`Aggiunta: ${info.class} · ${info.school}`); await refreshMe(); route(); }
    return error;
  });
}

function route() {
  if (!me || me.status !== 'active') return;
  const h = location.hash || '#/bacheca';
  if (h.startsWith('#/nuovo')) return renderNew();
  if (h.startsWith('#/modifica/')) return renderNew(h.slice('#/modifica/'.length));
  if (h.startsWith('#/parco')) return renderPark();
  if (h.startsWith('#/miei')) return renderMine();
  if (h.startsWith('#/profilo')) return renderProfile();
  if (APERTURA_CLASSI && h.startsWith('#/apri')) return renderStartClass(true); // spenta per ora
  return renderBoard();
}

window.addEventListener('hashchange', () => {
  if ((location.hash || '').startsWith('#/privacy')) return renderPrivacy();
  route();
});
// Si aggiorna da sola: quando riapri l'app e ogni 30 secondi per "Chi è al parco"
// Errori imprevisti dell'app: li annoto nel diario tecnico (al massimo 5 per volta) per il resoconto settimanale
let errLogged = 0;
const logErr = (m) => { if (errLogged++ < 5) pushLog(`ERRORE APP (${location.hash || '#/'}): ${m}`); };
window.addEventListener('error', (e) => logErr(e.message || 'errore'));
window.addEventListener('unhandledrejection', (e) => logErr((e.reason && e.reason.message) || String(e.reason)));

// Mentre si scrive, la barra in basso si nasconde: su Android salirebbe sopra la tastiera coprendo il campo
const isTyping = (el) => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit'].includes(el.type)));
document.addEventListener('focusin', (e) => { if (isTyping(e.target)) document.body.classList.add('typing'); });
document.addEventListener('focusout', () => setTimeout(() => { if (!isTyping(document.activeElement)) document.body.classList.remove('typing'); }, 50));
window.addEventListener('hashchange', () => document.body.classList.remove('typing'));

document.addEventListener('visibilitychange', () => {
  // solo sulla bacheca: nelle altre pagine non cancelliamo quello che stai scrivendo
  if (document.visibilityState === 'visible' && me && me.status === 'active' && document.getElementById('park')) renderBoard();
});
setInterval(() => {
  if (me && document.visibilityState === 'visible' && document.getElementById('park')) loadParkCard();
}, 30000);
sb.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') start();
});

function nav(active) {
  const item = (hash, ic, label) =>
    `<a href="${hash}" ${active === hash ? 'aria-current="page"' : ''}>${icon(ic)}${label}</a>`;
  return `<nav class="nav" aria-label="Navigazione">
    ${item('#/bacheca', 'home', 'Bacheca')}
    ${item('#/parco', 'pin', 'Parco')}
    <a href="#/nuovo" class="fab" aria-label="Nuovo annuncio">${icon('plus')}</a>
    ${item('#/miei', 'list', 'I miei')}
    ${item('#/profilo', 'user', 'Profilo')}
  </nav>`;
}

function backHeader(title) {
  return `<header class="top-back">
    <a href="#/bacheca" class="round" aria-label="Torna alla bacheca">${icon('back')}</a>
    <h1 style="font-size:34px">${esc(title)}</h1>
  </header>`;
}

// ---------------------------------------------------------------------
// Accesso (email + codice a 6 cifre, senza password)
// ---------------------------------------------------------------------

function renderLogin(step = 'email', email = '') {
  app.innerHTML = `
  <header class="top"><div>
    <h1>Vicini di Banco</h1>
    <p class="sub">Prestiti, regali e parco tra le famiglie della tua scuola.</p>
  </div></header>
  <div id="invBanner"></div>
  <div class="card stack" style="margin-top:18px">
    ${step === 'email' ? `
      <h2>Entra</h2>
      <p class="muted" style="margin:0">Ti mandiamo un'email per entrare. Niente password da ricordare.</p>
      <form id="f" class="stack">
        <div class="field"><label for="email">La tua email</label>
          <input class="input" id="email" type="email" autocomplete="email" required value="${esc(email)}"></div>
        <p class="error" id="err" hidden></p>
        <button class="btn block big">Mandami l'email</button>
        <a class="linkbtn quiet" href="#/privacy">Informativa privacy</a>
      </form>` : `
      <h2>Controlla l'email</h2>
      <p class="muted" style="margin:0">Abbiamo scritto a <b>${esc(email)}</b>. Apri l'email e tocca il link per entrare. Se nell'email trovi un codice, scrivilo qui sotto.</p>
      <form id="f" class="stack">
        <div class="field"><label for="code">Codice</label>
          <input class="input" id="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" required></div>
        <p class="error" id="err" hidden></p>
        <button class="btn block big">Entra</button>
        <button type="button" class="linkbtn quiet" id="again">Cambia email o rimanda l'email</button>
      </form>`}
  </div>`;

  const f = document.getElementById('f');
  const err = document.getElementById('err');
  const showErr = (e) => { err.textContent = friendlyError(e); err.hidden = false; };
  showInviteBanner();

  if (step === 'email') {
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = f.querySelector('button'); btn.disabled = true;
      const mail = document.getElementById('email').value.trim();
      const { error } = await sb.auth.signInWithOtp({
        email: mail,
        options: { emailRedirectTo: location.origin + location.pathname },
      });
      btn.disabled = false;
      if (error) return showErr(error);
      renderLogin('code', mail);
    };
  } else {
    document.getElementById('again').onclick = () => renderLogin('email', email);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = f.querySelector('button'); btn.disabled = true;
      const token = document.getElementById('code').value.trim();
      const { error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
      btn.disabled = false;
      if (error) return showErr(error);
      // onAuthStateChange → start()
    };
  }
}

// ---------------------------------------------------------------------
// Iscrizione alla classe (codice classe + invito)
// ---------------------------------------------------------------------

async function inviteInfo() {
  const t = localStorage.getItem('vdb_invito');
  if (!t) return null;
  const { data } = await sb.rpc('invite_info', { p_token: t });
  return data || null;
}

async function showInviteBanner() {
  const info = await inviteInfo();
  const box = document.getElementById('invBanner');
  if (!box || !info) return;
  box.innerHTML = `<div class="card" style="margin-top:14px;background:var(--yellow)">
    <p style="margin:0;font-weight:800">Sei stato invitato in:</p>
    <p style="margin:4px 0 0;font-family:var(--hand);font-size:24px;line-height:1.1">${esc(info.school)} · ${esc(info.class)}</p>
  </div>`;
}

async function renderJoin() {
  const invito = localStorage.getItem('vdb_invito') || '';
  const info = await inviteInfo();
  app.innerHTML = `
  <header class="top"><div>
    <h1>Benvenuto!</h1>
    <p class="sub">Ultimo passo: entra nella tua sezione.</p>
  </div></header>
  <form id="f" class="card stack" style="margin-top:18px">
    ${info ? `
      <div class="reply" style="background:var(--yellow)"><b>Stai entrando in:</b><br>
        <span style="font-family:var(--hand);font-size:24px;line-height:1.1">${esc(info.school)} · ${esc(info.class)}</span></div>` : `
      <p class="muted" style="margin:0">Per entrare ti serve l'invito di qualcuno della tua sezione. Apri il link che ti ha mandato, oppure incolla qui il link o il codice invito.</p>
      <div class="field"><label for="invito">Link o codice invito</label>
        <input class="input" id="invito" required value="${esc(invito)}"></div>`}
    <fieldset><legend class="legend">Chi sei per il bambino o la bambina?</legend>
      <div class="chips">
        <button type="button" class="chip" data-rel="genitore" aria-pressed="true">Genitore</button>
        <button type="button" class="chip" data-rel="nonno" aria-pressed="false">Nonna o nonno</button>
        <button type="button" class="chip" data-rel="familiare" aria-pressed="false">Altro familiare</button>
      </div>
    </fieldset>
    <div class="field"><label for="name">Come ti chiamano gli altri?</label>
      <input class="input" id="name" required minlength="2" maxlength="40" placeholder="Es. Giulia, mamma di Leo">
      <p class="hint">Solo il nome: niente cognome dei bambini.</p></div>
    <label style="display:flex;gap:10px;align-items:flex-start;font-size:13px">
      <input type="checkbox" id="rules" required style="width:20px;height:20px;margin-top:2px">
      <span>Accetto le regole (rispetto, niente attività commerciali, niente foto di bambini senza permesso; dopo 3 segnalazioni l'account viene sospeso) e ho letto l'<a href="#/privacy" target="_blank">informativa privacy</a>.</span>
    </label>
    <p class="error" id="err" hidden></p>
    <button class="btn block big">Entra nella sezione</button>
    <button type="button" class="linkbtn quiet" id="out">Esci</button>
  </form>
  ${info || !APERTURA_CLASSI ? '' : `<div class="card stack" style="margin-top:14px">
    <h2>Nessuno ti ha mandato un link?</h2>
    <p class="muted" style="margin:0">Se la tua classe non è ancora su Vicini di Banco, puoi chiedere di aprirla: appena è approvata mandi il link nel gruppo delle famiglie.</p>
    <button type="button" class="btn ghost block" id="startCls">Apro la mia classe</button>
  </div>`}
  ${COPYRIGHT}`;
  document.getElementById('out').onclick = () => sb.auth.signOut();
  const sc = document.getElementById('startCls');
  if (sc) sc.onclick = () => renderStartClass(false);
  let rel = 'genitore';
  const ph = { genitore: 'Es. Giulia, mamma di Leo', nonno: 'Es. Nonna Rita, nonna di Leo', familiare: 'Es. Marco, zio di Leo' };
  app.querySelectorAll('[data-rel]').forEach((b) => b.onclick = () => {
    rel = b.dataset.rel;
    app.querySelectorAll('[data-rel]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    document.getElementById('name').placeholder = ph[rel];
  });
  const f = document.getElementById('f');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('.btn'); btn.disabled = true;
    const field = document.getElementById('invito');
    let token = field ? field.value.trim() : invito;
    const m = token.match(/invito=([^&\s]+)/);
    if (m) token = decodeURIComponent(m[1]);
    const { error } = await sb.rpc('join_with_invite', {
      p_token: token,
      p_name: document.getElementById('name').value,
      p_relation: rel,
    });
    btn.disabled = false;
    if (error) {
      const err = document.getElementById('err');
      err.textContent = friendlyError(error); err.hidden = false; return;
    }
    localStorage.removeItem('vdb_invito'); localStorage.removeItem('vdb_classe');
    location.hash = '#/bacheca';
    start();
  };
}

// ---------------------------------------------------------------------
// APERTURA DI NUOVE SCUOLE E CLASSI DA PARTE DEI GENITORI
// Per ora è SPENTA: si prova solo con la Scuola dell'infanzia Michetti.
// Il codice è tutto pronto qui sotto (renderStartClass, richieste da approvare):
// per riaccenderla basta mettere true.
// ---------------------------------------------------------------------
const APERTURA_CLASSI = false;

const COPYRIGHT = `<p class="muted" style="text-align:center;font-size:12px;margin:18px 0 4px">© 2026 Lisa Mennillo · Vicini di Banco · Tutti i diritti riservati</p>`;

// Problemi dell'app segnalati dalle famiglie (solo amministratrice)
async function loadProblems() {
  const box = document.getElementById('probList');
  if (!box) return;
  const { data, error } = await sb.from('app_problems')
    .select('id, message, page, ua, created_at, author:profile_id(display_name)')
    .eq('status', 'aperto').order('created_at', { ascending: false }).limit(30);
  if (error) { box.innerHTML = `<p class="error">${esc(friendlyError(error))}</p>`; return; }
  if (!data.length) { box.innerHTML = '<p class="muted" style="margin:0">Nessun problema aperto. 👍</p>'; return; }
  const dev = (ua) => /iPhone|iPad/.test(ua || '') ? 'iPhone' : /SamsungBrowser/.test(ua || '') ? 'Samsung Internet' : /Android/.test(ua || '') ? 'Android' : 'computer';
  box.innerHTML = `<ul class="park-list" style="margin:0">${data.map((p) => `
    <li style="flex-wrap:wrap">
      <span class="avatar" aria-hidden="true">${initial(p.author?.display_name)}</span>
      <span class="grow"><b>${esc(p.author?.display_name || 'Qualcuno')}</b> · ${timeAgo(p.created_at)}
        <span class="muted" style="display:block;font-size:12px">${esc(dev(p.ua))} · ${esc(p.page || '')}</span>
        <span style="display:block;margin-top:4px;overflow-wrap:anywhere">${esc(p.message)}</span></span>
      <span style="flex-basis:100%;display:flex;justify-content:flex-end;margin-top:6px">
        <button class="btn small ghost" data-solved="${p.id}">Risolto</button></span>
    </li>`).join('')}</ul>`;
  box.querySelectorAll('[data-solved]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const { error: e } = await sb.from('app_problems').update({ status: 'risolto' }).eq('id', b.dataset.solved);
    if (e) { b.disabled = false; return toast(friendlyError(e)); }
    toast('Segnato come risolto.');
    loadProblems();
  });
}

// Foto nascoste dalle segnalazioni (solo amministratrice): rimostrarle o cancellarle
async function loadHiddenPhotos() {
  const box = document.getElementById('hidPh');
  if (!box) return;
  const { data, error } = await sb.from('posts')
    .select('id, title, photos, author_id, author:author_id(display_name)')
    .eq('photos_hidden', true).order('created_at', { ascending: false }).limit(20);
  if (error) { box.innerHTML = `<p class="error">${esc(friendlyError(error))}</p>`; return; }
  const list = (data || []).filter((p) => p.photos?.length);
  if (!list.length) { box.innerHTML = '<p class="muted" style="margin:0">Nessuna foto nascosta.</p>'; return; }
  box.innerHTML = list.map((p) => `<div class="stack" style="gap:6px;margin-bottom:12px">
    <span><b>${esc(p.author?.display_name || 'Qualcuno')}</b> · «${esc(p.title)}»</span>
    <div class="ph">${p.photos.map((path) => `<button type="button" class="ph-btn" data-photo="${esc(path)}" aria-label="Ingrandisci"><img alt="Foto segnalata" data-path="${esc(path)}"></button>`).join('')}</div>
    <div class="row" style="justify-content:flex-end">
      <button class="btn small ghost" data-phshow="${p.id}">Va bene, rimostrala</button>
      <button class="btn small" data-phdel="${p.id}">Cancella le foto</button></div></div>`).join('');
  bindPhotos(box);
  box.querySelectorAll('[data-phshow]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const { error: e } = await sb.from('posts').update({ photos_hidden: false }).eq('id', b.dataset.phshow);
    if (e) { b.disabled = false; return toast(friendlyError(e)); }
    toast('Foto di nuovo visibile.'); loadHiddenPhotos();
  });
  box.querySelectorAll('[data-phdel]').forEach((b) => b.onclick = async () => {
    if (!confirm('Cancello le foto di questo annuncio? Non si possono recuperare.')) return;
    b.disabled = true;
    const { error: e } = await sb.from('posts').update({ photos: [], photos_hidden: false }).eq('id', b.dataset.phdel);
    if (e) { b.disabled = false; return toast(friendlyError(e)); }
    toast('Foto cancellate.'); loadHiddenPhotos();
  });
}

// Casi gravi (solo amministratrice): account sospesi da riattivare o lasciare sospesi
async function loadSuspended() {
  const box = document.getElementById('suspList');
  if (!box) return;
  const { data, error } = await sb.rpc('admin_suspended');
  if (error) { box.innerHTML = `<p class="error">${esc(friendlyError(error))}</p>`; return; }
  if (!data.length) { box.innerHTML = '<p class="muted" style="margin:0">Nessun caso aperto. 👍</p>'; return; }
  box.innerHTML = `<ul class="park-list" style="margin:0">${data.map((s) => `
    <li style="flex-wrap:wrap">
      <span class="avatar" aria-hidden="true">${initial(s.name)}</span>
      <span class="grow"><b>${esc(s.name)}</b><br><span class="muted" style="font-size:13px">${esc(s.section)} · ${esc(s.school)}${s.invited_by ? ' · invito di ' + esc(s.invited_by) : ''}<br>
        ${s.unknown_count ? `${s.unknown_count} "Non so chi è"` : ''}${s.unknown_count && s.report_count ? ' · ' : ''}${s.report_count ? `${s.report_count} segnalazioni` : ''}</span></span>
      <span style="flex-basis:100%;display:flex;justify-content:flex-end;margin-top:6px">
        <button class="btn small" data-react="${s.id}">Riattiva</button></span>
    </li>`).join('')}</ul>`;
  box.querySelectorAll('[data-react]').forEach((b) => b.onclick = async () => {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Sicura? Tocca di nuovo'; return; }
    b.disabled = true;
    const { error: e } = await sb.rpc('admin_reactivate', { p_id: b.dataset.react });
    if (e) { b.disabled = false; return toast(friendlyError(e)); }
    toast('Account riattivato.');
    loadSuspended();
  });
}

// Classi aperte dai genitori, in attesa della mia approvazione
async function loadPending() {
  const box = document.getElementById('pendList');
  if (!box) return;
  const { data, error } = await sb.rpc('admin_pending_classes');
  if (error) { box.innerHTML = `<p class="error">${esc(friendlyError(error))}</p>`; return; }
  if (!data.length) { box.innerHTML = '<p class="muted" style="margin:0">Nessuna richiesta.</p>'; return; }
  box.innerHTML = `<ul class="park-list" style="margin:0">${data.map((c) => `
    <li style="flex-wrap:wrap">
      <span class="avatar" aria-hidden="true">${initial(c.class)}</span>
      <span class="grow"><b>${esc(c.class)}</b> · ${esc(c.school)}${c.new_school ? ' <span class="tag">scuola nuova</span>' : ''}<br>
        <span class="muted" style="font-size:13px">${esc(c.city)} · aperta da ${esc(c.opened_by || 'qualcuno')}</span></span>
      <span style="flex-basis:100%;display:flex;gap:6px;justify-content:flex-end;margin-top:6px">
        <button class="btn small ghost" data-rej="${c.id}">Rifiuta</button>
        <button class="btn small" data-ok="${c.id}">Approva</button></span>
    </li>`).join('')}</ul>`;
  const decide = async (b, id, ok) => {
    if (!ok && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Sicura? Si cancella'; return; }
    b.disabled = true;
    const { error: e } = await sb.rpc('admin_decide_class', { p_class: id, p_approve: ok });
    if (e) { b.disabled = false; return toast(friendlyError(e)); }
    toast(ok ? 'Classe approvata: chi l\'ha aperta riceve un avviso.' : 'Richiesta rifiutata e cancellata.');
    loadPending();
  };
  box.querySelectorAll('[data-ok]').forEach((b) => b.onclick = () => decide(b, b.dataset.ok, true));
  box.querySelectorAll('[data-rej]').forEach((b) => b.onclick = () => decide(b, b.dataset.rej, false));
}

function renderPending() {
  const p = (me.sections || [])[0] || {};
  app.innerHTML = `
  <header class="top"><div><h1>Quasi fatto!</h1><p class="sub">${esc(p.class || '')} · ${esc(p.school || '')}</p></div></header>
  <div class="card stack" style="margin-top:18px">
    <p style="margin:0">La tua classe è <b>in attesa di approvazione</b>. Le classi e le scuole nuove le controlla l'amministratrice, per evitare doppioni e classi finte.</p>
    <p class="muted" style="margin:0">Appena è approvata ti arriva un avviso (se hai le notifiche attive) e trovi il link da mandare nel gruppo delle famiglie.</p>
    <button class="btn block" id="again">Controlla di nuovo</button>
    <button class="btn ghost" id="out">Esci</button>
  </div>
  ${COPYRIGHT}`;
  document.getElementById('again').onclick = () => start();
  document.getElementById('out').onclick = () => sb.auth.signOut();
}

// Aprire una classe nuova (e la scuola, se non c'è ancora). Chi è già iscritto la aggiunge alle sue.
async function renderStartClass(hasProfile) {
  app.innerHTML = `
  <header class="top"><div>
    <h1>Apri la tua classe</h1>
    <p class="sub">Poi mandi il link nel gruppo delle famiglie.</p>
  </div></header>
  <form id="sf" class="card stack" style="margin-top:18px">
    <div class="field"><label for="city">Città</label>
      <input class="input" id="city" required minlength="2" maxlength="60" placeholder="Es. Francavilla al Mare" autocomplete="address-level2"></div>
    <div class="field"><label for="school">Scuola</label>
      <input class="input" id="school" required minlength="3" maxlength="80" list="schoolList" placeholder="Es. Scuola primaria Michetti">
      <datalist id="schoolList"></datalist>
      <p class="hint">Scrivi il tipo e il nome, es. "Scuola primaria Michetti". Se la scuola compare nell'elenco, sceglila da lì.</p></div>
    <div class="field"><label for="cls">Classe o sezione</label>
      <input class="input" id="cls" required maxlength="40" placeholder="Es. 1A, oppure Sezione B · Bianchi">
      <p class="hint" id="clsHint"></p></div>
    ${hasProfile ? '' : `
    <fieldset><legend class="legend">Chi sei per il bambino o la bambina?</legend>
      <div class="chips">
        <button type="button" class="chip" data-rel="genitore" aria-pressed="true">Genitore</button>
        <button type="button" class="chip" data-rel="nonno" aria-pressed="false">Nonna o nonno</button>
        <button type="button" class="chip" data-rel="familiare" aria-pressed="false">Altro familiare</button>
      </div>
    </fieldset>
    <div class="field"><label for="name">Come ti chiamano gli altri?</label>
      <input class="input" id="name" required minlength="2" maxlength="40" placeholder="Es. Giulia, mamma di Leo">
      <p class="hint">Solo il nome: niente cognome dei bambini.</p></div>
    <label style="display:flex;gap:10px;align-items:flex-start;font-size:13px">
      <input type="checkbox" id="rules" required style="width:20px;height:20px;margin-top:2px">
      <span>Accetto le regole: rispetto, niente attività commerciali, niente foto di bambini senza permesso. Dopo 3 segnalazioni l'account viene sospeso.</span>
    </label>`}
    <p class="muted" style="margin:0;font-size:13px">Se la classe c'è già, non si può riaprire: chiedi il link a una famiglia di quella classe.</p>
    <p class="error" id="err" hidden></p>
    <p class="muted" style="margin:0;font-size:13px">Le classi nuove vengono controllate prima di essere attivate: di solito in giornata.</p>
    <button class="btn block big">Chiedi di aprire la classe</button>
    <button type="button" class="linkbtn quiet" id="back">${hasProfile ? 'Torna al profilo' : 'Ho un link di invito'}</button>
  </form>
  ${COPYRIGHT}`;
  let rel = 'genitore';
  app.querySelectorAll('[data-rel]').forEach((b) => b.onclick = () => {
    rel = b.dataset.rel;
    app.querySelectorAll('[data-rel]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  });
  document.getElementById('back').onclick = () => { if (hasProfile) location.hash = '#/profilo'; else renderJoin(); };

  let known = [];
  const cityEl = document.getElementById('city');
  const schoolEl = document.getElementById('school');
  const showClasses = () => {
    const s = known.find((k) => k.school.toLowerCase().replace(/\s+/g, '') === schoolEl.value.toLowerCase().replace(/\s+/g, ''));
    document.getElementById('clsHint').textContent = s && s.classes.length
      ? `Già su Vicini di Banco: ${s.classes.join(', ')}. Per queste chiedi il link alle famiglie della classe.` : '';
  };
  const loadSchools = async () => {
    if (cityEl.value.trim().length < 2) return;
    const { data } = await sb.rpc('schools_in_city', { p_city: cityEl.value.trim() });
    known = data || [];
    document.getElementById('schoolList').innerHTML = known.map((k) => `<option value="${esc(k.school)}">`).join('');
    showClasses();
  };
  cityEl.onchange = loadSchools; cityEl.onblur = loadSchools;
  schoolEl.oninput = showClasses;
  if (me && me.city) { cityEl.value = me.city; loadSchools(); }

  const f = document.getElementById('sf');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('.btn.big'); btn.disabled = true;
    const { data, error } = await sb.rpc('start_class', {
      p_city: cityEl.value, p_school: schoolEl.value, p_class: document.getElementById('cls').value,
      p_name: hasProfile ? null : document.getElementById('name').value, p_relation: rel,
    });
    btn.disabled = false;
    if (error) { const err = document.getElementById('err'); err.textContent = friendlyError(error); err.hidden = false; return; }
    toast(`Richiesta inviata: ${data.class} · ${data.school}. Ti avvisiamo appena è approvata.`);
    localStorage.removeItem('vdb_invito');
    location.hash = '#/profilo';
    start();
  };
}

// Informativa privacy (si apre anche senza essere iscritti)
const PRIVACY_HTML = `
  <p style="margin:0"><b>Chi tratta i dati.</b> Titolare è Lisa Mennillo, che ha creato e gestisce Vicini di Banco. Contatto: <a href="mailto:vicinidibanco.app@gmail.com">vicinidibanco.app@gmail.com</a>.</p>
  <p style="margin:0"><b>Quali dati.</b> La tua email (solo per entrare, non la vede nessuno); il nome che scegli e chi sei per il bambino (genitore, nonno…); la sezione e la scuola; gli annunci, le risposte e le segnalazioni che scrivi; se le aggiungi, le foto degli oggetti negli annunci; quando usi "Chi è al parco", il luogo e l'ora fino a cui ci sei, che si cancellano da soli; se attivi le notifiche, un codice tecnico del telefono; alcuni dati tecnici per risolvere problemi (per esempio il tipo di browser).</p>
  <p style="margin:0"><b>Cosa non chiediamo.</b> Niente cognomi dei bambini, niente foto di bambini o di persone (nelle foto degli annunci va solo l'oggetto), niente numeri di telefono, niente dati di pagamento.</p>
  <p style="margin:0"><b>Perché.</b> Solo per far funzionare l'app: farti entrare, mostrare annunci e "Chi è al parco" alle famiglie della tua scuola, mandarti le notifiche che hai attivato, tenere fuori chi non è della scuola. La base è il tuo consenso e l'uso del servizio che chiedi. Nessuna pubblicità, nessuna vendita o cessione dei dati.</p>
  <p style="margin:0"><b>Chi li vede.</b> Gli annunci li vede chi scegli (classe, scuola o città); le foto degli annunci solo chi può vedere l'annuncio; "Chi è al parco" solo le famiglie già confermate della sezione o della scuola, come sceglie chi lo pubblica; le risposte solo tu e chi ha pubblicato l'annuncio. L'amministratrice vede i dati necessari a gestire segnalazioni e sospensioni.</p>
  <p style="margin:0"><b>Fornitori tecnici.</b> I dati sono conservati da Supabase (database e accesso); l'app è pubblicata tramite GitHub; le email partono da Gmail (Google); le notifiche passano dai servizi di Google, Apple o del browser. Trattano i dati solo per far funzionare il servizio.</p>
  <p style="margin:0"><b>Per quanto.</b> Finché tieni l'account. "Chi è al parco" sparisce all'ora che scegli. Puoi cancellare l'account in ogni momento dal Profilo: si cancellano profilo, annunci con le loro foto, risposte e notifiche. Le foto si cancellano anche quando elimini l'annuncio o le togli. Una foto segnalata da due famiglie viene nascosta subito e controllata dall'amministratrice.</p>
  <p style="margin:0"><b>I tuoi diritti.</b> Puoi chiedere di vedere, correggere o cancellare i tuoi dati, o opporti al loro uso, scrivendo all'indirizzo sopra. Puoi anche rivolgerti al Garante per la protezione dei dati personali.</p>
  <p class="muted" style="margin:0">Ultimo aggiornamento: 11 dicembre 2026.</p>`;

function renderPrivacy() {
  app.innerHTML = `
  <header class="top"><div><h1>Privacy</h1><p class="sub">Come usiamo i tuoi dati, in parole semplici.</p></div></header>
  <div class="card stack" style="margin-top:14px;font-size:15px">${PRIVACY_HTML}
    <button class="btn block" id="back">Torna all'app</button>
  </div>
  ${COPYRIGHT}`;
  document.getElementById('back').onclick = () => { location.hash = me ? '#/profilo' : ''; start(); };
}

// Chi era già iscritto prima dell'informativa la accetta una volta
function renderPrivacyConsent() {
  app.innerHTML = `
  <header class="top"><div><h1>Una cosa veloce</h1><p class="sub">Abbiamo aggiunto l'informativa privacy.</p></div></header>
  <div class="card stack" style="margin-top:14px;font-size:15px">${PRIVACY_HTML}
    <button class="btn block big" id="ok">Ho letto e accetto</button>
    <button class="btn ghost" id="out">Non accetto, esci</button>
  </div>`;
  document.getElementById('ok').onclick = async () => {
    const { error } = await sb.rpc('accept_privacy');
    if (error) return toast(friendlyError(error));
    start();
  };
  document.getElementById('out').onclick = () => sb.auth.signOut();
}

function renderSuspended() {
  app.innerHTML = `
  <header class="top"><div><h1>Account sospeso</h1></div></header>
  <div class="card stack" style="margin-top:18px">
    <p style="margin:0">Il tuo account ha ricevuto diverse segnalazioni ed è sospeso finché un referente non lo controlla.</p>
    <p class="muted" style="margin:0">Se pensi sia un errore, parlane con il referente della tua scuola.</p>
    <button class="btn ghost" id="out">Esci</button>
  </div>`;
  document.getElementById('out').onclick = () => sb.auth.signOut();
}

// ---------------------------------------------------------------------
// Bacheca
// ---------------------------------------------------------------------

async function renderBoard() {
  app.innerHTML = `
  <header class="top">
    <div><h1>Vicini di Banco</h1><p class="sub">${esc(sectionsLabel())}</p></div>
  </header>
  <div class="stack" style="margin-top:8px">
    <div id="arrivals"></div>
    <div id="pushHint"></div>
    <section class="card" aria-labelledby="parco-t" id="park">
      <div class="row"><h2 id="parco-t">Chi è al parco</h2><span class="pill grey">…</span></div>
    </section>
    <div class="row"><h2>Bacheca</h2><span class="muted">Classe · Scuola · Città</span></div>
    <div class="chips scroll" role="group" aria-label="Filtra annunci">
      ${['tutto', 'cerco', 'presto', 'regalo', 'vendo'].map((k) =>
        `<button class="chip" data-f="${k}" aria-pressed="${feedFilter === k}">${
          ({ tutto: 'Tutto', cerco: 'Cerco', presto: 'Prestiti', regalo: 'Regali', vendo: 'Vendo' })[k]}</button>`).join('')}
    </div>
    <div id="feed" class="postits"><p class="muted">Carico gli annunci…</p></div>
  </div>
  ${nav('#/bacheca')}`;

  app.querySelectorAll('.chip').forEach((b) => b.onclick = () => {
    feedFilter = b.dataset.f;
    app.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    loadFeed();
  });
  loadParkCard();
  loadFeed();
  loadArrivals();
  loadPushHint();
}

// Promemoria in bacheca per chi non ha ancora le notifiche su questo telefono (si può chiudere per 7 giorni)
async function loadPushHint() {
  const box = document.getElementById('pushHint');
  if (!box) return;
  try {
    const sup = pushSupport();
    if (sup !== 'ok') return; // iPhone non installato: ci pensa il riquadro "Installa l'app"
    const closed = Number(localStorage.getItem('vdb-push-hint') || 0);
    if (Date.now() - closed < 7 * 864e5) return;
    if (Notification.permission === 'granted') {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && await reg.pushManager.getSubscription();
      if (sub) return;
    }
  } catch { return; }
  box.innerHTML = `<section class="card stack" style="background:#FFF6CC">
    <div class="row"><h2 style="font-size:22px">Attiva le notifiche</h2>
      <button class="linkbtn" id="phClose" aria-label="Chiudi il promemoria">Non ora</button></div>
    <p class="muted" style="margin:0">Così sai subito quando qualcuno risponde ai tuoi annunci, senza dover aprire l'app.</p>
    <button class="btn block" id="phGo">Attivale ora</button>
  </section>`;
  document.getElementById('phClose').onclick = () => {
    try { localStorage.setItem('vdb-push-hint', String(Date.now())); } catch { /* niente */ }
    box.innerHTML = '';
  };
  document.getElementById('phGo').onclick = () => {
    try { sessionStorage.setItem('vdb-goto-push', '1'); } catch { /* niente */ }
    location.hash = '#/profilo';
  };
}

// Nuovi arrivati nelle mie sezioni: ognuno può dire "Conosco" o "Non so chi è".
// Due "Non so chi è" dalla stessa sezione sospendono l'account e avvisano l'amministratrice.
const SEEN_KEY = 'vdb_arrivi_visti';
const seenArrivals = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); } catch { return []; } };
const markSeen = (id) => { try { localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...seenArrivals(), id])].slice(-300))); } catch { /* niente */ } };

async function loadArrivals() {
  const box = document.getElementById('arrivals');
  if (!box || !me || me.trusted === false) return;
  const { data, error } = await sb.rpc('new_arrivals');
  if (error || !data) return;
  const seen = seenArrivals();
  const list = data.filter((a) => !a.flagged && !a.vouched && !seen.includes(a.id))
    .sort((x, y) => new Date(y.joined_at) - new Date(x.joined_at));
  if (!list.length) { box.innerHTML = ''; return; }
  box.innerHTML = `
    <section class="card stack" aria-labelledby="arr-t">
      <div class="row"><h2 id="arr-t">Nuovi arrivati</h2><span class="pill">${list.length}</span></div>
      <p class="muted" style="margin:0">Conosci queste persone? Con un "Conosco" vedono anche Chi è al parco. Se non sai chi è qualcuno, dillo: con due risposte così l'account viene sospeso e controllato.</p>
      <ul class="park-list" style="margin:0">${list.map((a) => `
        <li style="flex-wrap:wrap">
          <span class="avatar" aria-hidden="true">${initial(a.name)}</span>
          <span class="grow"><b>${esc(a.name)}</b>${relTag(a.relation)}${a.trusted ? '' : ' <span class="tag">da confermare</span>'}<br>
            <span class="muted" style="font-size:13px">${esc(a.section)}${a.invited_by ? ' · invito di ' + esc(a.invited_by) : ''}</span></span>
          <span style="flex-basis:100%;display:flex;gap:6px;justify-content:flex-end;margin-top:6px">
            <button class="btn small ghost" data-know="${a.id}">Conosco</button>
            <button class="btn small" data-unknown="${a.id}">Non so chi è</button>
          </span>
        </li>`).join('')}</ul>
    </section>`;
  box.querySelectorAll('[data-know]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const { error: e } = await sb.rpc('vouch', { p_target: b.dataset.know });
    if (e) { b.disabled = false; return toast(friendlyError(e)); }
    markSeen(b.dataset.know);
    toast('Grazie! Ora vede anche Chi è al parco.');
    loadArrivals();
  });
  box.querySelectorAll('[data-unknown]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const { error: e } = await sb.rpc('flag_unknown', { p_target: b.dataset.unknown });
    if (e) { b.disabled = false; return toast(friendlyError(e)); }
    markSeen(b.dataset.unknown);
    toast('Grazie, segnalato. Se anche qualcun altro della sezione non sa chi è, l\'account viene sospeso.');
    loadArrivals();
  });
}

async function loadParkCard() {
  const box = document.getElementById('park');
  if (me && me.trusted === false) {
    if (box) box.innerHTML = `
      <div class="row"><h2 id="parco-t">Chi è al parco</h2><span class="pill grey">IN ATTESA</span></div>
      <p class="muted" style="margin:8px 0 0">Per la sicurezza dei bambini, "Chi è al parco" si vede appena un'altra famiglia della tua sezione conferma di conoscerti (tocca "Conosco" nei Nuovi arrivati). Di solito succede in poche ore.</p>`;
    return;
  }
  const { data, error } = await sb.from('park_checkins')
    .select('id, place, starts_at, until, author_id, author:author_id(display_name, relation)')
    .gt('until', new Date().toISOString())
    .order('starts_at', { ascending: true });
  if (!box) return;
  if (error) { box.insertAdjacentHTML('beforeend', `<p class="error">${esc(friendlyError(error))}</p>`); return; }
  const n = data.length;
  const now = Date.now();
  const later = (c) => c.starts_at && new Date(c.starts_at).getTime() > now;
  const nNow = data.filter((c) => !later(c)).length;
  const nLater = n - nNow;
  const pill = [nNow ? `${nNow} ADESSO` : '', nLater ? `${nLater} PIÙ TARDI` : ''].filter(Boolean).join(' · ');
  box.innerHTML = `
    <div class="row"><h2 id="parco-t">Chi è al parco</h2>
      <span class="pill ${n ? '' : 'grey'}">${n ? pill : 'NESSUNO'}</span></div>
    ${n ? `<ul class="park-list">${data.map((c) => `
      <li><span class="avatar" aria-hidden="true">${initial(c.author?.display_name)}</span>
        <span class="grow"><b>${esc(c.author?.display_name || 'Qualcuno')}</b>${relTag(c.author?.relation)} · ${esc(c.place)}
          <span class="time">${later(c) ? `dalle ${hhmm(c.starts_at)} alle ${hhmm(c.until)}` : `fino alle ${hhmm(c.until)}`}</span></span></li>`).join('')}</ul>`
      : '<p class="muted" style="margin:8px 0 10px">Per ora non c\'è nessuno. Sii il primo!</p>'}
    <a class="btn block" href="#/parco">Sono al parco anch'io</a>`;
}

async function loadFeed() {
  const feed = document.getElementById('feed');
  let q = sb.from('posts')
    .select('id, kind, title, details, price, needed_by, scope, created_at, author_id, photos, photos_hidden, author:author_id(display_name, relation)')
    .eq('status', 'aperto')
    .gt('created_at', new Date(Date.now() - 30 * 864e5).toISOString())
    .order('created_at', { ascending: false })
    .limit(60);
  if (feedFilter !== 'tutto') q = q.eq('kind', feedFilter);
  const { data, error } = await q;
  if (!feed) return;
  if (error) { feed.innerHTML = `<p class="error">${esc(friendlyError(error))}</p>`; return; }
  if (!data.length) {
    feed.innerHTML = '<p class="empty">La bacheca è vuota. Attacca tu il primo foglietto con il +</p>';
    return;
  }
  feed.innerHTML = data.map(postitHTML).join('');
  feed.querySelectorAll('[data-reply]').forEach((b) => b.onclick = () => openReply(data.find((p) => p.id === b.dataset.reply)));
  feed.querySelectorAll('[data-report]').forEach((b) => b.onclick = () => openReport(data.find((p) => p.id === b.dataset.report)));
  feed.querySelectorAll('[data-photoflag]').forEach((b) => b.onclick = () => openPhotoReport(data.find((p) => p.id === b.dataset.photoflag)));
  bindPhotos(feed);
}

function postitHTML(p) {
  const mine = p.author_id === me.id;
  const k = KIND[p.kind];
  return `<article class="postit ${p.kind}">
    <div class="row"><span class="kind">${k.label}</span>
      <span class="meta">${SCOPE[p.scope]} · ${timeAgo(p.created_at)}</span></div>
    <p class="title">${esc(p.title)}${p.kind === 'vendo' && p.price != null ? ` <span class="price">${p.price ? p.price + ' €' : 'offerta libera'}</span>` : ''}</p>
    ${p.details ? `<p class="details">${esc(p.details)}</p>` : ''}
    ${photoStrip(p)}
    ${p.kind === 'vendo' ? `<p class="fine">${VENDO_NOTE}</p>` : ''}
    <div class="foot">
      <span>${esc(p.author?.display_name || 'Qualcuno')}${relTag(p.author?.relation)} · ${p.kind === 'cerco' ? 'serve' : 'disponibile'} ${WHEN[p.needed_by].toLowerCase()}</span>
      <span class="spacer"></span>
      ${mine ? '<a href="#/miei" class="linkbtn">È tuo · vedi risposte</a>' : `
        <button class="linkbtn" data-reply="${p.id}">${p.kind === 'cerco' ? 'Ce l\'ho io' : p.kind === 'regalo' ? 'Lo prendo io' : p.kind === 'vendo' ? 'Mi interessa' : 'Chiedi'}</button>
        <button class="linkbtn quiet" data-report="${p.id}">Segnala</button>`}
    </div>
    ${!mine && p.photos?.length && !p.photos_hidden ? `<div class="foot" style="margin-top:2px"><span class="spacer"></span><button class="linkbtn quiet" data-photoflag="${p.id}">Segnala la foto</button></div>` : ''}
  </article>`;
}

// ---------------------------------------------------------------------
// Finestre: risposta e segnalazione
// ---------------------------------------------------------------------

function openDialog(html, onSubmit) {
  dialog.innerHTML = html;
  dialog.showModal();
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  const f = dialog.querySelector('form');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('.btn:not(.ghost)'); btn.disabled = true;
    const error = await onSubmit(f);
    btn.disabled = false;
    if (error) {
      const err = f.querySelector('.error'); err.textContent = friendlyError(error); err.hidden = false;
    } else dialog.close();
  };
}

function openReply(p) {
  if (!p) return;
  openDialog(`<form class="stack">
    <h2>Rispondi a ${esc(p.author?.display_name || 'questa persona')}</h2>
    <p class="muted" style="margin:0">«${esc(p.title)}»</p>
    <div class="field"><label for="msg">Il tuo messaggio</label>
      <textarea class="textarea" id="msg" required maxlength="300">${p.kind === 'cerco' ? 'Ce l\'ho io! ' : ''}</textarea>
      <p class="hint">Lo legge solo chi ha pubblicato. Se vuoi, lascia il tuo numero per accordarvi.</p></div>
    <p class="error" hidden></p>
    <div class="row"><button type="button" class="btn ghost" data-close>Annulla</button><button class="btn">Invia</button></div>
  </form>`, async (f) => {
    const { error } = await sb.from('replies').insert({ post_id: p.id, message: f.querySelector('#msg').value.trim() });
    if (!error) toast('Risposta inviata!');
    return error;
  });
}

function openReport(p) {
  if (!p) return;
  openDialog(`<form class="stack">
    <h2>Segnala ${esc(p.author?.display_name || 'questa persona')}</h2>
    <p class="muted" style="margin:0">Usalo solo per comportamenti scorretti. Dopo 3 segnalazioni da persone diverse l'account viene sospeso e controllato.</p>
    <div class="field"><label for="why">Cosa è successo?</label>
      <textarea class="textarea" id="why" required minlength="3" maxlength="300"></textarea></div>
    <p class="error" hidden></p>
    <div class="row"><button type="button" class="btn ghost" data-close>Annulla</button><button class="btn">Invia segnalazione</button></div>
  </form>`, async (f) => {
    const { error } = await sb.from('reports').insert({ reported_id: p.author_id, reason: f.querySelector('#why').value.trim() });
    if (!error) toast('Segnalazione inviata. Grazie.');
    return error;
  });
}

// ---------------------------------------------------------------------
// Nuovo annuncio
// ---------------------------------------------------------------------

// ---------------------------------------------------------------------
// Foto degli annunci: rimpicciolite sul telefono, salvate in uno spazio privato,
// visibili solo a chi può vedere l'annuncio (link temporanei di 1 ora)
// ---------------------------------------------------------------------
const PHOTO_BUCKET = 'foto-annunci';
const PHOTO_MAX = 2;
const PHOTO_RULE = 'Fotografa solo l\'oggetto: mai bambini o altre persone, né targhe o indirizzi.';

async function compressPhoto(file) {
  const MAX = 1280;
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
    src = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('Non riesco a leggere questa foto: prova a scattarne una nuova.'));
      i.src = URL.createObjectURL(file);
    });
  }
  const w0 = src.width; const h0 = src.height;
  const k = Math.min(1, MAX / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  for (const q of [0.72, 0.6, 0.5, 0.4]) {
    const b = await new Promise((res) => c.toBlob(res, 'image/jpeg', q));
    if (b && b.size <= 550 * 1024) return b;
  }
  throw new Error('La foto è troppo pesante: prova a scattarne una nuova.');
}

const photoUrlCache = new Map(); // percorso → { url, scade }
async function photoUrls(paths) {
  const now = Date.now();
  const need = [...new Set(paths)].filter((p) => !(photoUrlCache.get(p)?.exp > now + 60000));
  if (need.length) {
    const { data } = await sb.storage.from(PHOTO_BUCKET).createSignedUrls(need, 3600);
    (data || []).forEach((d) => { if (d.signedUrl) photoUrlCache.set(d.path, { url: d.signedUrl, exp: now + 3600 * 1000 }); });
  }
  return (p) => photoUrlCache.get(p)?.url;
}
// Riempie le <img data-path> dentro un contenitore
async function fillPhotos(box) {
  const imgs = [...box.querySelectorAll('img[data-path]')];
  if (!imgs.length) return;
  const get = await photoUrls(imgs.map((i) => i.dataset.path));
  imgs.forEach((i) => { const u = get(i.dataset.path); if (u) i.src = u; else i.closest('.ph-btn')?.classList.add('ph-missing'); });
}
function photoStrip(p) {
  if (!p.photos?.length) return '';
  if (p.photos_hidden) {
    return p.author_id === me.id || me.role === 'admin'
      ? '<p class="hint warn" style="margin:6px 0 0">Foto nascosta dopo le segnalazioni di altre famiglie: la controlla l\'amministratrice.</p>' : '';
  }
  return `<div class="ph">${p.photos.map((path) =>
    `<button type="button" class="ph-btn" data-photo="${esc(path)}" aria-label="Ingrandisci la foto"><img alt="Foto dell'annuncio" data-path="${esc(path)}"></button>`).join('')}</div>`;
}
function openPhoto(path) {
  const u = photoUrlCache.get(path)?.url;
  if (!u) return;
  dialog.innerHTML = `<div class="stack">
    <img src="${esc(u)}" alt="Foto dell'annuncio" class="ph-big">
    <button type="button" class="btn ghost block" data-close>Chiudi</button></div>`;
  dialog.showModal();
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
}
function bindPhotos(box) {
  box.querySelectorAll('[data-photo]').forEach((b) => b.onclick = () => openPhoto(b.dataset.photo));
  fillPhotos(box);
}
function openPhotoReport(p) {
  if (!p) return;
  openDialog(`<form class="stack">
    <h2>Segnala la foto</h2>
    <p class="muted" style="margin:0">Usalo se nella foto ci sono bambini o persone, o se non va bene per l'app. Con 2 segnalazioni la foto si nasconde subito e la controlla l'amministratrice. Chi l'ha pubblicata non sa chi l'ha segnalata.</p>
    <p class="error" hidden></p>
    <div class="row"><button type="button" class="btn ghost" data-close>Annulla</button><button class="btn">Segnala la foto</button></div>
  </form>`, async () => {
    const { error } = await sb.from('photo_flags').insert({ post_id: p.id });
    if (error && error.code === '23505') { toast('Avevi già segnalato questa foto. Grazie.'); return null; }
    if (!error) toast('Foto segnalata. Grazie.');
    return error;
  });
}

const VENDO_NOTE = "Accordi e pagamento sono tra di voi: l'app non gestisce soldi.";
const SEGGIOLINO_NOTE = "Seggiolino auto: indica l'omologazione (R44 o R129/i-Size) e se ha mai fatto un incidente.";
const isSeggiolino = (t) => /seggiolin|ovetto|alzatin|rialzo|i-?size|isofix/i.test(t || '');

async function renderNew(editId) {
  const st = { kind: 'cerco', when: 'domani', scope: 'scuola', sec: mySections()[0].id };
  // Modifica di un annuncio già pubblicato: carico i dati (la sezione non si cambia)
  let old = null;
  if (editId) {
    const { data } = await sb.from('posts').select('id, kind, title, details, price, needed_by, scope, author_id, photos, photos_hidden')
      .eq('id', editId).maybeSingle();
    if (!data || data.author_id !== me.id) { toast('Annuncio non trovato.'); location.hash = '#/miei'; return; }
    old = data;
    Object.assign(st, { kind: data.kind, when: data.needed_by || st.when, scope: data.scope });
  }
  const scopeNote = {
    classe: mySections().length > 1 ? 'Lo vedono solo le famiglie della sezione scelta sopra.' : 'Lo vedono solo le famiglie della tua classe.',
    scuola: 'Lo vedono tutte le famiglie della tua scuola.',
    citta: `Lo vedono le famiglie di tutte le scuole di ${esc(me.city)}.`,
  };
  app.innerHTML = `
  ${backHeader(old ? 'Modifica annuncio' : 'Nuovo annuncio')}
  <form id="f" class="stack" style="margin-top:10px">
    <fieldset><legend class="legend">Che tipo di annuncio?</legend>
      <div class="types">${Object.entries(KIND).map(([k, v]) =>
        `<button type="button" class="type ${k}" data-kind="${k}" aria-pressed="${k === st.kind}">
          <span class="t">${v.short}</span><span class="h">${v.hint}</span></button>`).join('')}</div>
    </fieldset>
    <div class="field"><label for="title" id="what">${KIND[st.kind].what}</label>
      <input class="input" id="title" required minlength="2" maxlength="80" placeholder="${KIND[st.kind].ph}">
      <p class="hint warn" id="segNote" hidden>${SEGGIOLINO_NOTE}</p></div>
    <div class="field" id="priceF" hidden><label for="price">Prezzo <span class="opt">(facoltativo, in euro)</span></label>
      <input class="input" id="price" type="number" inputmode="numeric" min="0" max="5000" step="1" placeholder="Es. 20">
      <p class="hint" style="margin-top:6px">${VENDO_NOTE}</p></div>
    <div class="field"><label for="details">Dettagli <span class="opt">(facoltativo)</span></label>
      <textarea class="textarea" id="details" maxlength="500" placeholder="Taglia, condizioni, dove si ritira…"></textarea></div>
    <div class="field" id="photoF"><span class="legend">Foto <span class="opt">(facoltative, massimo ${PHOTO_MAX})</span></span>
      <p class="hint warn" style="margin:2px 0 6px">${PHOTO_RULE}</p>
      <div class="ph ph-edit" id="phList"></div>
      <label class="btn ghost block" id="phAdd" for="phInput">Aggiungi una foto</label>
      <input type="file" accept="image/*" id="phInput" class="sr-file"></div>
    <fieldset><legend class="legend" id="whenL">Quando ti serve?</legend>
      <div class="chips">${Object.entries(WHEN).map(([k, v]) =>
        `<button type="button" class="chip" data-when="${k}" aria-pressed="${k === st.when}">${v}</button>`).join('')}</div>
    </fieldset>
    ${old ? '' : sectionChips('sec', st.sec, 'Per quale sezione?')}
    <fieldset><legend class="legend">Chi lo vede?</legend>
      <div class="seg">${Object.entries(SCOPE).map(([k, v]) =>
        `<button type="button" data-scope="${k}" aria-pressed="${k === st.scope}">${k === 'citta' ? esc(me.city.split(' ')[0]) : v}</button>`).join('')}</div>
      <p class="hint" id="scopeNote" style="margin-top:6px">${esc(scopeNote[st.scope])}</p>
    </fieldset>
    <p class="error" id="err" hidden></p>
    <button class="btn block big">${old ? 'Salva le modifiche' : 'Attacca in bacheca'}</button>
  </form>
  ${nav('')}`;
  if (old) {
    document.getElementById('title').value = old.title;
    document.getElementById('details').value = old.details || '';
    if (old.price != null) document.getElementById('price').value = old.price;
    document.getElementById('what').textContent = KIND[st.kind].what;
    document.getElementById('whenL').textContent = st.kind === 'cerco' ? 'Quando ti serve?' : 'Disponibile da';
    document.getElementById('priceF').hidden = st.kind !== 'vendo';
    document.getElementById('scopeNote').textContent = scopeNote[st.scope];
  }

  // Foto: quelle già pubblicate (path) e quelle nuove (blob), massimo 2
  const photos = (old?.photos || []).map((path) => ({ path }));
  const drawPhotos = async () => {
    const list = document.getElementById('phList');
    list.innerHTML = photos.map((ph, i) => `<span class="ph-btn ph-item">
      <img alt="Foto ${i + 1}" ${ph.path ? `data-path="${esc(ph.path)}"` : `src="${ph.local}"`}>
      <button type="button" class="ph-x" data-rm="${i}" aria-label="Togli la foto ${i + 1}">×</button></span>`).join('');
    document.getElementById('phAdd').hidden = photos.length >= PHOTO_MAX;
    list.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => {
      const [gone] = photos.splice(Number(b.dataset.rm), 1);
      if (gone?.local) URL.revokeObjectURL(gone.local);
      drawPhotos();
    });
    fillPhotos(list);
  };
  document.getElementById('phInput').onchange = async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file || photos.length >= PHOTO_MAX) return;
    const add = document.getElementById('phAdd');
    add.textContent = 'Preparo la foto…';
    try {
      const blob = await compressPhoto(file);
      photos.push({ blob, local: URL.createObjectURL(blob) });
    } catch (e2) { toast(e2.message || 'Non riesco a usare questa foto.'); }
    add.textContent = 'Aggiungi una foto';
    drawPhotos();
  };
  drawPhotos();

  const pick = (attr, key) => app.querySelectorAll(`[data-${attr}]`).forEach((b) => b.onclick = () => {
    st[key] = b.dataset[attr];
    app.querySelectorAll(`[data-${attr}]`).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (key === 'kind') {
      document.getElementById('what').textContent = KIND[st.kind].what;
      document.getElementById('title').placeholder = KIND[st.kind].ph;
      document.getElementById('whenL').textContent = st.kind === 'cerco' ? 'Quando ti serve?' : 'Disponibile da';
      document.getElementById('priceF').hidden = st.kind !== 'vendo';
      segCheck();
    }
    if (key === 'scope') document.getElementById('scopeNote').textContent = scopeNote[st.scope];
  });
  const segCheck = () => {
    const t = document.getElementById('title').value + ' ' + document.getElementById('details').value;
    document.getElementById('segNote').hidden = st.kind === 'cerco' || !isSeggiolino(t);
  };
  document.getElementById('title').oninput = segCheck;
  document.getElementById('details').oninput = segCheck;
  pick('kind', 'kind'); pick('when', 'when'); pick('scope', 'scope');
  bindChips('sec', (v) => { st.sec = v; });

  const f = document.getElementById('f');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('.btn.big'); btn.disabled = true;
    const details = document.getElementById('details').value.trim();
    const priceRaw = document.getElementById('price').value.trim();
    const price = st.kind === 'vendo' && priceRaw !== '' ? Math.round(Number(priceRaw)) : null;
    const fields = {
      kind: st.kind, title: document.getElementById('title').value.trim(),
      details: details || null, needed_by: st.when, scope: st.scope, price,
    };
    const errBox = document.getElementById('err');
    // Carico prima le foto nuove, poi salvo l'annuncio
    const uploaded = [];
    const fresh = photos.filter((ph) => ph.blob);
    for (let i = 0; i < fresh.length; i++) {
      btn.textContent = `Carico la foto ${i + 1} di ${fresh.length}…`;
      const path = `${me.id}/${crypto.randomUUID()}.jpg`;
      const { error: upErr } = await sb.storage.from(PHOTO_BUCKET).upload(path, fresh[i].blob, { contentType: 'image/jpeg', upsert: false });
      if (upErr) {
        if (uploaded.length) sb.storage.from(PHOTO_BUCKET).remove(uploaded);
        btn.disabled = false; btn.textContent = old ? 'Salva le modifiche' : 'Attacca in bacheca';
        errBox.textContent = 'Non è stato possibile caricare la foto: controlla la connessione e riprova.'; errBox.hidden = false;
        pushLog(`ERRORE foto upload: ${upErr.message}`);
        return;
      }
      fresh[i].path = path; uploaded.push(path);
    }
    btn.textContent = old ? 'Salva le modifiche' : 'Attacca in bacheca';
    fields.photos = photos.map((ph) => ph.path).filter(Boolean);
    const { error } = old
      ? await sb.from('posts').update(fields).eq('id', old.id)
      : await sb.from('posts').insert({ ...fields, class_id: st.sec });
    btn.disabled = false;
    if (error) {
      if (uploaded.length) sb.storage.from(PHOTO_BUCKET).remove(uploaded);
      photos.forEach((ph) => { if (ph.blob) delete ph.path; });
      errBox.textContent = friendlyError(error); errBox.hidden = false; return;
    }
    photos.forEach((ph) => { if (ph.local) URL.revokeObjectURL(ph.local); });
    toast(old ? 'Annuncio aggiornato!' : 'Annuncio attaccato in bacheca!');
    location.hash = old ? '#/miei' : '#/bacheca';
  };
}

// ---------------------------------------------------------------------
// Sono al parco
// ---------------------------------------------------------------------

async function renderPark() {
  let psec = mySections()[0].id;
  let pwhen = 'ora';
  let pscope = 'classe';
  const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const defTime = hm(new Date(Date.now() + 60 * 60000));
  const defStart = hm(new Date(Math.ceil((Date.now() + 30 * 60000) / (15 * 60000)) * 15 * 60000));
  const pscopeNote = {
    classe: mySections().length > 1 ? 'Lo vedono solo le famiglie della sezione scelta sopra.' : 'Lo vedono solo le famiglie della tua sezione.',
    scuola: 'Lo vedono tutte le famiglie della tua scuola (tutte le sezioni del plesso).',
  };
  app.innerHTML = `
  ${backHeader('Sono al parco')}
  <div class="stack" style="margin-top:10px">
    <div id="mine"></div>
    <form id="f" class="card stack">
      <p class="muted" style="margin:0">Puoi avvisare che ci sei adesso o che ci andrai più tardi, solo per oggi. Sparisce da solo all'ora di fine.</p>
      ${mySections().length > 1 ? sectionChips('psec', psec, 'Per quale sezione?') : ''}
      <div class="field"><label for="place">Dove sei?</label>
        <input class="input" id="place" list="places" required minlength="2" maxlength="60" placeholder="Es. Parco della Rotonda">
        <datalist id="places"></datalist></div>
      <fieldset><legend class="legend">Quando?</legend>
        <div class="seg" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          <button type="button" data-pwhen="ora" aria-pressed="true">Sono già lì</button>
          <button type="button" data-pwhen="dopo" aria-pressed="false">Ci vado più tardi</button></div>
      </fieldset>
      <div class="field" id="startF" hidden><label for="start">A che ora arrivi?</label>
        <input class="input" id="start" type="time" value="${defStart}"></div>
      <div class="field"><label for="until">Fino a che ora?</label>
        <input class="input" id="until" type="time" required value="${defTime}"></div>
      <fieldset><legend class="legend">Chi lo vede?</legend>
        <div class="seg" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          <button type="button" data-pscope="classe" aria-pressed="true">Solo la sezione</button>
          <button type="button" data-pscope="scuola" aria-pressed="false">Tutta la scuola</button></div>
        <p class="hint" id="pscopeNote" style="margin-top:6px">${esc(pscopeNote.classe)}</p>
      </fieldset>
      <p class="error" id="err" hidden></p>
      <button class="btn block big">Avvisa gli altri</button>
    </form>
  </div>
  ${nav('#/parco')}`;
  bindChips('psec', (v) => { psec = v; });
  app.querySelectorAll('[data-pwhen]').forEach((b) => b.onclick = () => {
    pwhen = b.dataset.pwhen;
    app.querySelectorAll('[data-pwhen]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    document.getElementById('startF').hidden = pwhen !== 'dopo';
    if (pwhen === 'dopo') {
      const [sh, sm] = document.getElementById('start').value.split(':').map(Number);
      const u = new Date(); u.setHours(sh + 1, sm, 0, 0);
      if (u.getDate() === new Date().getDate()) document.getElementById('until').value = hm(u);
    }
  });
  document.getElementById('start').onchange = () => {
    const [sh, sm] = document.getElementById('start').value.split(':').map(Number);
    const u = new Date(); u.setHours(sh + 1, sm, 0, 0);
    if (u.getDate() === new Date().getDate()) document.getElementById('until').value = hm(u);
  };
  app.querySelectorAll('[data-pscope]').forEach((b) => b.onclick = () => {
    pscope = b.dataset.pscope;
    app.querySelectorAll('[data-pscope]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    document.getElementById('pscopeNote').textContent = pscopeNote[pscope];
  });

  // Luoghi già usati, per suggerirli
  const { data: recent } = await sb.from('park_checkins').select('place').order('created_at', { ascending: false }).limit(30);
  const dl = document.getElementById('places');
  if (dl && recent) dl.innerHTML = [...new Set(recent.map((r) => r.place))].map((p) => `<option value="${esc(p)}">`).join('');

  // Il mio "sono al parco" ancora attivo
  const { data: mine } = await sb.from('park_checkins').select('id, place, starts_at, until, scope')
    .eq('author_id', me.id).gt('until', new Date().toISOString());
  const box = document.getElementById('mine');
  if (box && mine?.length) {
    box.innerHTML = mine.map((c) => `<div class="card row">
      <span>${new Date(c.starts_at) > new Date() ? `Sarai a <b>${esc(c.place)}</b> dalle ${hhmm(c.starts_at)} alle ${hhmm(c.until)}` : `Sei a <b>${esc(c.place)}</b> fino alle ${hhmm(c.until)}`}<br><span class="muted" style="font-size:12px">Lo vede: ${c.scope === 'classe' ? 'la sezione' : 'tutta la scuola'}</span></span>
      <button class="btn small ghost" data-leave="${c.id}">${new Date(c.starts_at) > new Date() ? 'Annulla' : 'Me ne vado'}</button></div>`).join('');
    box.querySelectorAll('[data-leave]').forEach((b) => b.onclick = async () => {
      const { error } = await sb.from('park_checkins').delete().eq('id', b.dataset.leave);
      if (error) return toast(friendlyError(error));
      toast('Ok, ti ho tolto dal parco.'); renderPark();
    });
  }

  const f = document.getElementById('f');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const err = document.getElementById('err');
    const toDate = (id) => {
      const v = document.getElementById(id).value;
      if (!v) return null;
      const [h, m] = v.split(':').map(Number);
      const d = new Date(); d.setHours(h, m, 0, 0); return d;
    };
    const until = toDate('until');
    let start = new Date();
    if (pwhen === 'dopo') {
      start = toDate('start');
      if (!start || start <= new Date()) { err.textContent = "Scegli un orario di arrivo più tardi di adesso (solo per oggi)."; err.hidden = false; return; }
    }
    if (!until || until <= new Date()) { err.textContent = 'Scegli un orario di fine più tardi di adesso.'; err.hidden = false; return; }
    if (until <= start) { err.textContent = "L'ora di fine deve essere dopo l'ora di arrivo."; err.hidden = false; return; }
    const btn = f.querySelector('.btn.big'); btn.disabled = true;
    const { error } = await sb.from('park_checkins').insert({
      place: document.getElementById('place').value.trim(), until: until.toISOString(), class_id: psec,
      starts_at: start.toISOString(), scope: pscope,
    });
    btn.disabled = false;
    if (error) { err.textContent = friendlyError(error); err.hidden = false; return; }
    toast(pwhen === 'dopo' ? `Fatto! Le altre famiglie sanno che arrivi alle ${hm(start)}.` : 'Fatto! Le altre famiglie ti vedono al parco.');
    location.hash = '#/bacheca';
  };
}

// ---------------------------------------------------------------------
// I miei annunci (con le risposte ricevute)
// ---------------------------------------------------------------------

async function renderMine() {
  app.innerHTML = `
  <header class="top"><div><h1>I miei annunci</h1><p class="sub">E le risposte che hai ricevuto</p></div></header>
  <div id="list" class="postits" style="margin-top:14px"><p class="muted">Carico…</p></div>
  ${nav('#/miei')}`;
  const { data, error } = await sb.from('posts')
    .select('id, kind, title, details, needed_by, scope, status, created_at, replies(id, message, created_at, author:author_id(display_name, relation))')
    .eq('author_id', me.id)
    .order('created_at', { ascending: false })
    .limit(50);
  const list = document.getElementById('list');
  if (!list) return;
  if (error) { list.innerHTML = `<p class="error">${esc(friendlyError(error))}</p>`; return; }
  if (!data.length) { list.innerHTML = '<p class="empty">Non hai ancora pubblicato niente.</p>'; return; }
  list.innerHTML = data.map((p) => `
    <article class="postit ${p.kind}" style="${p.status === 'chiuso' ? 'opacity:.6' : ''}">
      <div class="row"><span class="kind">${KIND[p.kind].label}${p.status === 'chiuso' ? ' · CHIUSO' : ''}</span>
        <span class="meta">${SCOPE[p.scope]} · ${timeAgo(p.created_at)}</span></div>
      <p class="title">${esc(p.title)}</p>
      <div class="stack" style="gap:6px;margin-top:8px">
        ${(p.replies || []).length ? p.replies
          .sort((a, b) => a.created_at.localeCompare(b.created_at))
          .map((r) => `<div class="reply"><b>${esc(r.author?.display_name || 'Qualcuno')}</b>${relTag(r.author?.relation)} · ${timeAgo(r.created_at)}<br>${esc(r.message)}</div>`).join('')
          : '<p class="muted" style="margin:0">Ancora nessuna risposta.</p>'}
      </div>
      <div class="foot"><span class="spacer"></span>
        ${p.status === 'aperto'
          ? `<a class="linkbtn quiet" href="#/modifica/${p.id}">Modifica</a>
             <button class="linkbtn" data-close-post="${p.id}">Risolto, togli dalla bacheca</button>`
          : `<button class="linkbtn quiet" data-del="${p.id}">Elimina</button>`}
      </div>
    </article>`).join('');
  list.querySelectorAll('[data-close-post]').forEach((b) => b.onclick = async () => {
    const { error: e } = await sb.from('posts').update({ status: 'chiuso' }).eq('id', b.dataset.closePost);
    if (e) return toast(friendlyError(e));
    toast('Annuncio chiuso.'); renderMine();
  });
  list.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    const { error: e } = await sb.from('posts').delete().eq('id', b.dataset.del);
    if (e) return toast(friendlyError(e));
    renderMine();
  });
}

// ---------------------------------------------------------------------
// Profilo e inviti
// ---------------------------------------------------------------------

function renderProfile() {
  app.innerHTML = `
  <header class="top"><div><h1>${esc(me.name)}</h1>
    <p class="sub">${esc(sectionsLabel())} · ${esc(me.city)}</p></div></header>
  <div class="stack" style="margin-top:14px">
    <section class="card stack">
      <h2>Le tue sezioni</h2>
      <ul class="park-list" style="margin:0">${mySections().map((x) => `
        <li><span class="avatar" aria-hidden="true">${initial(x.class.replace(/^Sezione\s+/i, ''))}</span>
          <span class="grow"><b>${esc(x.class)}</b> · ${esc(x.school)}${x.approved === false ? ' <span class="tag">in attesa di approvazione</span>' : ''}</span></li>`).join('')}</ul>
      <p class="muted" style="margin:0">Hai un altro figlio in un'altra sezione o scuola? Incolla il link che ti hanno mandato le famiglie di quella classe.</p>
      <form id="addSec" class="row">
        <input class="input" id="addTok" required placeholder="Link o codice invito" aria-label="Link o codice invito">
        <button class="btn small">Aggiungi</button>
      </form>
      ${APERTURA_CLASSI ? '<a class="linkbtn quiet" href="#/apri">La sua classe non è ancora qui? Aprila tu</a>' : ''}
    </section>
    ${me.role === 'admin' ? `
    <section class="card stack" id="adminBox">
      ${APERTURA_CLASSI ? `<h2>Classi da approvare</h2>
      <div id="pendList"><p class="muted" style="margin:0">Controllo…</p></div>` : ''}
      <h2 style="margin-top:8px">Casi da controllare</h2>
      <p class="muted" style="margin:0">Account sospesi dalle famiglie ("Non so chi è") o dopo 3 segnalazioni. Se è un errore, riattivali.</p>
      <div id="suspList"><p class="muted" style="margin:0">Controllo…</p></div>
      <h2 style="margin-top:8px">Foto nascoste</h2>
      <div id="hidPh"><p class="muted" style="margin:0">Controllo…</p></div>
      <h2 style="margin-top:8px">Problemi segnalati</h2>
      <div id="probList"><p class="muted" style="margin:0">Controllo…</p></div>
    </section>` : ''}
    <section class="card stack">
      <h2>Link per il gruppo della classe</h2>
      <div id="gsecBox"></div>
      <p class="muted" style="margin:0">Un solo link per tutta la classe: mandalo nel gruppo WhatsApp della classe: possono entrare genitori, nonni e altri familiari. Chi entra compare tra i "Nuovi arrivati" e chi è nella classe può dire se non lo conosce.</p>
      <button class="btn block" id="ginv">Mostra il link di gruppo</button>
      <div id="ginvOut"></div>
    </section>
    <section class="card stack">
      <h2>Invita un familiare</h2>
      ${sectionChips('isec', mySections()[0].id, 'Per quale sezione?')}
      <p class="muted" style="margin:0">Invita solo persone che conosci: nell'app si vede chi ha invitato chi. Ogni invito vale una volta e scade dopo 14 giorni.</p>
      <button class="btn block" id="inv">Crea un link di invito</button>
      <div id="invOut"></div>
    </section>
    <section class="card stack">
      <h2>Notifiche</h2>
      <p class="muted" style="margin:0" id="pushTxt">Ricevi un avviso sul telefono quando qualcuno risponde a un tuo annuncio.</p>
      <button class="btn block" id="pushBtn">Attiva le notifiche</button>
    </section>
    <section class="card stack">
      <h2>Il tuo nome</h2>
      <form id="nf" class="row">
        <input class="input" id="nm" required minlength="2" maxlength="40" value="${esc(me.name)}" aria-label="Il tuo nome">
        <button class="btn small">Salva</button>
      </form>
    </section>
    <section class="card stack">
      <h2>Segnala un problema</h2>
      <p class="muted" style="margin:0">Qualcosa non funziona o si vede male? Scrivilo qui: arriva subito all'amministratrice. Non serve per segnalare persone o annunci: per quelli c'è "Segnala" sull'annuncio.</p>
      <form id="probF" class="stack">
        <textarea class="textarea" id="probMsg" required minlength="3" maxlength="1000" placeholder="Es. quando premo Invia non succede niente…" aria-label="Descrivi il problema"></textarea>
        <button class="btn block">Invia la segnalazione</button>
      </form>
    </section>
    <button class="btn ghost" id="out">Esci dall'app</button>
    <section class="card stack">
      <h2>I tuoi dati</h2>
      <p class="muted" style="margin:0">Leggi l'<a href="#/privacy">informativa privacy</a>. Puoi cancellare il tuo account quando vuoi: spariscono anche i tuoi annunci, le risposte e le notifiche.</p>
      ${me.role === 'admin' ? '' : '<button class="btn ghost block" id="delAcc">Cancella il mio account</button>'}
    </section>
    ${COPYRIGHT}
  </div>
  ${nav('#/profilo')}`;

  document.getElementById('out').onclick = () => sb.auth.signOut();
  const probF = document.getElementById('probF');
  probF.onsubmit = async (e) => {
    e.preventDefault();
    const msg = document.getElementById('probMsg').value.trim();
    if (msg.length < 3) return;
    const btn = probF.querySelector('.btn'); btn.disabled = true;
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const { error } = await sb.from('app_problems').insert({
      message: msg, page: (standalone ? 'app' : 'browser') + ' · ' + (location.hash || '#/'), ua: navigator.userAgent.slice(0, 400),
    });
    btn.disabled = false;
    if (error) return toast(friendlyError(error));
    document.getElementById('probMsg').value = '';
    toast('Grazie! Segnalazione inviata.');
  };
  const del = document.getElementById('delAcc');
  if (del) del.onclick = async () => {
    if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Sicura? Tocca di nuovo: non si torna indietro'; return; }
    del.disabled = true;
    const { error } = await sb.rpc('delete_my_account');
    if (error) { del.disabled = false; return toast(friendlyError(error)); }
    await sb.auth.signOut();
    toast('Account cancellato. Grazie per aver provato Vicini di Banco.');
  };

  let isec = mySections()[0].id;
  bindChips('isec', (v) => { isec = v; });
  document.getElementById('addSec').onsubmit = async (e) => {
    e.preventDefault();
    let t = document.getElementById('addTok').value.trim();
    const m = t.match(/invito=([^&\s]+)/);
    if (m) t = decodeURIComponent(m[1]);
    const { data, error } = await sb.rpc('add_section_with_invite', { p_token: t });
    if (error) return toast(friendlyError(error));
    toast(`Aggiunta: ${data.class} · ${data.school}`);
    await refreshMe();
    renderProfile();
  };

  document.getElementById('nf').onsubmit = async (e) => {
    e.preventDefault();
    const name = document.getElementById('nm').value.trim();
    const { error } = await sb.from('profiles').update({ display_name: name }).eq('id', me.id);
    if (error) return toast(friendlyError(error));
    me.name = name; toast('Nome aggiornato.'); renderProfile();
  };

  setupPushCard();
  try {
    if (sessionStorage.getItem('vdb-goto-push')) {
      sessionStorage.removeItem('vdb-goto-push');
      const pb = document.getElementById('pushBtn');
      if (pb) setTimeout(() => pb.closest('section').scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
    }
  } catch { /* niente */ }

  const shareBox = (outId, link, text) => {
    document.getElementById(outId).innerHTML = `
      <div class="reply" style="word-break:break-all">${esc(link)}</div>
      <div class="row" style="margin-top:8px">
        <button class="btn small ghost" data-copy>Copia link</button>
        ${navigator.share ? '<button class="btn small" data-share>Condividi</button>' : ''}
      </div>`;
    const out = document.getElementById(outId);
    out.querySelector('[data-copy]').onclick = async () => {
      try { await navigator.clipboard.writeText(text); toast('Link copiato!'); } catch { toast('Copia non riuscita: tieni premuto sul link.'); }
    };
    const sh = out.querySelector('[data-share]');
    if (sh) sh.onclick = () => navigator.share({ title: 'Vicini di Banco', text }).catch(() => {});
  };

  const ginv = document.getElementById('ginv');
  if (ginv) {
    let gsec = mySections()[0].id;
    let gList = mySections().map((x) => ({ id: x.id, class: x.class, school: x.school }));
    // Tutte le sezioni che posso gestire (senza entrarci)
    sb.rpc('manageable_classes').then(({ data }) => {
      if (data && data.length) gList = data;
      const cur = gList.find((x) => x.id === gsec);
      if (!cur && gList.length) gsec = gList[0].id;
      const box = document.getElementById('gsecBox');
      if (!box || gList.length < 2) return;
      const schools = new Set(gList.map((x) => x.school)).size > 1;
      box.innerHTML = `<fieldset><legend class="legend">Per quale sezione?</legend><div class="chips">${gList.map((x) =>
        `<button type="button" class="chip" data-gsec="${x.id}" aria-pressed="${x.id === gsec}">${esc(x.class)}${schools ? ' · ' + esc(x.school) : ''}</button>`).join('')}</div></fieldset>`;
      bindChips('gsec', (v) => { gsec = v; document.getElementById('ginvOut').innerHTML = ''; });
    });
    const showGroup = async (renew) => {
      const { data, error } = await sb.rpc('group_invite', { p_class: gsec, p_new: renew });
      if (error) return toast(friendlyError(error));
      const sec = gList.find((x) => x.id === gsec);
      const link = `${location.origin}${location.pathname}?invito=${encodeURIComponent(data)}`;
      const text = `Ciao a tutti! Questa è Vicini di Banco, l'app della ${sec ? sec.class : 'nostra sezione'} per prestarci, regalarci e venderci le cose dei bambini e vedere chi è al parco. Si entra da qui: ${link}`;
      shareBox('ginvOut', link, text);
      if (!(sec && sec.can_renew)) return;
      const rn = document.createElement('button');
      rn.className = 'linkbtn quiet'; rn.style.marginTop = '8px';
      rn.textContent = 'Rinnova il link (il vecchio smette di funzionare)';
      rn.onclick = async () => {
        if (rn.dataset.sure !== '1') { rn.dataset.sure = '1'; rn.textContent = 'Sicura? Tocca di nuovo per rinnovare'; return; }
        await showGroup(true); toast('Link rinnovato: manda quello nuovo nel gruppo.');
      };
      document.getElementById('ginvOut').appendChild(rn);
    };
    ginv.onclick = async () => { ginv.disabled = true; await showGroup(false); ginv.disabled = false; };
  }

  if (me.role === 'admin') { loadSuspended(); loadPending(); loadProblems(); loadHiddenPhotos(); }

  document.getElementById('inv').onclick = async (ev) => {
    ev.target.disabled = true;
    const { data, error } = await sb.rpc('create_invite', { p_class: isec });
    ev.target.disabled = false;
    if (error) return toast(friendlyError(error));
    const row = Array.isArray(data) ? data[0] : data;
    const link = `${location.origin}${location.pathname}?invito=${encodeURIComponent(row.token)}`;
    const text = `Ciao! Ti invito su Vicini di Banco, l'app della nostra classe per prestiti, regali e parco: ${link}`;
    document.getElementById('invOut').innerHTML = `
      <div class="reply" style="word-break:break-all">${esc(link)}</div>
      <div class="row" style="margin-top:8px">
        <button class="btn small ghost" id="copy">Copia link</button>
        ${navigator.share ? '<button class="btn small" id="share">Condividi</button>' : ''}
      </div>`;
    document.getElementById('copy').onclick = async () => {
      try { await navigator.clipboard.writeText(text); toast('Link copiato!'); } catch { toast('Copia non riuscita: tieni premuto sul link.'); }
    };
    const sh = document.getElementById('share');
    if (sh) sh.onclick = () => navigator.share({ title: 'Vicini di Banco', text }).catch(() => {});
  };
}

// ---------------------------------------------------------------------
// Installazione sul telefono (pulsante su Android, istruzioni su iPhone)
// ---------------------------------------------------------------------

let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvt = e;
  renderInstallBox();
});
window.addEventListener('appinstalled', () => {
  installEvt = null;
  document.getElementById('installBox')?.remove();
});

function renderInstallBox() {
  document.getElementById('installBox')?.remove();
  // se l'ha chiuso, lo ripropongo dopo 7 giorni
  const hid = Number(localStorage.getItem('vdb_install_hide') || 0);
  if (isStandalone() || (hid && Date.now() - hid < 7 * 864e5)) return;
  const isAndroid = /android/i.test(navigator.userAgent);
  const isSamsung = /SamsungBrowser/i.test(navigator.userAgent);
  let inner;
  if (installEvt) {
    inner = `<p>Metti Vicini di Banco sulla schermata del telefono, come un'app.</p>
      <button class="btn block" id="doInstall">Installa l'app</button>`;
  } else if (isIOS()) {
    inner = `<p><b>Installa l'app in 2 tocchi:</b> tocca <b>Condividi</b>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v8h14v-8"/></svg>
      (in Safari è in basso, in Chrome in alto), poi scorri e scegli <b>Aggiungi alla schermata Home</b>.
      Così ti arrivano anche le notifiche.</p>`;
  } else if (isAndroid) {
    inner = isSamsung
      ? `<p><b>Installa l'app:</b> per le notifiche conviene aprire questo link con <b>Chrome</b>. In Chrome tocca il menu <b>⋮</b> in alto e scegli <b>Installa app</b> (o "Aggiungi a schermata Home").</p>`
      : `<p><b>Installa l'app:</b> tocca il menu <b>⋮</b> in alto a destra e scegli <b>Installa app</b> (o "Aggiungi a schermata Home").</p>`;
  } else return;
  const box = document.createElement('div');
  box.id = 'installBox';
  box.className = 'install';
  box.innerHTML = `<button class="install-x" aria-label="Chiudi">×</button>${inner}`;
  document.body.appendChild(box);
  box.querySelector('.install-x').onclick = () => { localStorage.setItem('vdb_install_hide', String(Date.now())); box.remove(); };
  const b = box.querySelector('#doInstall');
  if (b) b.onclick = async () => {
    installEvt.prompt();
    const { outcome } = await installEvt.userChoice;
    installEvt = null;
    box.remove();
    if (outcome === 'accepted') toast("Fatto! Trovi l'app sulla schermata del telefono.");
  };
}

setTimeout(renderInstallBox, 2000);

// ---------------------------------------------------------------------
// Notifiche sul telefono (per ora: "qualcuno ha risposto al tuo annuncio")
// ---------------------------------------------------------------------

const b64ToU8 = (s) => {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

// Aspetta una promessa ma non all'infinito
const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

function pushSupport() {
  if (isIOS() && !isStandalone()) return 'ios-browser';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return 'ok';
}

// Il "motore" delle notifiche (service worker): lo registro io e aspetto che sia pronto, max 10 secondi
async function pushReg() {
  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) reg = await navigator.serviceWorker.register('sw.js');
  if (reg.active) return reg;
  return withTimeout(navigator.serviceWorker.ready, 10000, "il servizio dell'app non è partito: chiudi l'app e riaprila");
}

// Salvo con una chiamata diretta (il client Supabase a volte resta in attesa del login e non risponde)
function authToken() {
  const raw = localStorage.getItem('sb-' + new URL(SUPABASE_URL).hostname.split('.')[0] + '-auth-token');
  return raw ? JSON.parse(raw).access_token : null;
}

async function savePushSub(sub) {
  const j = sub.toJSON();
  // Provo a farmi dare un token fresco (max 4 secondi), se no uso quello salvato
  let token = null;
  try {
    const { data } = await withTimeout(sb.auth.getSession(), 4000, 'timeout');
    token = data && data.session && data.session.access_token;
  } catch { /* uso quello salvato */ }
  token = token || authToken();
  if (!token) throw new Error('non risulti collegata: esci e rientra');
  const res = await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?on_conflict=endpoint`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }),
  });
  if (!res.ok) throw new Error(`salvataggio ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

// Diario tecnico: scrive su Supabase con una chiamata diretta (non passa dal client, che potrebbe bloccarsi)
function pushLog(msg) {
  try {
    const token = authToken();
    if (!token) return;
    fetch(`${SUPABASE_URL}/rest/v1/client_logs`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ msg: String(msg).slice(0, 2000), ua: navigator.userAgent.slice(0, 400) }),
      keepalive: true,
    }).catch(() => {});
  } catch { /* niente */ }
}

async function setupPushCard() {
  const btn = document.getElementById('pushBtn');
  const txt = document.getElementById('pushTxt');
  if (!btn) return;
  const OFF_TXT = 'Ricevi un avviso sul telefono quando qualcuno risponde a un tuo annuncio o entra con il tuo invito.';
  const ON_TXT = 'Notifiche attive su questo telefono.';
  const show = (on) => {
    btn.hidden = false; btn.disabled = false;
    btn.textContent = on ? 'Disattiva le notifiche' : 'Attiva le notifiche';
    btn.classList.toggle('ghost', on);
    btn.dataset.on = on ? '1' : '';
    txt.textContent = on ? ON_TXT : OFF_TXT;
  };

  const sup = pushSupport();
  const msgs = {
    unsupported: 'Questo browser non supporta le notifiche. Su Android apri l\'app con Chrome e installala.',
    'ios-browser': "Su iPhone le notifiche funzionano solo con l'app installata sulla schermata Home: installala e apri questa pagina da lì.",
    denied: 'Le notifiche per questa app sono bloccate: sbloccale dalle impostazioni del telefono (tieni premuta l\'icona dell\'app → Info app → Notifiche), poi riapri questa pagina.',
  };
  if (msgs[sup]) { txt.textContent = msgs[sup]; btn.hidden = true; pushLog(`stato: ${sup} perm=${window.Notification && Notification.permission}`); return; }

  show(false);
  btn.onclick = async () => {
    const turnOff = btn.dataset.on === '1';
    btn.disabled = true;
    // Ogni passo ha un nome e un tempo massimo: se qualcosa si blocca lo scriviamo
    let stepName = '';
    const step = async (n, label, p, ms) => {
      stepName = label;
      btn.textContent = `${turnOff ? 'Disattivo' : 'Attivo'}… (${n}/4)`;
      txt.textContent = `Passo ${n} di 4: ${label}…`;
      pushLog(`passo ${n}: ${label}`);
      return withTimeout(Promise.resolve(p), ms, `bloccato al passo ${n} (${label})`);
    };
    try {
      if (turnOff) {
        const reg = await step(1, 'servizio app', pushReg(), 10000);
        const sub = await step(2, 'iscrizione del telefono', reg.pushManager.getSubscription(), 8000);
        if (sub) {
          await step(3, 'cancello dal server', sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint), 10000);
          await step(4, 'cancello dal telefono', sub.unsubscribe(), 8000);
        }
        show(false); toast('Notifiche disattivate.'); pushLog('disattivate ok');
        return;
      }
      const perm = await step(1, 'permesso', Notification.requestPermission(), 30000);
      pushLog(`permesso: ${perm}`);
      if (perm !== 'granted') {
        show(false);
        txt.textContent = perm === 'denied' ? msgs.denied : 'Serve il tuo permesso: tocca di nuovo e scegli "Consenti".';
        return;
      }
      const reg = await step(2, 'servizio app', pushReg(), 12000);
      let sub = await withTimeout(reg.pushManager.getSubscription(), 8000, 'bloccato leggendo l\'iscrizione');
      if (!sub) {
        sub = await step(3, 'iscrizione del telefono', reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(VAPID_PUBLIC_KEY) }), 20000);
      }
      await step(4, 'salvataggio sul server', savePushSub(sub), 12000);
      show(true);
      pushLog('attivate ok');
      reg.showNotification('Vicini di Banco', { body: 'Notifiche attive! Ti avviseremo qui.', icon: 'icon-192.png' })
        .catch((e) => pushLog(`notifica di prova fallita: ${e && e.message}`));
      toast('Notifiche attivate!');
    } catch (e) {
      const m = e && e.message ? e.message : String(e);
      pushLog(`ERRORE (${stepName}): ${m}`);
      show(turnOff);
      txt.textContent = stepName === 'permesso' && /SamsungBrowser/i.test(navigator.userAgent)
        ? 'Samsung Internet non ha mostrato la richiesta di permesso. Apri il link dell\'app con Chrome, installala da lì e attiva le notifiche (oppure in Samsung Internet: Impostazioni → Siti e download → Notifiche → consenti le richieste).'
        : `Non ha funzionato: ${m}.`;
    }
  };

  // Stato reale (senza bloccare il pulsante)
  try {
    if (Notification.permission !== 'granted') return;
    const reg = await withTimeout(navigator.serviceWorker.getRegistration(), 5000, 'timeout');
    const sub = reg && await withTimeout(reg.pushManager.getSubscription(), 5000, 'timeout');
    if (sub) { await withTimeout(savePushSub(sub), 8000, 'timeout'); show(true); }
  } catch (e) { pushLog(`controllo stato: ${e && e.message}`); }
}

// ---------------------------------------------------------------------
// PWA: installabile sul telefono
// ---------------------------------------------------------------------

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

start();
