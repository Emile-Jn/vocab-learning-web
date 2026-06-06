import React, { useState, useEffect } from 'react';
import { useAppData } from '../context/AppDataContext';
import { Download } from 'lucide-react';

const formatDate = (isoStr) => {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr; // Fallback
  
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const pad = (num) => num.toString().padStart(2, '0');
  
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()} at ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

export default function LogsView() {
  const { logs, words } = useAppData();
  const [selectedLanguage, setSelectedLanguage] = useState(null);

  // Filter active languages or languages that have logs
  const activeOrWithLogs = Object.keys(logs).filter(lang => 
    (logs[lang] && logs[lang].length > 0) || (words[lang] && words[lang].length > 0)
  );

  // Set default language selection
  useEffect(() => {
    if (activeOrWithLogs.length > 0) {
      if (!selectedLanguage || !activeOrWithLogs.includes(selectedLanguage)) {
        // Default to first active language with logs, or just sorted first
        setSelectedLanguage(activeOrWithLogs.sort()[0]);
      }
    } else {
      setSelectedLanguage(null);
    }
  }, [logs, words, selectedLanguage]);

  // Exports
  const handleExportJSON = () => {
    const langLogs = logs[selectedLanguage] || [];
    if (langLogs.length === 0) return;

    const blob = new Blob([JSON.stringify(langLogs, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${selectedLanguage}_logs.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCSV = () => {
    const langLogs = logs[selectedLanguage] || [];
    if (langLogs.length === 0) return;

    let csvString = "wordID,dateTime,wasCorrect\n";
    langLogs.forEach(log => {
      csvString += `${log.wordID},${log.dateTime},${log.wasCorrect}\n`;
    });

    const blob = new Blob([csvString], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${selectedLanguage}_logs.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const hasAnyLogs = Object.values(logs).some(arr => arr && arr.length > 0);

  if (!hasAnyLogs) {
    return (
      <div className="tab-container logs-tab">
        <div className="logs-empty-state glass">
          <p>No logs available yet, start to play to see some logs!</p>
        </div>
      </div>
    );
  }

  const activeLogsList = logs[selectedLanguage] || [];
  const reversedLogs = [...activeLogsList].reverse();
  const langWords = words[selectedLanguage] || [];

  return (
    <div className="tab-container logs-tab">
      <div className="logs-content">
        {/* SEGMENTED PICKER / TITLE */}
        {activeOrWithLogs.length === 1 ? (
          <h2 className="logs-lang-title">{selectedLanguage}</h2>
        ) : (
          <div className="segmented-control">
            {activeOrWithLogs.sort().map((lang) => (
              <button
                key={lang}
                className={`segmented-item ${selectedLanguage === lang ? 'active' : ''}`}
                onClick={() => setSelectedLanguage(lang)}
              >
                {lang}
              </button>
            ))}
          </div>
        )}

        {/* EXPORTS BAR */}
        <div className="actions-bar">
          <button className="btn btn-secondary" onClick={handleExportJSON} disabled={activeLogsList.length === 0}>
            <Download size={14} /> Export (JSON)
          </button>
          <button className="btn btn-secondary" onClick={handleExportCSV} disabled={activeLogsList.length === 0}>
            <Download size={14} /> Export (CSV)
          </button>
          <div className="logs-count">
            {activeLogsList.length} logs
          </div>
        </div>

        {/* LOGS LIST */}
        <div className="logs-list-scrollable">
          {reversedLogs.length === 0 ? (
            <p className="no-results">Select a log list</p>
          ) : (
            <div className="logs-table glass">
              <div className="logs-table-header">
                <div className="col-word">Word Pair</div>
                <div className="col-date">Date & Time</div>
                <div className="col-status">Was Correct</div>
              </div>
              <div className="logs-table-body">
                {reversedLogs.map((log, index) => {
                  const matchedWord = langWords.find(w => w.id === log.wordID);
                  const translationText = matchedWord 
                    ? `${matchedWord.wordA} → ${matchedWord.wordB}` 
                    : "Unknown Word";

                  return (
                    <div key={`${log.wordID}-${log.dateTime}-${index}`} className="logs-table-row">
                      <div className="col-word" title={translationText}>
                        <span className={matchedWord ? "" : "unknown-word"}>
                          {translationText}
                        </span>
                      </div>
                      <div className="col-date">{formatDate(log.dateTime)}</div>
                      <div className="col-status">
                        <span className={`status-badge ${log.wasCorrect ? 'correct' : 'incorrect'}`}>
                          {log.wasCorrect ? "true" : "false"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
