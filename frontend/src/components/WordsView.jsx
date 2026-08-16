import { useState, useEffect, useRef } from 'react';
import { useAppData } from '../context/AppDataContext';
import { Search, Edit2, Trash2, Check, X, Download, Upload } from 'lucide-react';

export default function WordsView() {
  const {
    languages,
    words,
    logs,
    newWordPair,
    removeWordPair,
    changeWordPair,
    importWordPairs,
  } = useAppData();

  const [selectedLanguage, setSelectedLanguage] = useState(null);
  
  // New word form state
  const [wordA, setWordA] = useState("");
  const [wordB, setWordB] = useState("");
  
  // Search state
  const [searchText, setSearchText] = useState("");

  // Edit word state
  const [editingWordID, setEditingWordID] = useState(null);
  const [editedWordA, setEditedWordA] = useState("");
  const [editedWordB, setEditedWordB] = useState("");

  // Refs for focusing
  const wordARef = useRef(null);
  const wordBRef = useRef(null);
  const fileInputRef = useRef(null);

  // Set default language
  useEffect(() => {
    if (languages.length > 0) {
      if (!selectedLanguage || !languages.includes(selectedLanguage)) {
        setSelectedLanguage(languages.sort()[0]);
      }
    } else {
      setSelectedLanguage(null);
    }
  }, [languages, selectedLanguage]);

  // Form submits / focuses
  const handleWordASubmit = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (wordBRef.current) wordBRef.current.focus();
    }
  };

  const handleWordBSubmit = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!selectedLanguage || !wordA.trim() || !wordB.trim()) return;

      newWordPair(selectedLanguage, wordA, wordB);
      setWordA("");
      setWordB("");
      if (wordARef.current) wordARef.current.focus();
    }
  };

  // Inline editing actions
  const startEditing = (word) => {
    setEditingWordID(word.id);
    setEditedWordA(word.wordA);
    setEditedWordB(word.wordB);
  };

  const saveChanges = (word) => {
    if (!editedWordA.trim() || !editedWordB.trim()) return;

    const updated = {
      ...word,
      wordA: editedWordA.trim(),
      wordB: editedWordB.trim()
    };
    changeWordPair(selectedLanguage, updated);
    setEditingWordID(null);
  };

  // File Import helper
  const handleImportClick = () => {
    if (confirm("Import format requirements:\nChoose a JSON file which is an array of dictionaries containing at least 'wordA' and 'wordB'. Optional fields: 'id', 'easeFactor', 'totalAttempts', 'correctCount'.\n\nClick OK to upload.")) {
      if (fileInputRef.current) fileInputRef.current.click();
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const list = JSON.parse(event.target.result);
        if (!Array.isArray(list)) {
          alert("Error: File must be a JSON array.");
          return;
        }
        importWordPairs(selectedLanguage, list);
      } catch (err) {
        alert("Error parsing JSON: " + err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = null; // Reset input
  };

  // Exports
  const handleExportJSON = () => {
    const list = words[selectedLanguage] || [];
    if (list.length === 0) return;

    // Filter properties to match Swift export format, plus FSRS memory state
    const filtered = list.map(({ id, wordA, wordB, easeFactor, totalAttempts, correctCount, stability, difficulty, retrievability, fsrsPriority, dueDays, lastReview, reps, lapses }) => ({
      id,
      wordA,
      wordB,
      easeFactor,
      totalAttempts,
      correctCount,
      stability,
      difficulty,
      retrievability,
      fsrsPriority,
      dueDays,
      lastReview,
      reps,
      lapses
    }));

    const blob = new Blob([JSON.stringify(filtered, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${selectedLanguage}_words.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Full-data backup (words + review logs) used to train personalized FSRS weights.
  const handleExportBackup = () => {
    if (!languages || languages.length === 0) return;
    const payload = {
      languages,
      words,
      logs
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vocab_backup.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportTSV = () => {
    const list = words[selectedLanguage] || [];
    if (list.length === 0) return;

    let tsvString = "id\twordA\twordB\teaseFactor\ttotalAttempts\tcorrectCount\tstability\tdifficulty\tretrievability\n";
    list.forEach(w => {
      const cleanA = w.wordA.replace(/\t/g, " ");
      const cleanB = w.wordB.replace(/\t/g, " ");
      const retr = typeof w.retrievability === "number" ? w.retrievability.toFixed(3) : "";
      tsvString += `${w.id}\t${cleanA}\t${cleanB}\t${w.easeFactor}\t${w.totalAttempts}\t${w.correctCount}\t${w.stability ?? ""}\t${w.difficulty ?? ""}\t${retr}\n`;
    });

    const blob = new Blob([tsvString], { type: "text/tab-separated-values" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${selectedLanguage}_words.tsv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Filter list
  const activeWordsList = words[selectedLanguage] || [];
  const filteredWordsList = activeWordsList.filter(w =>
    w.wordA.toLowerCase().includes(searchText.toLowerCase()) ||
    w.wordB.toLowerCase().includes(searchText.toLowerCase())
  );

  return (
    <div className="tab-container words-tab">
      {languages.length === 0 ? (
        <div className="words-empty-state glass">
          <p>There are no words yet in the app. To add words, add a language in the Play section.</p>
        </div>
      ) : (
        <div className="words-content">
          {/* SEGMENTED LANG PICKER */}
          {languages.length === 1 ? (
            <h2 className="words-lang-title">{selectedLanguage}</h2>
          ) : (
            <div className="segmented-control">
              {languages.sort().map((lang) => (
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

          {/* ADD WORD FORM */}
          <div className="add-word-form glass">
            <input
              ref={wordARef}
              type="text"
              placeholder="Enter word or expression"
              value={wordA}
              onChange={(e) => setWordA(e.target.value)}
              onKeyDown={handleWordASubmit}
            />
            <input
              ref={wordBRef}
              type="text"
              placeholder="Enter translation"
              value={wordB}
              onChange={(e) => setWordB(e.target.value)}
              onKeyDown={handleWordBSubmit}
            />
          </div>

          {/* IMPORT EXPORT BUTTONS */}
          <div className="actions-bar">
            <button className="btn btn-secondary" onClick={handleImportClick}>
              <Upload size={14} /> Import File
            </button>
            <input
              type="file"
              ref={fileInputRef}
              style={{ display: "none" }}
              accept=".json"
              onChange={handleFileChange}
            />
            <button className="btn btn-secondary" onClick={handleExportJSON} disabled={activeWordsList.length === 0}>
              <Download size={14} /> Export (JSON)
            </button>
            <button className="btn btn-secondary" onClick={handleExportTSV} disabled={activeWordsList.length === 0}>
              <Download size={14} /> Export (TSV)
            </button>
            <button className="btn btn-secondary" onClick={handleExportBackup} disabled={languages.length === 0}>
              <Download size={14} /> Export (Backup)
            </button>
            
            <div className="words-count">
              {activeWordsList.length} words
            </div>
          </div>

          {/* SEARCH & LIST */}
          <div className="search-container">
            <div className="search-input-wrapper">
              <Search size={16} className="search-icon" />
              <input
                type="text"
                placeholder="Search words..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
          </div>

          <div className="words-list-scrollable">
            {filteredWordsList.length === 0 ? (
              <p className="no-results">No words found.</p>
            ) : (
              <div className="words-list">
                {filteredWordsList.map((word) => (
                  <div key={word.id} className="word-list-row glass">
                    {editingWordID === word.id ? (
                      /* EDIT MODE */
                      <div className="word-edit-inputs">
                        <input
                          type="text"
                          value={editedWordA}
                          onChange={(e) => setEditedWordA(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') saveChanges(word); }}
                          autoFocus
                        />
                        <span className="arrow">→</span>
                        <input
                          type="text"
                          value={editedWordB}
                          onChange={(e) => setEditedWordB(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') saveChanges(word); }}
                        />
                      </div>
                    ) : (
                      /* DISPLAY MODE */
                      <div className="word-display-info">
                        <div className="words-translation">
                          {word.wordA} <span className="arrow">→</span> {word.wordB}
                        </div>
                        <div className="word-stats-row">
                          <span>Revised {word.totalAttempts} times</span>
                          <span className="separator">•</span>
                          <span>Correctly remembered {word.correctCount} times</span>
                        </div>
                        <div className="word-stats-row">
                          <span>Retention: {word.fsrsReviewed ? `${(word.retrievability * 100).toFixed(0)}%` : "—"}</span>
                          <span className="separator">•</span>
                          <span>Difficulty: {word.fsrsReviewed ? word.difficulty.toFixed(1) : "—"}</span>
                        </div>
                      </div>
                    )}

                    <div className="word-right-actions">
                      <div className="memory-score-tag">
                        Score: <strong>{word.memoryScore.toFixed(2)}</strong>
                      </div>

                      {editingWordID === word.id ? (
                        <>
                          <button className="btn btn-icon btn-save" onClick={() => saveChanges(word)}>
                            <Check size={16} />
                          </button>
                          <button className="btn btn-icon btn-cancel" onClick={() => setEditingWordID(null)}>
                            <X size={16} />
                          </button>
                        </>
                      ) : (
                        <button className="btn btn-icon btn-edit" onClick={() => startEditing(word)}>
                          <Edit2 size={14} />
                        </button>
                      )}

                      <button
                        className="btn btn-icon btn-trash"
                        onClick={() => {
                          if (confirm(`Delete "${word.wordA}"?`)) {
                            removeWordPair(selectedLanguage, word.id);
                          }
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
