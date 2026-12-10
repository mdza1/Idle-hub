'use strict';
/* global esc, fmt, short, dur, mb, STATUS */
// Relatório flutuante: resumo de todas as contas numa janelinha sempre por cima.
const api = window.idlehub;
let last = '';
const COLORS = ['#ef4b4b', '#4f8cff', '#3ecf8e', '#f7b731', '#a46bff', '#ff7ab6', '#2ec4d6', '#ff9248'];

function render(s) {
  document.documentElement.dataset.theme = s.theme;
  document.documentElement.dataset.skin = s.settings?.skin || 'neon';
  const poke = s.accounts.filter((a) => a.game?.farm);
  const tot = poke.reduce(
    (t, a) => {
      t.goldH += a.stats.session.perHour.gold;
      t.xpH += a.stats.session.perHour.xpTrainer;
      return t;
    },
    { goldH: 0, xpH: 0 },
  );
  const online = s.accounts.filter((a) => a.status === 'online').length;
  const html = `
    <div class="totals">
      <div><div class="k">Online</div><div class="v">${online}/${s.accounts.length}</div></div>
      <div><div class="k">Gold/h</div><div class="v">${short(tot.goldH)}</div></div>
      <div><div class="k">XP/h</div><div class="v">${short(tot.xpH)}</div></div>
    </div>
    ${s.accounts
      .map((a, i) => {
        const st = a.stats;
        const se = st.session;
        const head = `<div class="head"><span class="dot ${esc(a.status)}" title="${esc(STATUS[a.status])}"></span><b>${esc(a.name)}</b>`;
        if (!a.game?.farm) {
          return `<button class="racc" style="--c:${COLORS[i % COLORS.length]}" data-id="${esc(a.id)}" title="Abrir esta conta">
            ${head}<span>${a.frozen ? 'congelada' : esc(STATUS[a.status])}</span></div>
            <div class="where">${esc(a.game?.label ?? '')}${a.metrics ? ` · ${mb(a.metrics.mem)}` : ''}</div>
            ${a.message ? `<div class="alert-line bad">${esc(a.message)}</div>` : ''}</button>`;
        }
        const raros = st.rare.reduce((n, r) => n + r.qty, 0);
        const chips = st.rare.filter((r) => r.qty > 0).map((r) => `<span class="chip sm rare">${esc(r.label)} ${fmt(r.qty)}</span>`).join('');
        const alerts = [...st.alerts.map((al) => [al.level === 'out' ? 'bad' : '', al.text]), ...(a.message ? [[a.status === 'stopped' ? 'bad' : '', a.message]] : [])];
        return `<button class="racc" style="--c:${COLORS[i % COLORS.length]}" data-id="${esc(a.id)}" title="Abrir o painel desta conta">
          ${head}<span>${a.frozen ? 'congelada · ' : ''}${a.game?.ultimate ? 'ultimate' : a.mode === 'light' ? 'leve' : 'jogo'} · ${dur(Date.now() - se.start)}</span></div>
          <div class="where">${esc([st.profile.level != null ? `nv ${fmt(st.profile.level)}` : null, st.place ?? STATUS[a.status], a.metrics ? mb(a.metrics.mem) : null].filter(Boolean).join(' · '))}</div>
          <div class="mini-kpis">
            <div><div class="k">Gold/h</div><div class="v">${short(se.perHour.gold)}</div></div>
            <div><div class="k">XP/h</div><div class="v">${short(se.perHour.xpTrainer)}</div></div>
            <div><div class="k">Raros</div><div class="v ${raros ? 'rare' : ''}">${fmt(raros)}</div></div>
          </div>
          ${chips ? `<div class="chips">${chips}</div>` : ''}
          ${alerts.map(([cls, text]) => `<div class="alert-line ${cls}">${esc(text)}</div>`).join('')}
        </button>`;
      })
      .join('') || '<div class="empty">Nenhuma conta.</div>'}`;
  if (html !== last) {
    document.getElementById('r').innerHTML = html;
    last = html;
  }
}

document.addEventListener('click', (e) => {
  const card = e.target.closest('.racc');
  if (card) api.call('select', card.dataset.id, 'panel');
});

api.onState(render);
api.call('state').then(render);
