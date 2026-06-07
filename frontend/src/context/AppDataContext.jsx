import React, { createContext, useContext, useState, useEffect } from 'react';
import { db } from '../utils/db';

const AppDataContext = createContext();

// UUID helper
function uuidv4() {
  return ([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g, c =>
    (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)
  );
}

// Utility: parse dates safely
const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

const startOfWeek = () => {
  const d = new Date();
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
};

// Spaced repetition helpers
export function calculateEaseFactor(allLogs, wordId) {
  const mergedLogs = Object.values(allLogs).flat();
  const filteredLogs = mergedLogs.filter(l => l.wordID === wordId);
  if (filteredLogs.length === 0) return 1.0; // default ease factor is 1.0

  // Sort descending: newest first
  filteredLogs.sort((a, b) => new Date(b.dateTime) - new Date(a.dateTime));
  const latest = filteredLogs[0];
  const secondLatest = filteredLogs[1];

  if (latest.wasCorrect) {
    let n1 = 0;
    for (const log of filteredLogs) {
      if (log.wasCorrect) n1++;
      else break;
    }

    const t2 = secondLatest
      ? (new Date(latest.dateTime) - new Date(secondLatest.dateTime)) / 1000
      : 6.0 * 60 * 60; // default: 6 hours

    // Ease = n1 * 5 hours + t2 (seconds)
    return n1 * 5 * 60 * 60 + t2;
  } else {
    const n2 = filteredLogs.filter(l => l.wasCorrect).length;
    // Ease = n2 * 30 mins + 1 hour (seconds)
    return n2 * 30 * 60 + 60 * 60;
  }
}

export function calculateMemoryScore(easeFactor, wordLogs) {
  if (!wordLogs || wordLogs.length === 0) return 0.0;
  const dates = wordLogs.map(l => new Date(l.dateTime));
  const lastRevisionDate = new Date(Math.max(...dates));
  const timeSinceLastRevision = (new Date() - lastRevisionDate) / 1000; // in seconds
  if (timeSinceLastRevision <= 0) return easeFactor / 0.1;
  return easeFactor / timeSinceLastRevision;
}

// Stats & Metrics helper functions
export function getDailyStreak(allLogs) {
  const uniqueDays = [...new Set(allLogs.map(log => {
    const d = new Date(log.dateTime);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }))];

  uniqueDays.sort((a, b) => b - a); // descending

  if (uniqueDays.length === 0) return 0;

  const todayTime = startOfToday().getTime();
  const yesterdayTime = todayTime - 24 * 60 * 60 * 1000;

  const hasLogToday = uniqueDays.includes(todayTime);
  let expectedDay = hasLogToday ? todayTime : yesterdayTime;

  let streak = 0;
  for (const dayTime of uniqueDays) {
    if (dayTime === expectedDay) {
      streak++;
      expectedDay -= 24 * 60 * 60 * 1000;
    } else if (dayTime < expectedDay) {
      break;
    }
  }
  return streak;
}

export function getLogsMetrics(logs) {
  const uniqueWordIds = new Set(logs.map(l => l.wordID)).size;
  const totalLogs = logs.length;

  const today = startOfToday();
  const week = startOfWeek();

  const logsToday = logs.filter(l => new Date(l.dateTime) >= today);
  const logsWeek = logs.filter(l => new Date(l.dateTime) >= week);

  const uniqueToday = new Set(logsToday.map(l => l.wordID)).size;
  const uniqueWeek = new Set(logsWeek.map(l => l.wordID)).size;

  return {
    unique: {
      today: uniqueToday,
      week: uniqueWeek,
      total: uniqueWordIds
    },
    revisions: {
      today: logsToday.length,
      week: logsWeek.length,
      total: totalLogs
    }
  };
}

export function AppDataProvider({ children }) {
  const [languages, setLanguages] = useState([]);
  const [hiddenLanguages, setHiddenLanguages] = useState([]);
  const [words, setWords] = useState({});
  const [logs, setLogs] = useState({});
  const [loading, setLoading] = useState(true);

  // Persistent States mapped to LocalStorage (UserDefaults analogues)
  const [selectedLanguage, setSelectedLanguageState] = useState(() => {
    return localStorage.getItem("vocab_selectedLanguage") || null;
  });
  const [soundOn, setSoundOn] = useState(() => {
    const val = localStorage.getItem("vocab_soundOn");
    return val === null ? true : val === "true";
  });
  const [wordSpacing, setWordSpacing] = useState(() => {
    const val = localStorage.getItem("vocab_wordSpacing");
    return val === null ? 3 : parseInt(val, 10);
  });
  const [listSize, setListSize] = useState(() => {
    const val = localStorage.getItem("vocab_listSize");
    const parsed = val === null ? 20 : parseInt(val, 10);
    return parsed >= 5 ? parsed : 20;
  });
  const [hintTime, setHintTime] = useState(() => {
    const val = localStorage.getItem("vocab_hintTime");
    return val === null ? 4 : parseInt(val, 10);
  });
  const [interfaceLanguage, setInterfaceLanguage] = useState(() => {
    return localStorage.getItem("vocab_interfaceLanguage") || "English";
  });

  const setSelectedLanguage = (lang) => {
    setSelectedLanguageState(lang);
    if (lang) {
      localStorage.setItem("vocab_selectedLanguage", lang);
    } else {
      localStorage.removeItem("vocab_selectedLanguage");
    }
  };

  const saveSetting = (key, val, setter) => {
    setter(val);
    localStorage.setItem(`vocab_${key}`, val.toString());
  };

  // Synchronize memory scores based on logs
  const calculateAllMemoryScores = (loadedWords, loadedLogs) => {
    const updatedWords = { ...loadedWords };
    for (const [lang, wordList] of Object.entries(loadedWords)) {
      const langLogs = loadedLogs[lang] || [];
      const logsByWordID = {};
      langLogs.forEach(log => {
        if (!logsByWordID[log.wordID]) logsByWordID[log.wordID] = [];
        logsByWordID[log.wordID].push(log);
      });

      updatedWords[lang] = wordList.map(word => {
        const wordLogs = logsByWordID[word.id] || [];
        const ease = calculateEaseFactor(loadedLogs, word.id);
        const score = calculateMemoryScore(ease, wordLogs);
        
        // Count attempts
        const totalAttempts = wordLogs.length;
        const correctCount = wordLogs.filter(l => l.wasCorrect).length;

        return {
          ...word,
          easeFactor: ease,
          memoryScore: score,
          totalAttempts,
          correctCount
        };
      });
    }
    return updatedWords;
  };

  const refreshData = async () => {
    setLoading(true);
    try {
      const data = await db.getData();
      const updatedWords = calculateAllMemoryScores(data.words, data.logs);
      setLanguages(data.languages);
      setHiddenLanguages(data.hiddenLanguages);
      setWords(updatedWords);
      setLogs(data.logs);
    } catch (e) {
      console.error("Failed to load data:", e);
    } finally {
      setLoading(false);
    }
  };

  // Initial load
  useEffect(() => {
    const initDB = async () => {
      await db.init();
      await refreshData();
    };
    initDB();
  }, []);

  // Sync memory scores periodically (e.g. on focus) to update elapsed time since last revision
  useEffect(() => {
    const interval = setInterval(() => {
      if (!loading && Object.keys(words).length > 0) {
        setWords(prevWords => {
          const nextWords = { ...prevWords };
          for (const [lang, list] of Object.entries(prevWords)) {
            nextWords[lang] = list.map(word => {
              const langLogs = logs[lang] || [];
              const wordLogs = langLogs.filter(l => l.wordID === word.id);
              return {
                ...word,
                memoryScore: calculateMemoryScore(word.easeFactor, wordLogs)
              };
            });
          }
          return nextWords;
        });
      }
    }, 15000); // every 15s

    return () => clearInterval(interval);
  }, [loading, words, logs]);

  const addNewLanguage = async (name) => {
    if (!name || name.trim() === "") return false;
    const cleanName = name.trim();
    
    // Simple SQLite table name validation analogue
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(cleanName)) {
      alert("Invalid Name: Please use only letters, numbers, and underscores, not starting with a number.");
      return false;
    }

    if (languages.includes(cleanName)) {
      alert(`The language "${cleanName}" already exists.`);
      return false;
    }

    setLoading(true);
    const res = await db.addLanguage(cleanName);
    setLanguages(res.languages);
    setHiddenLanguages(res.hiddenLanguages);
    
    // Add locally to cache
    setWords(prev => ({ ...prev, [cleanName]: prev[cleanName] || [] }));
    setLogs(prev => ({ ...prev, [cleanName]: prev[cleanName] || [] }));
    
    setLoading(false);
    return true;
  };

  const removeLanguage = async (name) => {
    setLoading(true);
    const res = await db.deleteLanguage(name);
    setLanguages(res.languages);
    setHiddenLanguages(res.hiddenLanguages);
    if (selectedLanguage === name) {
      setSelectedLanguage(null);
    }
    setLoading(false);
  };

  const recoverLanguage = async (name) => {
    setLoading(true);
    const res = await db.recoverLanguage(name);
    setLanguages(res.languages);
    setHiddenLanguages(res.hiddenLanguages);
    await refreshData(); // reload words/logs for recovered tables
  };

  const newWordPair = async (language, wordA, wordB) => {
    const wordPair = {
      id: uuidv4(),
      wordA: wordA.trim(),
      wordB: wordB.trim(),
      easeFactor: 1.0,
      totalAttempts: 0,
      correctCount: 0,
      memoryScore: 0.0
    };
    
    const updatedWords = await db.saveWord(language, wordPair);
    setWords(prev => ({
      ...prev,
      [language]: prev[language].map(w => w.id === wordPair.id ? wordPair : w).concat(
        prev[language].some(w => w.id === wordPair.id) ? [] : [wordPair]
      )
    }));
    await refreshData();
  };

  const removeWordPair = async (language, wordID) => {
    await db.deleteWord(language, wordID);
    setWords(prev => ({
      ...prev,
      [language]: prev[language].filter(w => w.id !== wordID)
    }));
    await refreshData();
  };

  const changeWordPair = async (language, wordPair) => {
    await db.saveWord(language, wordPair);
    setWords(prev => ({
      ...prev,
      [language]: prev[language].map(w => w.id === wordPair.id ? wordPair : w)
    }));
    await refreshData();
  };

  const logAction = async (language, wordPair, isCorrect) => {
    const logEntry = {
      wordID: wordPair.id,
      dateTime: new Date().toISOString(),
      wasCorrect: isCorrect
    };

    // Calculate new metrics for the word pair
    const langLogs = logs[language] || [];
    const nextLogs = [...langLogs, logEntry];
    const nextAllLogs = { ...logs, [language]: nextLogs };

    const ease = calculateEaseFactor(nextAllLogs, wordPair.id);
    const wordLogs = nextLogs.filter(l => l.wordID === wordPair.id);
    const score = calculateMemoryScore(ease, wordLogs);
    
    const updatedWordPair = {
      ...wordPair,
      easeFactor: ease,
      memoryScore: score,
      totalAttempts: wordLogs.length,
      correctCount: wordLogs.filter(l => l.wasCorrect).length
    };

    // Save log + updated word pair
    const res = await db.saveLog(language, logEntry, updatedWordPair);
    
    setLogs(prev => ({ ...prev, [language]: res.logs || nextLogs }));
    setWords(prev => ({
      ...prev,
      [language]: prev[language].map(w => w.id === wordPair.id ? updatedWordPair : w)
    }));
  };

  const importWordPairs = async (language, list) => {
    let invalidCount = 0;
    setLoading(true);
    
    const wordPairsToSave = [];

    for (const entry of list) {
      if (!entry.wordA || !entry.wordB) {
        invalidCount++;
        continue;
      }
      const wordPair = {
        id: entry.id || uuidv4(),
        wordA: entry.wordA.trim(),
        wordB: entry.wordB.trim(),
        easeFactor: entry.easeFactor || 1.0,
        totalAttempts: entry.totalAttempts || 0,
        correctCount: entry.correctCount || 0,
        memoryScore: 0.0
      };
      wordPairsToSave.push(wordPair);
    }

    if (wordPairsToSave.length > 0) {
      await db.saveWords(language, wordPairsToSave);
    }

    if (invalidCount > 0) {
      alert(`Warning: Out of ${list.length} pairs, ${invalidCount} were invalid and skipped.`);
    }

    await refreshData();
  };

  return (
    <AppDataContext.Provider value={{
      languages,
      hiddenLanguages,
      words,
      logs,
      loading,
      selectedLanguage,
      setSelectedLanguage,
      
      // Settings
      soundOn,
      setSoundOn: (val) => saveSetting("soundOn", val, setSoundOn),
      wordSpacing,
      setWordSpacing: (val) => saveSetting("wordSpacing", val, setWordSpacing),
      listSize,
      setListSize: (val) => saveSetting("listSize", val, setListSize),
      hintTime,
      setHintTime: (val) => saveSetting("hintTime", val, setHintTime),
      interfaceLanguage,
      setInterfaceLanguage: (val) => saveSetting("interfaceLanguage", val, setInterfaceLanguage),

      // Methods
      addNewLanguage,
      removeLanguage,
      recoverLanguage,
      newWordPair,
      removeWordPair,
      changeWordPair,
      logAction,
      importWordPairs,
      refreshData,
      isFallbackMode: db.isFallbackMode()
    }}>
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData() {
  return useContext(AppDataContext);
}
