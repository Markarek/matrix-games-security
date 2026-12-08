import { f } from './ui';
import type { BudgetPlan } from './security';

export type BudgetComparison = { budget: number; plans?: number; plan?: BudgetPlan; error?: string };

export function LossComparison({ labels, before, after }: { labels: string[]; before: number[]; after: number[] }) {
  const max = Math.max(1, ...before, ...after);
  return <section className="panel loss-comparison" aria-label="Сравнение потерь до и после защиты">
    <div className="panel-title"><div><span className="eyebrow">Эффект выбранного плана</span><h2>Как меняются потери</h2></div><span className="unit">тыс. руб. за эпизод · меньше лучше</span></div>
    <div className="chart-legend"><span><i className="before-swatch" />Без дополнительных вложений</span><span><i className="after-swatch" />После выбранных вложений</span></div>
    {labels.map((label, i) => <div className="loss-pair" key={label}>
      <div className="loss-pair-heading"><b>{label}</b><span>Снижение: {f(before[i] - after[i])} тыс. руб.</span></div>
      <div className="loss-bar-row"><span>До</span><div className="loss-bar-track"><i className="before-bar" style={{ width: `${before[i] / max * 100}%` }} /></div><b>{f(before[i])}</b></div>
      <div className="loss-bar-row"><span>После</span><div className="loss-bar-track"><i className="after-bar" style={{ width: `${after[i] / max * 100}%` }} /></div><b>{f(after[i])}</b></div>
    </div>)}
    <p className="fine-print">Все полосы используют одну шкалу от 0 до {f(max)}. Красный обозначает исходные потери, зелёный — остаточные после вложений. Это сравнение оценок, а не статус безопасности: ненулевые остаточные потери сохраняются.</p>
  </section>;
}

export function BudgetChart({ rows }: { rows: BudgetComparison[] }) {
  const valid = rows.filter((r): r is BudgetComparison & { plan: BudgetPlan } => !!r.plan);
  const max = Math.max(1, ...valid.map((r) => r.plan.worst));
  return <div className="budget-chart" aria-label="Максимальный ущерб при разных бюджетах">
    <p className="fine-print">Высота столбца — максимальный остаточный ущерб; меньше лучше. Шкала от 0 до {f(max)} тыс. руб. Между рассчитанными точками значения не интерполируются.</p>
    <div className="budget-columns">{rows.map((r) => <div key={r.budget}><b>{r.plan ? f(r.plan.worst) : 'Нет расчёта'}</b><div className="budget-column-track">{r.plan && <i style={{ height: `${r.plan.worst / max * 100}%` }} />}</div><span>Бюджет {f(r.budget)}</span></div>)}</div>
  </div>;
}
