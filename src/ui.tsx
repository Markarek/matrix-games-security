import { APP_VERSION } from './version';
import type { LossSolution } from './security';

export const f = (n: number, digits = 2) => Number.isFinite(n) ? n.toLocaleString('ru-RU', { maximumFractionDigits: digits }) : '—';
export const pct = (n: number) => f(n * 100, 2) + ' %';
export function NumberField({ label, value, onChange, min = 0, max, step = 'any' }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number | string }) {
  return <label className="number-field"><span>{label}</span><input type="number" min={min} max={max} step={step} value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(e.target.valueAsNumber)} /></label>;
}
export function Metric({ label, value, note, accent = false }: { label: string; value: string; note: string; accent?: boolean }) {
  return <div className={`metric${accent ? ' accent' : ''}`}><span>{label}</span><strong>{value}</strong><small>{note}</small></div>;
}
export function Mix({ title, labels, values, tone = 'blue' }: { title: string; labels: string[]; values: number[]; tone?: string }) {
  return <div className={`strategy ${tone}`}><h3>{title}</h3>{labels.map((label, i) => <div className="strategy-row" key={label}><div><span>{label}</span><b>{pct(values[i])}</b></div><div className="probability-track"><i style={{ width: `${values[i] * 100}%` }} /></div></div>)}</div>;
}
export function Certificate({ solution }: { solution: LossSolution }) {
  const c = solution.raw.certificate;
  return <details className="certificate"><summary>Проверка оптимальности решения</summary><p>Для матрицы потерь L: Lᵀp ≤ v·1 и Lq ≥ v·1. Решаются две двойственные задачи; затем проверяются их ограничения и нормировка вероятностей.</p><dl><div><dt>Нижняя граница: minᵢ (Lq)ᵢ</dt><dd>{f(solution.lower, 8)}</dd></div><div><dt>Верхняя граница: maxⱼ (Lᵀp)ⱼ</dt><dd>{f(solution.upper, 8)}</dd></div><div><dt>Разрыв границ</dt><dd>{c.gap.toExponential(2)}</dd></div><div><dt>Невязка сумм вероятностей</dt><dd>{c.probabilityResidual.toExponential(2)}</dd></div><div><dt>Невязка дополняющей нежёсткости</dt><dd>{c.complementarityResidual.toExponential(2)}</dd></div></dl><p>Проверка численная, с относительным к масштабу матрицы допуском 10⁻⁷. Она подтверждает решение заданной матрицы, а не достоверность исходных оценок.</p></details>;
}

export function download(name: string, value: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export function downloadReport(title: string, sections: { title: string; text?: string; headers?: string[]; rows?: (string | number)[][] }[], data: unknown) {
  const date = new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });
  const html = `<!doctype html><html lang="ru"><meta charset="utf-8"><title>${escape(title)}</title><style>body{font:16px/1.6 'Segoe UI',sans-serif;max-width:1000px;margin:40px auto;padding:24px;color:#17283f}h1{font-size:30px}h2{font-size:22px;margin-top:30px}table{border-collapse:collapse;width:100%;margin:16px 0}th,td{border:1px solid #ccd5e0;padding:10px;text-align:left}th{background:#edf2f8}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}@media print{body{margin:0;padding:0}tr{break-inside:avoid}}</style><h1>${escape(title)}</h1><p>MatrixGames ${APP_VERSION} · ${escape(date)} МСК. Единица ущерба: тыс. руб. за эпизод. Учебные данные.</p>${sections.map((s) => `<h2>${escape(s.title)}</h2>${s.text ? `<p>${escape(s.text)}</p>` : ''}${s.rows ? `<table><thead><tr>${s.headers?.map((h) => `<th>${escape(h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map((r) => `<tr>${r.map((v) => `<td>${escape(String(v))}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}`).join('')}<h2>Данные для воспроизведения</h2><pre>${escape(JSON.stringify(data, null, 2))}</pre></html>`;
  download('MatrixGames-отчёт.html', html, 'text/html;charset=utf-8');
}

export async function readJson(file: File): Promise<unknown> {
  if (file.size > 5000000) throw new Error('Файл должен быть меньше 5 МБ.');
  return JSON.parse(await file.text());
}
