import { APP_VERSION } from './version';
import { useEffect, useMemo, useRef, useState } from 'react';
import { asymmetricProbabilities, attackDistribution, defaultProbabilities, defenseNames, lossFromProbabilities, makeRound, solveLossMatrix, threatNames, type BotMode, type LossSolution, type Round } from './security';
import { createSeededRandom, sampleDistribution, secureRandom } from './random';
import { runExperiments, type ExperimentRow } from './experiments';
import { Certificate, Metric, Mix, NumberField, download, downloadReport, f, pct, readJson } from './ui';

export default function SecurityView() {
  const [impacts, setImpacts] = useState([200, 200, 200]);
  const [probabilities, setProbabilities] = useState(() => structuredClone(defaultProbabilities));
  const [source, setSource] = useState('Условные экспертные оценки демонстрационного стенда');
  const [storedSolution, setSolution] = useState<LossSolution | null>(null);
  const [solutionInput, setSolutionInput] = useState<{ impacts: number[]; probabilities: number[][] } | null>(null);
  const [error, setError] = useState('');
  const [fileError, setFileError] = useState('');
  const [tab, setTab] = useState<'model' | 'play' | 'experiments'>('model');
  const [history, setHistory] = useState<Round[]>([]);
  const [bot, setBot] = useState<BotMode>('adaptive');
  const [revealed, setRevealed] = useState(false);
  const [pendingAttack, setPendingAttack] = useState<number | null>(null);
  const [rounds, setRounds] = useState(2000);
  const [seed, setSeed] = useState(42);
  const [experiments, setExperiments] = useState<ExperimentRow[] | null>(null);
  const [experimentMeta, setExperimentMeta] = useState<{ rounds: number; seed: number } | null>(null);
  const [sensitivity, setSensitivity] = useState<{ factor: number; impact: number; value: number; fixed: number; defender: number[] }[] | null>(null);
  const [sensitivityBusy, setSensitivityBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const input = useMemo(() => ({ impacts, probabilities }), [impacts, probabilities]);
  const solution = solutionInput === input ? storedSolution : null;
  const latestInput = useRef(input);
  latestInput.current = input;
  useEffect(() => {
    let active = true;
    setSolution(null); setHistory([]); setRevealed(false); setPendingAttack(null); setExperiments(null); setSensitivity(null); setSensitivityBusy(false); setError('');
    try {
      const loss = lossFromProbabilities(impacts, probabilities);
      solveLossMatrix(loss).then((s) => { if (active) { setSolution(s); setSolutionInput(input); } }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Ошибка расчёта'); });
    } catch (e) { setError(e instanceof Error ? e.message : 'Ошибка данных'); }
    return () => { active = false; };
  }, [input, impacts, probabilities]);

  function preset(asymmetric: boolean) {
    setImpacts(asymmetric ? [300, 180, 400] : [200, 200, 200]);
    setProbabilities(structuredClone(asymmetric ? asymmetricProbabilities : defaultProbabilities));
    setSource(asymmetric ? 'Условный асимметричный сценарий для проверки устойчивости' : 'Условные экспертные оценки демонстрационного стенда');
    setFileError('');
  }
  function data() {
    return { schema: 'matrixgames-operational-v1', version: APP_VERSION, input, source, horizon: 'Один независимый эпизод; одна атака; состояние сбрасывается между эпизодами', assumptions: ['Дополнительный ресурс обнаружения и реагирования; базовая защита постоянна', 'Атакующий не наблюдает текущий ход; может знать распределение', 'Нулевая сумма — учебная модель ущерба, не реальные предпочтения атакующего'], solution, history, experiments, experimentMeta, sensitivity };
  }
  async function importFile(file?: File) {
    if (!file) return;
    try {
      const raw = await readJson(file) as { schema?: unknown; input?: { impacts?: unknown; probabilities?: unknown }; source?: unknown };
      if (raw.schema !== 'matrixgames-operational-v1' || !Array.isArray(raw.input?.impacts) || raw.input.impacts.length !== 3 || !Array.isArray(raw.input.probabilities) || raw.input.probabilities.length !== 3 || !raw.input.probabilities.every((r) => Array.isArray(r) && r.length === 3)) throw new Error('Нужен сценарий matrixgames-operational-v1 размером 3 × 3.');
      const i = raw.input as { impacts: number[]; probabilities: number[][] };
      lossFromProbabilities(i.impacts, i.probabilities);
      setImpacts(i.impacts); setProbabilities(i.probabilities); setSource(typeof raw.source === 'string' ? raw.source.slice(0, 500) : 'Импортированные учебные данные'); setFileError('');
    } catch (e) { setFileError(e instanceof Error ? e.message : 'Не удалось прочитать файл.'); }
  }
  function commitAttack() {
    if (!solution) return;
    const weights = attackDistribution(solution.loss, solution.attacker, history, bot);
    setPendingAttack(sampleDistribution(weights, secureRandom)); setRevealed(false);
  }
  function play(defense: number) {
    if (!solution || pendingAttack === null) return;
    setHistory((h) => [...h, makeRound(h, defense, pendingAttack, solution.loss, probabilities, impacts, secureRandom())]);
    setPendingAttack(null); setRevealed(true);
    setTimeout(() => resultRef.current?.focus(), 0);
  }
  function report() {
    if (!solution) return;
    downloadReport('Игра защиты веб-приложения', [
      { title: 'Постановка и происхождение оценок', text: `${source}. Все числа — учебные оценки. Актив: веб-приложение с базовой защитой. Стратегия защитника: усиление обнаружения и реагирования на один эпизод. Одна атака, одновременные скрытые ходы, сброс состояния между эпизодами. Модель не выполняет реальные атаки.` },
      { title: 'Последствия и вероятности', headers: ['Угроза', 'Последствия, тыс. руб.', ...defenseNames.map((x) => `P: ${x}`)], rows: threatNames.map((x, j) => [x, impacts[j], ...probabilities.map((row) => row[j])]) },
      { title: 'Матрица ожидаемого ущерба L = P × D', headers: ['Режим', ...threatNames], rows: solution.loss.map((row, i) => [defenseNames[i], ...row]) },
      { title: 'Результаты', text: `Фиксированный минимакс: ${f(solution.pureUpper)}. Смешанная цена: ${f(solution.value)}. Нижняя и верхняя проверенные границы: ${f(solution.lower, 8)}; ${f(solution.upper, 8)}. Разрыв: ${solution.raw.certificate.gap.toExponential(2)}. Значение относится к математическому ожиданию, не к гарантии отдельного исхода.` },
      { title: 'Смешанные стратегии', headers: ['Сторона', 'Стратегия', 'Вероятность'], rows: [...defenseNames.map((x, i) => ['Защитник', x, pct(solution.defender[i])]), ...threatNames.map((x, i) => ['Атакующий', x, pct(solution.attacker[i])])] },
      ...(history.length ? [{ title: 'Сыгранная серия', text: `Раундов: ${history.length}. Среднее ожидание выбранных ячеек: ${f(average('expected'))}; средний разыгранный ущерб: ${f(average('realized'))} тыс. руб. Конечная серия содержит случайные отклонения и не измеряет эффективность реальной защиты.` }] : []),
      ...(experiments && experimentMeta ? [{ title: 'Воспроизводимый эксперимент', text: `Раундов на политику: ${experimentMeta.rounds}; seed: ${experimentMeta.seed}. Значения средние за эпизод.`, headers: ['Политика', 'Точный худший случай', 'Равновесный бот', 'Адаптивный бот', 'Разыгранный ущерб'], rows: experiments.map((r) => [r.policy, f(r.expectedWorst), f(r.equilibriumMean), f(r.adaptiveMean), f(r.realizedMean)]) }] : []),
      ...(sensitivity ? [{ title: 'Чувствительность к последствиям DDoS', headers: ['Множитель', 'Последствия', 'Смешанная цена', 'Фиксированный режим'], rows: sensitivity.map((r) => [r.factor, f(r.impact), f(r.value), f(r.fixed)]) }] : []),
      { title: 'Ограничения', text: 'Учебная нулевая сумма не учитывает затраты и личные цели атакующего. Если текущий режим наблюдаем до атаки, смешанная гарантия не действует: требуется другая последовательность ходов. Вероятность успешной атаки при выбранном сценарии и вероятность выбора сценария — разные величины.' },
    ]);
  }
  const last = history.at(-1);
  const average = (key: 'expected' | 'realized') => history.length ? history.reduce((s, r) => s + r[key], 0) / history.length : 0;
  return <div className="workspace">
    <div className="page-heading"><div><span className="eyebrow">Теория игр в информационной безопасности</span><h1>Защитник против атакующего</h1><p>Выберите, куда направить дополнительный ресурс обнаружения и реагирования.</p></div><span className="model-badge">Учебная модель · 3 × 3</span></div>
    <div className="toolbar"><div className="segmented" aria-label="Раздел киберигры">{(['model', 'play', 'experiments'] as const).map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t === 'model' ? 'Модель и решение' : t === 'play' ? 'Сыграть раунд' : 'Эксперименты'}</button>)}</div><div className="button-group"><button className="button" onClick={() => fileInput.current?.click()}>Открыть JSON</button><button className="button" disabled={!solution} onClick={() => download('MatrixGames-сценарий.json', JSON.stringify(data(), null, 2))}>Сохранить JSON</button><button className="button primary" disabled={!solution} onClick={report}>Отчёт Word</button></div><input hidden ref={fileInput} type="file" accept=".json,application/json" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ''; }} /></div>
    {fileError && <p className="error" role="alert">{fileError}</p>}{error && <p className="error" role="alert">{error}</p>}
    {tab === 'model' && <>
      <div className="model-intro"><div><b>Одна смена. Один приоритет. Один тип атаки.</b><p>Базовые меры защиты работают постоянно. Ограничен только дополнительный ресурс специалистов. Текущий режим скрыт от атакующего; правила и вероятности могут быть известны.</p></div><div className="button-group"><button className="button" onClick={() => preset(false)}>Базовый пример</button><button className="button" onClick={() => preset(true)}>Асимметричный пример</button></div></div>
      <div className="content-grid"><section className="panel"><div className="panel-title"><div><span className="eyebrow">Исходные данные</span><h2>Откуда берётся ущерб</h2></div></div><p>Каждая ячейка Lᵢⱼ = Pᵢⱼ × Dⱼ. P — условная вероятность успешной атаки при выбранном режиме; D — последствия успешной атаки, тыс. руб.</p><div className="three-fields">{threatNames.map((name, j) => <NumberField key={name} label={`D: ${name}`} value={impacts[j]} max={1e9} onChange={(v) => setImpacts((a) => a.map((n, k) => k === j ? v : n))} />)}</div>
      <div className="table-scroll"><table className="data-table probability-table"><caption>Условная вероятность успеха Pᵢⱼ, от 0 до 1</caption><thead><tr><th>Режим защиты</th>{threatNames.map((x) => <th key={x}>{x}</th>)}</tr></thead><tbody>{probabilities.map((row, i) => <tr key={defenseNames[i]}><th>{defenseNames[i]}</th>{row.map((v, j) => <td key={j}><input aria-label={`Вероятность: ${defenseNames[i]}, ${threatNames[j]}`} type="number" min="0" max="1" step="0.01" value={Number.isFinite(v) ? v : ''} onChange={(e) => { const n = e.target.valueAsNumber; setProbabilities((a) => a.map((r, k) => k === i ? r.map((p, l) => l === j ? n : p) : r)); }} /></td>)}</tr>)}</tbody></table></div><label className="text-field"><span>Происхождение оценок</span><input value={source} maxLength={500} onChange={(e) => setSource(e.target.value)} /></label><p className="fine-print">Данные примеров синтетические. Для реального объекта нужны измерения, экспертное обоснование и анализ неопределённости. Вероятности в строке не обязаны давать 1: это разные условные события.</p></section>
      <aside className="panel model-rules"><span className="eyebrow">Правила модели</span><h2>Что именно выбирают стороны</h2><dl><div><dt>Защитник</dt><dd>Минимизирует ожидаемый ущерб веб-приложению.</dd></div><div><dt>Атакующий</dt><dd>Максимизирует этот же ущерб; одна атака за эпизод.</dd></div><div><dt>Порядок ходов</dt><dd>Выбор независимо и скрытно. После раунда оба хода раскрываются.</dd></div><div><dt>Граница применимости</dt><dd>Нет накопления компрометации, цепочек атак и стоимости переключения.</dd></div></dl></aside></div>
      {solution && <><div className="metrics"><Metric accent label="Цена смешанной игры" value={f(solution.value)} note="тыс. руб. ожидаемого ущерба / эпизод" /><Metric label="Лучший фиксированный режим" value={f(solution.pureUpper)} note="минимум максимума по строкам" /><Metric label="Нижняя чистая цена" value={f(solution.pureLower)} note="максимум минимума по столбцам" /><Metric label="Седловые точки" value={String(solution.saddlePoints.length)} note={solution.saddlePoints.length ? 'есть равновесие в чистых стратегиях' : 'чистого седлового решения нет'} /></div>
      <div className="content-grid"><section className="panel"><div className="panel-title"><div><span className="eyebrow">Матрица потерь L</span><h2>Результат каждого сочетания</h2></div><span className="unit">тыс. руб. / эпизод</span></div><div className="table-scroll"><table className="data-table loss-table"><thead><tr><th>Защитник / атакующий</th>{threatNames.map((x) => <th key={x}>{x}</th>)}<th>Худший случай</th></tr></thead><tbody>{solution.loss.map((row, i) => <tr key={i}><th>{defenseNames[i]}</th>{row.map((v, j) => <td key={j} className={solution.saddlePoints.some(([r, c]) => r === i && c === j) ? 'saddle' : ''} style={{ backgroundColor: `rgba(49,95,189,${0.04 + 0.14 * v / Math.max(1, ...solution.loss.flat())})` }}>{f(v)}</td>)}<td className="worst">{f(solution.rowWorst[i])}</td></tr>)}</tbody></table></div><p className="interpretation">Вероятности ниже относятся к выбору <b>целого режима на эпизод</b>. Это не доли закупки и не вероятность успеха атаки. Гарантия действует в математическом ожидании при скрытом текущем ходе.</p><Certificate solution={solution} /></section><aside className="panel"><Mix title="Оптимальная стратегия защитника" labels={defenseNames} values={solution.defender} /><Mix title="Оптимальная стратегия атакующего" labels={threatNames} values={solution.attacker} tone="red" /></aside></div></>}
    </>}
    {tab === 'play' && solution && <>
      <div className="model-intro"><div><b>Игра на основе текущей матрицы</b><p>Сначала бот фиксирует скрытую атаку. Затем вы выбираете защиту. Исход успеха разыгрывается отдельно по Pᵢⱼ: реальные потери в модели равны 0 или Dⱼ.</p></div><label className="select-field">Стратегия бота<select value={bot} disabled={pendingAttack !== null} onChange={(e) => { setBot(e.target.value as BotMode); setHistory([]); setRevealed(false); }}><option value="adaptive">Ответ на прошлые ходы</option><option value="equilibrium">Равновесная смесь</option></select></label></div>
      <div className="game-board"><div className="game-opponent"><span className="eyebrow">Атакующий</span><h2>{pendingAttack !== null ? 'Атака зафиксирована' : 'Готов к следующему эпизоду'}</h2><p>{bot === 'adaptive' ? 'Бот выбирает лучший ответ на частоты ваших прошлых режимов. Текущий ход ему недоступен.' : 'Бот независимо выбирает атаку по оптимальному распределению. Против него разные режимы могут иметь одинаковое ожидание.'}</p><button className="button primary" disabled={pendingAttack !== null} onClick={commitAttack}>{history.length ? 'Начать следующий раунд' : 'Начать раунд'}</button></div><div className="game-defense"><span className="eyebrow">Ваш ход · защитник</span><h2>Выберите приоритет</h2><div className="defense-options">{defenseNames.map((x, i) => <button key={x} disabled={pendingAttack === null} onClick={() => play(i)}><b>{x}</b><span>{i === 0 ? 'Проверка подозрительных запросов и реагирование' : i === 1 ? 'Анализ входов и реагирование на аномалии' : 'Анализ нагрузки и реагирование на отказ'}</span></button>)}</div><button className="button" disabled={pendingAttack === null} onClick={() => play(sampleDistribution(solution.defender, secureRandom))}>Доверить ход оптимальной смеси</button></div></div>
      {revealed && last && <div className={`round-result ${last.success ? 'attack-succeeded' : 'attack-blocked'}`} role="status" tabIndex={-1} ref={resultRef}><div><span>Раунд {last.number}</span><h3>{defenseNames[last.defense]} × {threatNames[last.attack]}</h3><p>Вероятность успеха: {pct(probabilities[last.defense][last.attack])}. {last.success ? 'Атака успешна в модели.' : 'Атака неуспешна в модели.'}</p></div><div><small>Ожидание в этой ячейке</small><strong>{f(last.expected)}</strong></div><div><small>Разыгранный ущерб</small><strong>{f(last.realized)}</strong></div></div>}
      <div className="metrics"><Metric label="Сыграно раундов" value={String(history.length)} note="новая матрица начинает новую серию" /><Metric label="Среднее по ячейкам" value={f(average('expected'))} note="ожидаемый ущерб выбранных сочетаний" /><Metric label="Средний разыгранный ущерб" value={f(average('realized'))} note="зависит от случайных успехов атак" /><Metric accent label="Теоретическая цена" value={f(solution.value)} note="ожидание при оптимальных стратегиях" /></div>
      {history.length > 0 && <section className="panel"><div className="panel-title"><h2>История эпизодов</h2><button className="button" onClick={() => { setHistory([]); setPendingAttack(null); setRevealed(false); }}>Начать новую серию</button></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Раунд</th><th>Защита</th><th>Атака</th><th>Ожидание</th><th>Исход</th><th>Ущерб</th></tr></thead><tbody>{history.slice(-30).reverse().map((r) => <tr key={r.number}><td>{r.number}</td><td>{defenseNames[r.defense]}</td><td>{threatNames[r.attack]}</td><td>{f(r.expected)}</td><td>{r.success ? 'Успех атаки' : 'Неуспех'}</td><td>{f(r.realized)}</td></tr>)}</tbody></table></div><p className="fine-print">Показаны последние 30 раундов; JSON сохраняет всю серию. Случайность ручной игры — crypto.getRandomValues; воспроизводимый seed используется только в экспериментах.</p></section>}
    </>}
    {tab === 'experiments' && solution && <><section className="panel"><span className="eyebrow">Воспроизводимый эксперимент</span><h2>Постоянный режим или смешанная стратегия</h2><p>Сравните политики против равновесного бота и бота, отвечающего на прошлые ходы. Детерминированный генератор LCG позволяет повторить опыт с тем же seed. Теоретический худший случай рассчитывается точно, симуляция иллюстрирует его.</p><div className="experiment-controls"><NumberField label="Раундов на политику" value={rounds} min={10} max={10000} step={1} onChange={setRounds} /><NumberField label="Seed" value={seed} min={0} max={4294967295} step={1} onChange={setSeed} /><button className="button primary" onClick={() => { try { createSeededRandom(seed); setExperiments(runExperiments(solution, probabilities, impacts, rounds, seed)); setExperimentMeta({ rounds, seed }); setFileError(''); } catch (e) { setFileError(e instanceof Error ? e.message : 'Ошибка эксперимента'); } }}>Провести эксперимент</button></div>
      {experiments && <><p className="experiment-caption">Проведено: {experimentMeta?.rounds} раундов на политику, seed {experimentMeta?.seed}. Единица: тыс. руб. за эпизод.</p><div className="table-scroll"><table className="data-table"><thead><tr><th>Политика защитника</th><th>Точный худший случай</th><th>Против равновесного бота: среднее L</th><th>Против адаптивного бота: среднее L</th><th>Разыгранный ущерб, адаптивный бот</th></tr></thead><tbody>{experiments.map((r) => <tr key={r.policy}><th>{r.policy}</th><td>{f(r.expectedWorst)}</td><td>{f(r.equilibriumMean)}</td><td>{f(r.adaptiveMean)}</td><td>{f(r.realizedMean)}</td></tr>)}</tbody></table></div><p className="fine-print">Средние значения конечной серии могут отклоняться от ожидания. Против равновесного бота чистые политики иногда дают ту же цену: поэтому преимущество смеси оценивается по худшему ответу противника. Серия не доказывает эффективность реальной защиты.</p></>}
      </section><section className="panel sensitivity"><h2>Чувствительность к последствиям DDoS</h2><p>Изменяем только D для DDoS на −20 % и +20 %. Условные вероятности и остальные последствия сохраняются. Для каждого варианта заново решается игра.</p><div className="button-group"><button className="button primary" disabled={sensitivityBusy || impacts[2] * 1.2 > 1e9} onClick={() => {
        const snapshot = input; setSensitivityBusy(true);
        void Promise.all([0.8, 1, 1.2].map(async (factor) => { const changed = impacts.map((d, j) => j === 2 ? d * factor : d); const s = await solveLossMatrix(lossFromProbabilities(changed, probabilities)); return { factor, impact: changed[2], value: s.value, fixed: s.pureUpper, defender: s.defender }; }))
          .then((rows) => { if (latestInput.current === snapshot) { setSensitivity(rows); setFileError(''); } })
          .catch((e: unknown) => { if (latestInput.current === snapshot) setFileError(e instanceof Error ? e.message : 'Ошибка анализа чувствительности'); })
          .finally(() => { if (latestInput.current === snapshot) setSensitivityBusy(false); });
      }}>{sensitivityBusy ? 'Рассчитываем…' : 'Рассчитать чувствительность'}</button><button className="button" onClick={() => { preset(true); setTab('model'); }}>Асимметричный пример</button></div>{sensitivity && <div className="table-scroll sensitivity-results"><table className="data-table"><thead><tr><th>Множитель DDoS</th><th>Последствия DDoS</th><th>Смешанная цена</th><th>Фиксированный минимакс</th><th>Стратегия защитника по порядку режимов</th></tr></thead><tbody>{sensitivity.map((r) => <tr key={r.factor}><td>{r.factor}</td><td>{f(r.impact)}</td><td>{f(r.value)}</td><td>{f(r.fixed)}</td><td>{r.defender.map(pct).join(' / ')}</td></tr>)}</tbody></table></div>}<p className="fine-print">Это анализ одного параметра, а не доверительный интервал и не доказательство устойчивости ко всем ошибкам данных.</p></section></>}
    {!solution && !error && <p role="status" className="loading">Рассчитываем две двойственные задачи…</p>}
  </div>;
}
