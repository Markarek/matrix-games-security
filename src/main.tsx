import { APP_VERSION } from './version';
import { APP_NAME, APP_SUBTITLE } from './branding';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import ClassicApp from './ClassicApp';
import SecurityView from './SecurityView';
import BudgetView from './BudgetView';
import GuideView from './GuideView';
import './style.css';
import './security.css';

function App() {
  const [view, setView] = useState('budget');
  return <div className="shell"><header className="topbar"><div className="product-mark"><span>∑</span><div><b>{APP_NAME}</b><small>{APP_SUBTITLE}</small></div></div><nav aria-label="Режимы программы">{[['budget', 'Бюджет защиты'], ['security', 'Киберигра'], ['classic', 'Общий решатель'], ['guide', 'Для защиты']].map(([id, title]) => <button key={id} aria-pressed={view === id} onClick={() => setView(id)}>{title}</button>)}</nav><span className="version">{APP_VERSION}</span></header><div hidden={view !== 'security'}><SecurityView /></div><div hidden={view !== 'budget'}><BudgetView /></div><div hidden={view !== 'classic'}><div className="legacy-note"><b>Исходный командный решатель.</b> Команда 1 максимизирует выигрыш, команда 2 минимизирует. Внутри команды допускается координированный выбор совместного профиля стратегий. Парные взаимодействия суммируются; общие бюджетные ограничения здесь не моделируются.</div><ClassicApp /></div><div hidden={view !== 'guide'}><GuideView /></div><footer className="app-footer"><span>Учебная система поддержки решений · матричные игры и ИБ</span><span>Синтетические данные · расчёты выполняются на устройстве</span></footer></div>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
