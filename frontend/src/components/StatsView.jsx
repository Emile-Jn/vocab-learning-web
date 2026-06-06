import React from 'react';
import { useAppData, getDailyStreak, getLogsMetrics } from '../context/AppDataContext';
import { Flame } from 'lucide-react';

export function LogMetricsView({ logs }) {
  const metrics = getLogsMetrics(logs);

  return (
    <div className="metrics-box">
      <div className="metrics-section">
        <div className="metrics-title">Unique words revised:</div>
        <div className="metrics-row">
          <span>Today: <strong>{metrics.unique.today}</strong></span>
          <span>This week: <strong>{metrics.unique.week}</strong></span>
          <span>So far: <strong>{metrics.unique.total}</strong></span>
        </div>
      </div>
      <div className="metrics-section">
        <div className="metrics-title">Number of revisions:</div>
        <div className="metrics-row">
          <span>Today: <strong>{metrics.revisions.today}</strong></span>
          <span>This week: <strong>{metrics.revisions.week}</strong></span>
          <span>So far: <strong>{metrics.revisions.total}</strong></span>
        </div>
      </div>
    </div>
  );
}

export default function StatsView() {
  const { logs, words } = useAppData();

  const allLogs = Object.values(logs).flat();
  const streak = getDailyStreak(allLogs);

  return (
    <div className="stats-sidebar">
      <div className="streak-container">
        <span className="streak-label">Daily streak: </span>
        <span className={`streak-number ${streak > 0 ? 'active' : 'inactive'}`}>{streak}</span>
        <Flame className={`streak-icon ${streak > 0 ? 'active' : 'inactive'}`} size={28} />
      </div>

      <div className="stats-scrollable">
        <div className="stats-section">
          <h3>Overall</h3>
          <LogMetricsView logs={allLogs} />
        </div>

        {Object.keys(logs).map((lang) => {
          const langLogs = logs[lang] || [];
          const isActive = words[lang] !== undefined;

          // If language is active or has logs, show it
          if (isActive || langLogs.length > 0) {
            return (
              <div key={lang} className="stats-section language-section">
                <h4>
                  {lang} {!isActive && <span className="deleted-tag">(Deleted)</span>}
                </h4>
                <LogMetricsView logs={langLogs} />
              </div>
            );
          }
          return null;
        })}
      </div>
    </div>
  );
}
