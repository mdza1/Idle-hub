'use strict';
// Funções de formatação usadas pela janela principal e pelo relatório flutuante.
/* exported esc, fmt, short, dur, time, dayLabel, until, mb, STATUS */
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n).toLocaleString('pt-BR') : '—');
const short = (n) => {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(1).replace('.', ',')} bi`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(1).replace('.', ',')} mi`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(1).replace('.', ',')} mil`;
  return fmt(n);
};
const dur = (ms) => {
  const m = Math.max(0, Math.floor(ms / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};
const time = (t) => {
  const d = new Date(t);
  const today = new Date().toDateString() === d.toDateString();
  const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return today ? hm : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${hm}`;
};
const dayLabel = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const diff = Math.round((new Date().setHours(0, 0, 0, 0) - date.getTime()) / 86_400_000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
};
const until = (t) => {
  const ms = t - Date.now();
  if (ms <= 0) return 'agora';
  const h = Math.floor(ms / 3_600_000);
  if (h >= 48) return `em ${Math.floor(h / 24)} dias`;
  if (h >= 1) return `em ${h} h ${String(Math.floor((ms % 3_600_000) / 60000)).padStart(2, '0')}`;
  return `em ${Math.max(1, Math.floor(ms / 60000))} min`;
};
const mb = (v) => (typeof v === 'number' ? (v >= 1024 ? `${(v / 1024).toFixed(1).replace('.', ',')} GB` : `${v} MB`) : '—');
const STATUS = {
  online: 'Online',
  connecting: 'Conectando…',
  loading: 'Carregando o jogo…',
  reconnecting: 'Reconectando…',
  stopped: 'Parado',
  idle: 'Desligado',
  paused: 'Em pausa',
};
