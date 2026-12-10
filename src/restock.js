'use strict';
// Reposição automática do pokeidle.io: quando o estoque cai abaixo do mínimo, compra no Market.
// O jogo compra mandando {"t":"shop.buy","kind":"ball"|"item","id":N,"qty":Q} pelo WebSocket,
// no máximo 9.999 por vez, e o servidor confirma com um evento de batalha {k:"compra",nome,qtd,gasto}
// (visto nas gravações de 10/12). Aqui cada lote só sai depois que o anterior foi confirmado,
// e só se tiver gold para ele.

const CHUNK = 9999;
const ACK_TIMEOUT_MS = 15_000;
const RETRY_AFTER_MS = 30 * 60_000; // depois de falhar (sem gold, sem resposta), espera 30 min

// Preços vistos nas gravações (gold por unidade); para bolas o catálogo do jogo tem o preço atual.
const RULES = [
  { key: 'balls', kind: 'ball', id: 4, label: 'Ultra Ball', min: 10_000, buy: 300_000, have: (s) => s.balls.get(4), price: (s) => s.ballCatalog.get(4)?.price ?? 130 },
  { key: 'potions', kind: 'item', id: 202, label: 'poção', min: 10_000, buy: 100_000, have: (s) => s.items.get(202), price: () => 400 },
];

const fmt = (n) => Math.round(n).toLocaleString('pt-BR');

class Restock {
  // deps: { enabled(acc, key), stats(acc), send(acc, obj) -> Promise<boolean>, event(acc, text) }
  constructor(deps) {
    this.deps = deps;
    this.jobs = new Map(); // accId -> trabalho em andamento
    this.failAt = new Map(); // `${accId}:${key}` -> quando falhou
  }

  nameOf(rule, s) {
    return rule.kind === 'item' ? s.itemNames.get(rule.id)?.name ?? rule.label : s.ballCatalog.get(rule.id)?.name ?? rule.label;
  }

  // Chamado a cada ~1,5 s para cada conta do pokeidle.io que está online.
  async tick(acc, now = Date.now()) {
    const s = this.deps.stats(acc);
    if (!s.ready || !s.stockKnown) return;
    let job = this.jobs.get(acc.id);
    if (!job) {
      for (const rule of RULES) {
        if (!this.deps.enabled(acc, rule.key)) continue;
        const have = rule.have(s);
        if (have == null || have >= rule.min) continue;
        if (now - (this.failAt.get(`${acc.id}:${rule.key}`) ?? 0) < RETRY_AFTER_MS) continue;
        job = { rule, left: rule.buy, bought: 0, spent: 0, pending: null, startHave: have };
        this.jobs.set(acc.id, job);
        this.deps.event(acc, `${this.nameOf(rule, s)} abaixo de ${fmt(rule.min)} (${fmt(have)}). Comprando ${fmt(rule.buy)}…`);
        break;
      }
      if (!job) return;
    }
    const { rule } = job;
    if (!this.deps.enabled(acc, rule.key)) return this.finish(acc, job, 'desligado');

    if (job.pending) {
      if (s.buyAcks > job.pending.acks) {
        const got = s.lastBuy?.qty || job.pending.qty;
        job.bought += got;
        job.spent += s.lastBuy?.spent ?? 0;
        job.left -= got;
        job.pending = null;
      } else if (now - job.pending.at > ACK_TIMEOUT_MS) {
        return this.finish(acc, job, 'sem-resposta');
      } else return; // esperando a confirmação
    }
    if (job.left <= 0) return this.finish(acc, job, 'ok');

    const qty = Math.min(CHUNK, job.left);
    const cost = qty * rule.price(s);
    if ((s.profile.gold ?? 0) < cost) return this.finish(acc, job, 'sem-gold');
    job.pending = { acks: s.buyAcks, qty, at: now };
    const sent = await this.deps.send(acc, { t: 'shop.buy', kind: rule.kind, id: rule.id, qty });
    if (!sent) {
      job.pending = null;
      if (now - (job.firstFailAt ??= now) > ACK_TIMEOUT_MS) return this.finish(acc, job, 'sem-conexao');
    } else job.firstFailAt = undefined;
  }

  finish(acc, job, why) {
    this.jobs.delete(acc.id);
    const s = this.deps.stats(acc);
    const name = this.nameOf(job.rule, s);
    const done = job.bought ? `Comprei ${fmt(job.bought)} ${name}${job.spent ? ` por ${fmt(job.spent)} gold` : ''}` : `Não comprei ${name}`;
    if (why === 'ok') return this.deps.event(acc, `${done}.`);
    if (why !== 'desligado') this.failAt.set(`${acc.id}:${job.rule.key}`, Date.now());
    const reason = {
      'sem-gold': `o gold acabou (tem ${fmt(s.profile.gold ?? 0)})`,
      'sem-resposta': 'o jogo não confirmou a compra',
      'sem-conexao': 'não consegui falar com o jogo',
      desligado: 'você desligou a reposição',
    }[why];
    this.deps.event(acc, `${done}: ${reason}.${why === 'desligado' ? '' : ' Tento de novo em 30 min.'}`);
  }

  // Para o painel: { balls: 'comprando 120.000 de 300.000' } etc.
  status(acc) {
    const job = this.jobs.get(acc.id);
    return job ? { key: job.rule.key, bought: job.bought, total: job.rule.buy } : null;
  }

  drop(accId) {
    this.jobs.delete(accId);
  }
}

module.exports = { Restock, RULES };
