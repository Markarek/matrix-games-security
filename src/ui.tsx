import type { LossSolution } from './security';
import { buildReport, type ReportSection } from './report';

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
export function downloadReport(title: string, sections: ReportSection[]) {
  const bytes = buildReport(title, sections);
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  const a = document.createElement('a'); a.href = url; a.download = 'MatrixGames-отчёт.docx'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function readJson(file: File): Promise<unknown> {
  if (file.size > 5000000) throw new Error('Файл должен быть меньше 5 МБ.');
  return JSON.parse(await file.text());
}
