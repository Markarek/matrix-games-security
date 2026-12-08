import React, { useEffect, useRef, useState } from 'react';
import { emptyGame, exampleGame, individualOutcomes, resizeGame, solveGame, validateGame, type GameInput, type Solution } from './game';

const format = (value: number) => Number(value.toFixed(4)).toLocaleString('ru-RU', { maximumFractionDigits: 4 });
const percent = (value: number) => format(value * 100) + ' %';
const tuple = (profile: number[]) => profile.map((value) => value + 1).join(' · ');
const parseNumber = (raw: string) => raw.trim() === '' ? NaN : Number(raw.replace(',', '.'));

function TeamControls({ team, counts, onChange }: {
  team: 1 | 2; counts: number[]; onChange: (counts: number[]) => void;
}) {
  return <div className="team-card">
    <div className="team-heading"><span className="team-number">{team}</span><div><h3>Команда {team}</h3><p>{team === 1 ? 'Стремится увеличить выигрыш' : 'Стремится уменьшить выигрыш'}</p></div></div>
    <label className="control-row"><span>Количество игроков</span><select value={counts.length} onChange={(event) => onChange(Array.from({ length: Number(event.target.value) }, (_, index) => counts[index] ?? 2))}>{[1, 2, 3].map((count) => <option key={count}>{count}</option>)}</select></label>
    {counts.map((count, index) => <label className="control-row" key={index}><span>Игрок {index + 1}<small>Количество стратегий</small></span><select value={count} onChange={(event) => onChange(counts.map((current, player) => index === player ? Number(event.target.value) : current))}>{[1, 2, 3].map((number) => <option key={number}>{number}</option>)}</select></label>)}
  </div>;
}

