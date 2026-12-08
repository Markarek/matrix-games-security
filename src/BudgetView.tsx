import { BudgetChart, LossComparison, type BudgetComparison } from './DecisionCharts';
import { makeCsv } from './csv';
import { APP_VERSION } from './version';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_BUDGET_DIRECTIONS, parseBudgetScenario, chooseFixedPlan, defaultBudget, generatePlans, solveLossMatrix, type BudgetInput, type BudgetPlan, type LossSolution } from './security';
import { Certificate, Metric, NumberField, download, downloadReport, f, pct, readJson } from './ui';

type Result = { input: BudgetInput; plans: BudgetPlan[]; fixed: ReturnType<typeof chooseFixedPlan>; mixed: LossSolution };
export default function BudgetView() {
  const [input, setInput] = useState<BudgetInput>(() => structuredClone(defaultBudget));
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [fileError, setFileError] = useState('');
  const [page, setPage] = useState(0);
  const [comparison, setComparison] = useState<BudgetComparison[] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    setResult(null); setError(''); setPage(0); setComparison(null);
    const timer = setTimeout(() => {
      try {
        const plans = generatePlans(input);
        const fixed = chooseFixedPlan(plans);
        solveLossMatrix(plans.map((p) => p.loss)).then((mixed) => {
          if (active) setResult({ input, plans, fixed, mixed });
        }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Ошибка решателя'); });
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'Ошибка данных'); }
    }, 100);
    return () => { active = false; clearTimeout(timer); };
  }, [input]);
  const visible = result?.input === input ? result : null;
  const ordered = useMemo(() => visible ? visible.plans.map((p, index) => ({ ...p, index })).sort((a, b) => a.worst - b.worst || a.cost - b.cost || a.index - b.index) : [], [visible]);
  function change(field: 'initial' | 'efficiency' | 'minimum', index: number, value: number) {
    setInput((a) => ({ ...a, [field]: a[field].map((v, i) => i === index ? value : v) }));
  }
  function addDirection() {
    setInput((a) => {
      if (a.names.length >= MAX_BUDGET_DIRECTIONS) return a;
      let number = a.names.length + 1;
      const used = new Set(a.names.map((name) => name.trim().toLocaleLowerCase('ru-RU')));
      while (used.has(`направление ${number}`)) number++;
      return { ...a, names: [...a.names, `Направление ${number}`], initial: [...a.initial, 0], efficiency: [...a.efficiency, 1], minimum: [...a.minimum, 0] };
    });
    setFileError('');
  }
  function removeDirection(index: number) {
    setInput((a) => a.names.length <= 1 ? a : ({ ...a, names: a.names.filter((_, i) => i !== index), initial: a.initial.filter((_, i) => i !== index), efficiency: a.efficiency.filter((_, i) => i !== index), minimum: a.minimum.filter((_, i) => i !== index) }));
    setFileError('');
  }
  function exportMatrix() {
    if (!visible) return;
    const headers = ['План', ...input.names.map((name) => `${name}: вложения`), 'Стоимость', ...input.names.map((name) => `${name}: ущерб`), 'Максимум'];
    download('MatrixGames-матрица.csv', makeCsv([headers, ...visible.plans.map((p, i) => [i + 1, ...p.investments, p.cost, ...p.loss, p.worst])]), 'text/csv;charset=utf-8');
  }
  function data() {
    return { schema: 'matrixgames-budget-v2', version: APP_VERSION, input, criterion: 'minimax-fixed-plan; cost tie-break', assumptions: ['Одна угроза за эпизод; исходный ожидаемый ущерб уже включает вероятность успеха', 'Независимые делимые вложения с фиксированным шагом; линейный учебный эффект до нуля', 'Обязательные минимумы округляются вверх до шага; неполное расходование допустимо', 'Общие меры и несовместимость мер не моделируются'], fixed: visible?.fixed, mixedValue: visible?.mixed.value, certificate: visible?.mixed.raw.certificate, plans: visible?.plans, comparison };
  }
  async function importFile(file?: File) {
    if (!file) return;
    try {
      const restored = parseBudgetScenario(await readJson(file));
      setInput(restored); setFileError('');
    } catch (e) { setFileError(e instanceof Error ? e.message : 'Ошибка импорта'); }
  }
  function report() {
    if (!visible) return;
    const p = visible.fixed.plan;
    downloadReport('Выбор фиксированного плана защиты', [
      { title: 'Постановка', text: `Бюджет ${f(input.budget)} тыс. руб.; шаг ${f(input.step)} тыс. руб. Направлений ${input.names.length}. Допустимых планов ${visible.plans.length}. Перебраны все сочетания кратных шагу неотрицательных вложений с суммой не больше бюджета и обязательными минимумами. Критерий: минимальный максимум остаточного ущерба, при равенстве — меньшая стоимость.` },
      { title: 'Исходные оценки', headers: ['Угроза', 'Ущерб до', 'Эффект', 'Минимум вложений'], rows: input.names.map((t, i) => [t, input.initial[i], input.efficiency[i], input.minimum[i]]) },
      { title: 'Рекомендация и эффект вложений', headers: ['Угроза', 'Вложения', 'Ущерб после', 'Снижение ущерба'], rows: input.names.map((t, i) => [t, p.investments[i], p.loss[i], input.initial[i] - p.loss[i]]) },
      { title: 'Итог', text: `Стоимость ${f(p.cost)}; остаток бюджета ${f(input.budget - p.cost)}; максимальный ожидаемый ущерб ${f(p.worst)} тыс. руб. Выбран план ${visible.fixed.index + 1}; планов с таким же максимумом и минимальной стоимостью: ${visible.fixed.tied}. Смешанная цена ${f(visible.mixed.value)} показана справочно и не используется как рекомендация закупки.` },
      { title: 'Интерпретация', text: `Без дополнительных вложений худший ожидаемый ущерб равен ${f(Math.max(...input.initial))}; выбранный план снижает его до ${f(p.worst)} тыс. руб. Эти суммы не складываются по угрозам: модель предполагает одну атаку за эпизод. Ненулевые остаточные потери сохраняются.` },
      ...(comparison ? [{ title: 'Сравнение бюджетов', headers: ['Бюджет', 'Стоимость', 'Макс. ущерб', 'Статус'], rows: comparison.map((r) => [r.budget, r.plan ? f(r.plan.cost) : '—', r.plan ? f(r.plan.worst) : '—', r.error || 'Рассчитано']) }] : []),
      { title: 'Ограничения модели', text: 'Числа условны. Остаточный ущерб — максимум из нуля и разности исходного ущерба и произведения эффективности на вложения. Линейная эффективность не является эмпирическим законом. Меры, влияющие на несколько угроз, неделимые закупки и несовместимость мер требуют другой модели допустимых планов. Нулевые дополнительные вложения не означают отмену базовой защиты.' },
      { title: 'Сертификат смешанного решения', text: `Нижняя граница ${f(visible.mixed.lower, 8)}; верхняя ${f(visible.mixed.upper, 8)}; разрыв ${visible.mixed.raw.certificate.gap.toExponential(2)}. Точный перебор подтверждает оптимальность фиксированного плана на выбранной сетке.` },
    ]);
  }
  return <div className="workspace">
    <div className="page-heading"><div><span className="eyebrow">Защита веб-приложения при ограниченных средствах</span><h1>Бюджет защиты</h1><p>Куда вложить средства, чтобы снизить потери при худшем выборе атакующего?</p></div><span className="model-badge">Полный перебор · до 5000 планов</span></div>
    <div className="toolbar"><div className="button-group"><button className="button" onClick={() => setInput(structuredClone(defaultBudget))}>Пример из документа</button><button className="button" onClick={() => fileInput.current?.click()}>Открыть JSON</button></div><div className="button-group"><button className="button" disabled={!visible} onClick={() => download('MatrixGames-бюджет.json', JSON.stringify(data(), null, 2))}>Сохранить JSON</button><button className="button primary" disabled={!visible} onClick={report}>Отчёт Word</button></div><input hidden type="file" accept=".json,application/json" ref={fileInput} onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ''; }} /></div>
    <ol className="decision-steps" aria-label="Порядок работы"><li><b>1</b><div><strong>Опишите угрозы</strong><span>Ущерб, эффективность мер и бюджет</span></div></li><li><b>2</b><div><strong>Сравните планы</strong><span>Расчёт обновляется при вводе</span></div></li><li><b>3</b><div><strong>Получите решение</strong><span>Вложения, потери и отчёт Word</span></div></li></ol>
    <section className="panel"><div className="panel-title"><div><span className="eyebrow">Параметры расчёта</span><h2>Ограничения и эффективность</h2></div><div className="budget-parameters"><NumberField label="Бюджет, тыс. руб." value={input.budget} max={10000} onChange={(v) => setInput((a) => ({ ...a, budget: v }))} /><NumberField label="Шаг вложений, тыс. руб." value={input.step} min={0.01} max={10000} onChange={(v) => setInput((a) => ({ ...a, step: v }))} /></div></div><div className="table-scroll"><table className="data-table probability-table"><caption>Остаточный ущерб = max(0, исходный ожидаемый ущерб − коэффициент × вложения)</caption><thead><tr><th>Название направления</th><th>Исходный ущерб, тыс. руб.</th><th>Эффект: снижение ущерба / вложения</th><th>Обязательные вложения, тыс. руб.</th><th>Действие</th></tr></thead><tbody>{input.names.map((t, i) => <tr key={i}><th><input className="direction-name" aria-label={`Название направления ${i + 1}`} maxLength={80} value={t} onChange={(e) => { const name = e.target.value; setInput((a) => ({ ...a, names: a.names.map((v, j) => j === i ? name : v) })); }} /></th>{(['initial', 'efficiency', 'minimum'] as const).map((field) => <td key={field}><input aria-label={`${t}: ${field === 'initial' ? 'исходный ущерб' : field === 'efficiency' ? 'эффективность' : 'обязательный минимум'}`} type="number" min="0" step="any" value={Number.isFinite(input[field][i]) ? input[field][i] : ''} onChange={(e) => change(field, i, e.target.valueAsNumber)} /></td>)}<td><button className="button" aria-label={`Удалить направление ${i + 1}`} disabled={input.names.length === 1} onClick={() => removeDirection(i)}>Удалить</button></td></tr>)}</tbody></table></div><div className="direction-actions"><button className="button" disabled={input.names.length >= MAX_BUDGET_DIRECTIONS} onClick={addDirection}>Добавить направление</button><span>Направлений: {input.names.length} из {MAX_BUDGET_DIRECTIONS}. У последнего направления удаление недоступно.</span></div><p className="fine-print">Все оценки учебные. Исходный ущерб уже учитывает вероятность успеха: повторно умножать его на вероятность нельзя. Обязательные минимумы округляются вверх до шага. Разрешено оставить часть бюджета неизрасходованной.</p></section>
    {(error || fileError) && <p className="error" role="alert">{error || fileError}</p>}
    {!visible && !error && <p className="loading" role="status">Формируем планы и решаем полную матрицу…</p>}
    {visible && <>
      <section className={`decision-summary ${visible.fixed.plan.worst < Math.max(...input.initial) ? 'improved' : 'unchanged'}`} aria-label="Вывод по выбранному плану">
        <div><span className="eyebrow">Решение для разовой закупки</span><h2>{visible.fixed.plan.worst < Math.max(...input.initial) ? 'Вложения снижают худшие потери' : 'На этой сетке худшие потери не снижаются'}</h2><p>Распределите средства: {input.names.map((t, i) => `${t} — ${f(visible.fixed.plan.investments[i])}`).join('; ')} тыс. руб.</p><p>Худший ожидаемый ущерб: <b>{f(Math.max(...input.initial))} → {f(visible.fixed.plan.worst)} тыс. руб.</b> Снижение — {f(Math.max(...input.initial) - visible.fixed.plan.worst)} тыс. руб.</p></div>
        <span className={`residual-status ${visible.fixed.plan.worst > 0 ? 'remaining' : 'zero'}`}>{visible.fixed.plan.worst > 0 ? 'Остаточные потери сохраняются' : 'Нулевой ущерб только в этой модели'}</span>
      </section>
      <div className="metrics"><Metric accent label="Максимальный остаточный ущерб" value={f(visible.fixed.plan.worst)} note="тыс. руб. за эпизод при фиксированной закупке" /><Metric label="Стоимость выбранного плана" value={f(visible.fixed.plan.cost)} note="тыс. руб.; второй критерий при равном ущербе" /><Metric label="Остаток бюджета" value={f(input.budget - visible.fixed.plan.cost)} note="тыс. руб., доступных для других задач" /><Metric label="Размер полной матрицы" value={`${visible.plans.length} × ${input.names.length}`} note="все допустимые планы × направления" /></div>
      <LossComparison labels={input.names} before={input.initial} after={visible.fixed.plan.loss} />
      <div className="content-grid"><section className="panel"><span className="eyebrow">Рекомендуемый фиксированный план</span><h2>Распределение средств</h2><div className="allocation-list">{input.names.map((t, i) => <div key={t}><span>{t}</span><div className="allocation-track"><i style={{ width: `${input.budget ? visible.fixed.plan.investments[i] / input.budget * 100 : 0}%` }} /></div><b>{f(visible.fixed.plan.investments[i])}</b><small>ущерб: {f(visible.fixed.plan.loss[i])}</small></div>)}</div><p className="interpretation">Выбран один целый план для закупки. При равном максимуме ущерба выбирается меньшая стоимость. Равноценных по двум критериям планов: {visible.fixed.tied}. Нулевые дополнительные вложения сохраняют базовую защиту.</p></section><aside className="panel"><span className="eyebrow">Теория матричной игры</span><h2>Закупка и смешанная стратегия</h2><dl className="compact-facts"><div><dt>Нижняя чистая цена</dt><dd>{f(visible.mixed.pureLower)}</dd></div><div><dt>Верхняя чистая цена</dt><dd>{f(visible.mixed.pureUpper)}</dd></div><div><dt>Смешанная цена</dt><dd>{f(visible.mixed.value)}</dd></div><div><dt>Седловых точек</dt><dd>{visible.mixed.saddlePoints.length}</dd></div></dl><p>Смешанная цена относится к скрытому случайному выбору целого плана. В разовой закупке используется фиксированный минимакс. Даже если цены совпадают, это разные критерии.</p><details><summary>Ненулевые вероятности планов</summary>{visible.mixed.defender.map((p, i) => p > 1e-7 ? <p key={i}>План {i + 1}: {pct(p)} · ({visible.plans[i].investments.map((v) => f(v)).join(' / ')})</p> : null)}</details><Certificate solution={visible.mixed} /></aside></div>

      <section className="panel"><div className="panel-title"><div><h2>Влияние бюджета на рекомендацию</h2><p>Сравнение текущего бюджета с уменьшением и увеличением на 20 %. Эффективность, шаг и обязательные минимумы сохраняются.</p></div><button className="button" onClick={() => {
        const budgets = [...new Set([Number((input.budget * 0.8).toFixed(4)), input.budget, Number((input.budget * 1.2).toFixed(4))])];
        setComparison(budgets.map((budget) => { try { const plans = generatePlans({ ...input, budget }); return { budget, plans: plans.length, plan: chooseFixedPlan(plans).plan }; } catch (e) { return { budget, error: e instanceof Error ? e.message : 'Ошибка расчёта' }; } }));
      }}>Сравнить три бюджета</button></div>{comparison && <><BudgetChart rows={comparison} /><div className="table-scroll"><table className="data-table"><thead><tr><th>Бюджет</th><th>Планов</th><th>Вложения по направлениям</th><th>Стоимость</th><th>Остаток</th><th>Макс. ущерб или ограничение</th></tr></thead><tbody>{comparison.map((r) => <tr key={r.budget}><td>{f(r.budget)}</td><td>{r.plans ?? '—'}</td><td>{r.plan ? r.plan.investments.map((v, i) => `${input.names[i]}: ${f(v)}`).join('; ') : '—'}</td><td>{r.plan ? f(r.plan.cost) : '—'}</td><td>{r.plan ? f(r.budget - r.plan.cost) : '—'}</td><td>{r.plan ? f(r.plan.worst) : r.error}</td></tr>)}</tbody></table></div></>}</section>
      <details className="matrix-details"><summary>Полная матрица и экспорт CSV</summary>      <section className="panel"><div className="panel-title"><div><span className="eyebrow">Полная платёжная матрица</span><h2>Планы и остаточные потери</h2></div><span className="unit">сортировка: ущерб, затем стоимость</span></div><p className="fine-print">Порядок вложений: {input.names.join(" / ")}</p><div className="table-scroll"><table className="data-table"><thead><tr><th>План</th><th>Вложения по порядку направлений</th><th>Стоимость</th>{input.names.map((t) => <th key={t}>{t}</th>)}<th>Максимум</th></tr></thead><tbody>{ordered.slice(page * 20, page * 20 + 20).map((p) => <tr key={p.index} className={p.index === visible.fixed.index ? 'recommended' : ''}><th>{p.index + 1}{p.index === visible.fixed.index ? ' · выбран' : ''}</th><td>{p.investments.map((v) => f(v)).join(' / ')}</td><td>{f(p.cost)}</td>{p.loss.map((v, j) => <td key={j}>{f(v)}</td>)}<td>{f(p.worst)}</td></tr>)}</tbody></table></div><div className="table-pagination"><span>Страница {page + 1} из {Math.ceil(ordered.length / 20)} · {ordered.length} планов</span><div className="button-group"><button className="button" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Назад</button><button className="button" disabled={(page + 1) * 20 >= ordered.length} onClick={() => setPage((p) => p + 1)}>Далее</button><button className="button" onClick={exportMatrix}>Вся матрица CSV</button></div></div></section></details>
    </>}
  </div>;
}
