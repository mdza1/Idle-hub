'use strict';
// Objetivos diários e semanais do jogo, por conta, no horário de Brasília (UTC-3, sem horário de verão).
const { readJson, writeJson } = require('./store');

const BRT = 3 * 3600_000;
const DAY = 86_400_000;
const WEEK = 7 * DAY;

// Último instante (antes ou igual a "now") em que deu hora H do dia da semana W (null = todo dia), em Brasília.
function lastAt(now, hour, weekday = null) {
  const local = now - BRT; // relógio de Brasília em "UTC falso"
  const d = new Date(local);
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour);
  if (weekday === null) {
    if (t > local) t -= DAY;
  } else {
    while (new Date(t).getUTCDay() !== weekday || t > local) t -= DAY;
  }
  return t + BRT;
}
const nextAt = (now, hour, weekday = null) => lastAt(now, hour, weekday) + (weekday === null ? DAY : WEEK);

// reset: quando a tarefa volta a ficar pendente. due: prazo mostrado.
const TASKS = [
  { id: 'passe', list: 'day', text: 'Resgatar o passe de batalha', reset: [0, null], due: [0, null], auto: true },
  { id: 'prey', list: 'day', text: 'Girar a roleta grátis do Prey', reset: [18, null], due: [18, null] },
  { id: 'hunt', list: 'day', text: 'Conferir poções, revive e “voltar à hunt”', reset: [0, null], due: [0, null] },
  { id: 'catch', list: 'day', text: 'Capturar espécies novas (Top Catch)', reset: [0, null], due: [0, null] },
  { id: 'raid', list: 'week', text: 'Inscrever no Raid e montar a equipe', reset: [12, 2], due: [16, 1] },
  { id: 'showdown', list: 'week', text: 'Inscrever no Showdown e montar a equipe', reset: [20, 3], due: [20, 3] },
  { id: 'pvp', list: 'week', text: 'Montar a equipe do PvP ranqueado', reset: [0, 0], due: [0, 0] },
  { id: 'marcos', list: 'week', text: 'Pegar os marcos do Top Catch', reset: [0, 0], due: [0, 0] },
];

// Relógios do jogo (o que acontece e quando).
const CLOCKS = [
  { id: 'prey', label: 'Dia sazonal e Prey', when: 'todo dia, 18:00', at: [18, null] },
  { id: 'passe', label: 'Virada do passe', when: 'todo dia, 00:00', at: [0, null] },
  { id: 'raidIn', label: 'Fim das inscrições do Raid', when: 'seg, 16:00', at: [16, 1] },
  { id: 'raid', label: 'Batalha do Raid', when: 'seg, 20:00', at: [20, 1] },
  { id: 'sdIn', label: 'Fim das inscrições do Showdown', when: 'qua, 20:00', at: [20, 3] },
  { id: 'sd', label: 'Lutas do Showdown', when: 'qua, 21:00', at: [21, 3] },
  { id: 'week', label: 'Virada semanal', when: 'sáb → dom, 00:00', at: [0, 0] },
];

// Dia do passe no jogo (o servidor conta dias a partir das 03:00 UTC = 00:00 de Brasília).
const passeDay = (serverNow) => Math.floor((serverNow - BRT) / DAY);

class Objectives {
  constructor() {
    this.done = readJson('objectives.json', {}); // "task:conta" -> início do ciclo em que foi feita
  }

  isDone(task, id, now) {
    return this.done[`${task.id}:${id}`] === lastAt(now, ...task.reset);
  }

  toggle(taskId, id, value) {
    const task = TASKS.find((t) => t.id === taskId);
    if (!task) return;
    const key = `${task.id}:${id}`;
    if (value) this.done[key] = lastAt(Date.now(), ...task.reset);
    else delete this.done[key];
    writeJson('objectives.json', this.done);
  }

  // autoDone: { contaId: Set de tarefas detectadas pelo jogo }, ex.: passe resgatado.
  view(accountIds, autoDone = {}) {
    const now = Date.now();
    for (const id of accountIds) {
      for (const t of autoDone[id] ?? []) {
        const task = TASKS.find((x) => x.id === t);
        if (task && !this.isDone(task, id, now)) this.toggle(task.id, id, true);
      }
    }
    return {
      tasks: TASKS.map((t) => ({
        id: t.id,
        list: t.list,
        text: t.text,
        auto: !!t.auto,
        due: nextAt(now, ...t.due),
        done: Object.fromEntries(accountIds.map((id) => [id, this.isDone(t, id, now)])),
      })),
      clocks: CLOCKS.map((c) => ({ ...c, at: nextAt(now, ...c.at) })).sort((a, b) => a.at - b.at),
    };
  }
}

module.exports = { Objectives, passeDay, lastAt, nextAt };