export default function ClassicApp() {
  const [input, setInput] = useState<GameInput>(() => structuredClone(emptyGame));
  const [pair, setPair] = useState<[number, number]>([0, 0]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [solution, setSolution] = useState<Solution | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcomePage, setOutcomePage] = useState(0);
  const pendingFocus = useRef<[number, number] | null>(null);
  const valid = validateGame(input) && Object.values(drafts).every((draft) => Number.isFinite(parseNumber(draft)));

  useEffect(() => {
    if (!pendingFocus.current) return;
    const [row, column] = pendingFocus.current;
    pendingFocus.current = null;
    focusCell(row, column);
  }, [pair]);

  function focusCell(row: number, column: number) {
    const cell = document.querySelector<HTMLInputElement>(`.payoff-editor input[data-row="${row}"][data-column="${column}"]`);
    cell?.focus();
    cell?.select();
  }

  function handleCellKeyDown(event: React.KeyboardEvent<HTMLInputElement>, row: number, column: number) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const rowCount = input.teamOneStrategies[pair[0]];
    const columnCount = input.teamTwoStrategies[pair[1]];
    let nextRow = row;
    let nextColumn = column;
    let nextPair: [number, number] = pair;

    switch (event.key) {
      case 'ArrowLeft': nextColumn = Math.max(0, column - 1); break;
      case 'ArrowRight': nextColumn = Math.min(columnCount - 1, column + 1); break;
      case 'ArrowUp': nextRow = Math.max(0, row - 1); break;
      case 'ArrowDown': nextRow = Math.min(rowCount - 1, row + 1); break;
      case 'Enter': {
        const forward = !event.shiftKey;
        if (forward && column + 1 < columnCount) nextColumn++;
        else if (forward && row + 1 < rowCount) { nextRow++; nextColumn = 0; }
        else if (!forward && column > 0) nextColumn--;
        else if (!forward && row > 0) { nextRow--; nextColumn = columnCount - 1; }
        else {
          const pairColumns = input.teamTwoStrategies.length;
          const pairCount = input.teamOneStrategies.length * pairColumns;
          const nextIndex = pair[0] * pairColumns + pair[1] + (forward ? 1 : -1);
          if (nextIndex >= 0 && nextIndex < pairCount) {
            nextPair = [Math.floor(nextIndex / pairColumns), nextIndex % pairColumns];
            nextRow = forward ? 0 : input.teamOneStrategies[nextPair[0]] - 1;
            nextColumn = forward ? 0 : input.teamTwoStrategies[nextPair[1]] - 1;
          }
        }
        break;
      }
      default: return;
    }
    event.preventDefault();
    if (nextPair === pair) focusCell(nextRow, nextColumn);
    else {
      pendingFocus.current = [nextRow, nextColumn];
      setPair(nextPair);
    }
  }

  useEffect(() => {
    if (!validateGame(input)) {
      setSolution(null);
      setBusy(false);
      return;
    }
    let active = true;
    setBusy(true);
    solveGame(input).then((result) => {
      if (active) { setSolution(result); setError(''); setBusy(false); }
    }).catch((cause: unknown) => {
      if (active) { setSolution(null); setError(cause instanceof Error ? cause.message : 'Ошибка расчёта'); setBusy(false); }
    });
    return () => { active = false; };
  }, [input]);

  function changeCounts(team: 1 | 2, counts: number[]) {
    setInput((current) => resizeGame(current, team === 1 ? counts : current.teamOneStrategies, team === 2 ? counts : current.teamTwoStrategies));
    setPair(([row, column]) => [team === 1 ? Math.min(row, counts.length - 1) : row, team === 2 ? Math.min(column, counts.length - 1) : column]);
    setDrafts({});
    setOutcomePage(0);
  }

  function edit(row: number, column: number, raw: string) {
    const key = `${pair[0]}-${pair[1]}-${row}-${column}`;
    setDrafts((current) => ({ ...current, [key]: raw }));
    const value = parseNumber(raw);
    if (Number.isFinite(value)) {
      setInput((current) => {
        const next = structuredClone(current);
        next.pairPayoffs[pair[0]][pair[1]][row][column] = value;
        return next;
      });
    }
  }

  function finish(row: number, column: number) {
    const key = `${pair[0]}-${pair[1]}-${row}-${column}`;
    if (Number.isFinite(parseNumber(drafts[key] ?? ''))) {
      setDrafts((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  }

  const table = input.pairPayoffs[pair[0]][pair[1]].slice(0, input.teamOneStrategies[pair[0]]).map((row) => row.slice(0, input.teamTwoStrategies[pair[1]]));
  const activePairs = input.teamOneStrategies.map((rowCount, rowPlayer) => input.teamTwoStrategies.map((columnCount, columnPlayer) => input.pairPayoffs[rowPlayer][columnPlayer].slice(0, rowCount).map((row) => row.slice(0, columnCount))));
  const rows = input.teamOneStrategies.reduce((total, count) => total * count, 1);
  const columns = input.teamTwoStrategies.reduce((total, count) => total * count, 1);
  const outcomes = individualOutcomes(input);
  const pageSize = 25;
  const pageCount = Math.ceil(outcomes.length / pageSize);

  return <main className="app">
    <div className="classic-actions"><button className="button" onClick={() => { setInput(resizeGame(structuredClone(exampleGame), [2, 2], [2, 2])); setPair([0, 0]); setDrafts({}); setOutcomePage(0); }}>Загрузить контрольный пример</button><button className="button" onClick={() => { setInput(structuredClone(emptyGame)); setPair([0, 0]); setDrafts({}); setOutcomePage(0); }}>Очистить данные</button></div>
    <header className="masthead"><div className="brand"><span className="brand-symbol">∑</span> Теория игр / расчетная модель</div><div className="masthead-main"><div><h1>Общий решатель <em>матричных игр</em></h1><p>Настройте команды, заполните выигрыши и изучите решение.</p></div></div></header>

    <section className="section-block"><div className="section-title"><h2>Состав команд</h2><p>В каждой команде от одного до трёх игроков. У каждого игрока от одной до трёх стратегий.</p></div><div className="team-grid"><TeamControls team={1} counts={input.teamOneStrategies} onChange={(counts) => changeCounts(1, counts)} /><TeamControls team={2} counts={input.teamTwoStrategies} onChange={(counts) => changeCounts(2, counts)} /></div></section>

    <section className="section-block"><div className="section-title"><h2>Парные выигрыши</h2><p>Для каждой пары соперников укажите выигрыш команды 1 при выборе их стратегий. Выигрыш команды складывается из всех пар.</p></div><div className="editor"><nav className="pair-list" aria-label="Пары соперников"><h3>Пары соперников</h3>{activePairs.flatMap((row, rowPlayer) => row.map((values, columnPlayer) => <button key={`${rowPlayer}-${columnPlayer}`} className={`pair-button${pair[0] === rowPlayer && pair[1] === columnPlayer ? ' active' : ''}${values.some((line) => line.some((value) => !Number.isFinite(value))) ? ' needs-input' : ''}`} onClick={() => setPair([rowPlayer, columnPlayer])}><strong>{rowPlayer + 1} × {columnPlayer + 1}</strong><span>Игрок {rowPlayer + 1} команды 1<br />Игрок {columnPlayer + 1} команды 2{values.some((line) => line.some((value) => !Number.isFinite(value))) && <small> · Заполнить</small>}</span></button>))}</nav><div className="payoff-editor"><div className="editor-heading"><div><small>Выбранная пара</small><h3>Игрок {pair[0] + 1} команды 1 <em>×</em> игрок {pair[1] + 1} команды 2</h3></div><span>{table.length} × {table[0].length}</span></div><div className="table-scroll"><table className="entry-table"><thead><tr><th>Команда 1 ↓<br />Команда 2 →</th>{table[0].map((_, column) => <th key={column}>Стратегия {column + 1}</th>)}</tr></thead><tbody>{table.map((values, row) => <tr key={row}><th>Стратегия {row + 1}</th>{values.map((value, column) => { const key = `${pair[0]}-${pair[1]}-${row}-${column}`; return <td key={column}><input aria-label={`Игрок ${pair[0] + 1} команды 1 стратегия ${row + 1}, игрок ${pair[1] + 1} команды 2 стратегия ${column + 1}`} inputMode="decimal" data-row={row} data-column={column} value={drafts[key] ?? (Number.isFinite(value) ? String(value) : '')} onChange={(event) => edit(row, column, event.target.value)} onKeyDown={(event) => handleCellKeyDown(event, row, column)} onBlur={() => finish(row, column)} /></td>; })}</tr>)}</tbody></table></div><p className="editor-note">Допускаются отрицательные и дробные числа. Стрелки переходят между ячейками, Enter — к следующей, Shift+Enter — к предыдущей.</p></div></div></section>

    <section className="section-block"><div className="section-title result-title"><div><h2>Решение игры</h2><p>Строки соответствуют команде 1, столбцы — команде 2.</p></div><div className="dimension">{rows} × {columns}<small>командных стратегий</small></div></div>
      {!valid && <div className="notice">Заполните все ячейки числами.</div>}
      {valid && error && <div className="notice">{error}</div>}
      {valid && busy && <div className="notice">Вычисление…</div>}
      {valid && !busy && solution && <><div className="answer-strip"><div className="answer-main"><span>Цена игры</span><strong>{format(solution.value)}</strong></div><div><span>Нижняя цена</span><strong>{format(solution.maximin)}</strong></div><div><span>Верхняя цена</span><strong>{format(solution.minimax)}</strong></div><p>{solution.saddlePoints.length ? `Седловых точек: ${solution.saddlePoints.length}` : 'Седловой точки в чистых стратегиях нет'}</p></div><div className="results-grid"><div className="matrix-panel"><div className="panel-heading"><h3>Матрица выигрышей команды 1</h3><p>Числа в заголовках показывают стратегии игроков по порядку. Например, «1 · 2» — первая стратегия первого игрока и вторая стратегия второго.</p></div><div className="table-scroll"><table className="matrix"><thead><tr><th>Команда 1 \ 2</th>{solution.columnProfiles.map((profile, column) => <th key={column}>{tuple(profile)}</th>)}<th>Минимум</th></tr></thead><tbody>{solution.matrix.map((values, row) => <tr key={row}><th>{tuple(solution.rowProfiles[row])}</th>{values.map((value, column) => <td className={solution.saddlePoints.some(([r, c]) => r === row && c === column) ? 'saddle' : ''} key={column}>{format(value)}</td>)}<td className="edge-cell">{format(solution.rowMinima[row])}</td></tr>)}</tbody><tfoot><tr><th>Максимум</th>{solution.columnMaxima.map((value, column) => <td key={column}>{format(value)}</td>)}<td></td></tr></tfoot></table></div></div><div className="mix-panel"><h3>Оптимальные стратегии</h3>{([1, 2] as const).map((team) => <div className="mix-group" key={team}><h4>Команда {team}</h4>{(team === 1 ? solution.rowProfiles : solution.columnProfiles).map((profile, index) => { const probability = (team === 1 ? solution.rowMix : solution.columnMix)[index]; return <div className="mix-row" key={index}><span>{tuple(profile)}</span><div className="track"><i style={{ width: `${probability * 100}%` }} /></div><b>{percent(probability)}</b></div>; })}</div>)}</div></div></>}
    </section>

    <section className="section-block"><div className="section-title result-title"><div><h2>Выигрыши отдельных игроков</h2><p>Каждая строка — один полный выбор стратегий. Выигрыш игроков команды 2 равен отрицательной сумме их парных взаимодействий.</p></div><div className="dimension">{outcomes.length}<small>сочетаний</small></div></div>{!valid ? <div className="notice">Таблица появится после заполнения всех выигрышей.</div> : <><div className="table-scroll"><table className="matrix individual-table"><thead><tr><th>№</th>{input.teamOneStrategies.map((_, index) => <th key={`s1-${index}`}>К1 · Игрок {index + 1}<small>Стратегия</small></th>)}{input.teamTwoStrategies.map((_, index) => <th key={`s2-${index}`}>К2 · Игрок {index + 1}<small>Стратегия</small></th>)}{input.teamOneStrategies.map((_, index) => <th key={`p1-${index}`}>К1 · Игрок {index + 1}<small>Выигрыш</small></th>)}{input.teamTwoStrategies.map((_, index) => <th key={`p2-${index}`}>К2 · Игрок {index + 1}<small>Выигрыш</small></th>)}</tr></thead><tbody>{outcomes.slice(outcomePage * pageSize, (outcomePage + 1) * pageSize).map((outcome, index) => <tr key={index}><th>{outcomePage * pageSize + index + 1}</th>{outcome.strategies.map((strategy, player) => <td key={`s-${player}`}>{strategy + 1}</td>)}{outcome.payoffs.map((payoff, player) => <td key={`p-${player}`}>{format(payoff)}</td>)}</tr>)}</tbody></table></div><div className="pagination"><span>Страница {outcomePage + 1} из {pageCount}</span><div><button disabled={outcomePage === 0} onClick={() => setOutcomePage((page) => page - 1)}>Назад</button><button disabled={outcomePage >= pageCount - 1} onClick={() => setOutcomePage((page) => page + 1)}>Далее</button></div></div></>}</section>
  </main>;
}
