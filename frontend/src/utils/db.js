const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8787';

// Local storage fallback helpers
const getLocal = (key, defaultVal) => {
  const val = localStorage.getItem(key);
  return val ? JSON.parse(val) : defaultVal;
};

const setLocal = (key, val) => {
  localStorage.setItem(key, JSON.stringify(val));
};

let useFallback = false;

// Test if backend is reachable
async function checkBackend() {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1500); // 1.5s timeout
    const res = await fetch(`${API_BASE}/api/data`, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (res.ok) {
      useFallback = false;
      return true;
    }
  } catch (e) {
    // ignore
  }
  useFallback = true;
  return false;
}

export const db = {
  async init() {
    await checkBackend();
    if (useFallback) {
      console.warn(`VocabLearning: Backend API at ${API_BASE} not reachable. Falling back to local storage KV mock.`);
    } else {
      console.log(`VocabLearning: Connected to Cloudflare Worker backend API at ${API_BASE}.`);
    }
  },

  isFallbackMode() {
    return useFallback;
  },

  async getData() {
    if (!useFallback) {
      try {
        const res = await fetch(`${API_BASE}/api/data`);
        if (res.ok) return await res.json();
      } catch (e) {
        useFallback = true;
      }
    }
    
    // Fallback logic
    const languages = getLocal("vocab:languages", []);
    const hiddenLanguages = getLocal("vocab:hidden_languages", []);
    const words = {};
    const logs = {};
    const allLangs = [...new Set([...languages, ...hiddenLanguages])];
    for (const lang of allLangs) {
      words[lang] = getLocal(`vocab:words:${lang}`, []);
      logs[lang] = getLocal(`vocab:logs:${lang}`, []);
    }
    return { languages, hiddenLanguages, words, logs };
  },

  async addLanguage(name) {
    if (!useFallback) {
      try {
        const res = await fetch(`${API_BASE}/api/languages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        });
        if (res.ok) return await res.json();
      } catch (e) {
        useFallback = true;
      }
    }

    // Fallback logic
    let languages = getLocal("vocab:languages", []);
    let hiddenLanguages = getLocal("vocab:hidden_languages", []);
    if (!languages.includes(name)) {
      if (hiddenLanguages.includes(name)) {
        hiddenLanguages = hiddenLanguages.filter(l => l !== name);
        languages.push(name);
        setLocal("vocab:hidden_languages", hiddenLanguages);
      } else {
        languages.push(name);
        setLocal(`vocab:words:${name}`, []);
        setLocal(`vocab:logs:${name}`, []);
      }
      setLocal("vocab:languages", languages);
    }
    return { languages, hiddenLanguages };
  },

  async deleteLanguage(name) {
    if (!useFallback) {
      try {
        const res = await fetch(`${API_BASE}/api/languages/${encodeURIComponent(name)}`, {
          method: "DELETE",
        });
        if (res.ok) return await res.json();
      } catch (e) {
        useFallback = true;
      }
    }

    // Fallback logic
    let languages = getLocal("vocab:languages", []);
    let hiddenLanguages = getLocal("vocab:hidden_languages", []);
    if (languages.includes(name)) {
      languages = languages.filter(l => l !== name);
      if (!hiddenLanguages.includes(name)) {
        hiddenLanguages.push(name);
      }
      setLocal("vocab:languages", languages);
      setLocal("vocab:hidden_languages", hiddenLanguages);
    }
    return { languages, hiddenLanguages };
  },

  async recoverLanguage(name) {
    if (!useFallback) {
      try {
        const res = await fetch(`${API_BASE}/api/languages/${encodeURIComponent(name)}/recover`, {
          method: "POST",
        });
        if (res.ok) return await res.json();
      } catch (e) {
        useFallback = true;
      }
    }

    // Fallback logic
    let languages = getLocal("vocab:languages", []);
    let hiddenLanguages = getLocal("vocab:hidden_languages", []);
    if (hiddenLanguages.includes(name)) {
      hiddenLanguages = hiddenLanguages.filter(l => l !== name);
      if (!languages.includes(name)) {
        languages.push(name);
      }
      setLocal("vocab:languages", languages);
      setLocal("vocab:hidden_languages", hiddenLanguages);
    }
    return { languages, hiddenLanguages };
  },

  async saveWord(language, wordPair) {
    if (!useFallback) {
      try {
        const res = await fetch(`${API_BASE}/api/words/${encodeURIComponent(language)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ wordPair }),
        });
        if (res.ok) return await res.json();
      } catch (e) {
        useFallback = true;
      }
    }

    // Fallback logic
    const words = getLocal(`vocab:words:${language}`, []);
    const idx = words.findIndex(w => w.id === wordPair.id);
    if (idx > -1) {
      words[idx] = wordPair;
    } else {
      words.push(wordPair);
    }
    setLocal(`vocab:words:${language}`, words);
    return words;
  },

  async saveWords(language, wordPairs) {
    if (!useFallback) {
      try {
        const res = await fetch(`${API_BASE}/api/words/${encodeURIComponent(language)}/batch`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ wordPairs }),
        });
        if (res.ok) return await res.json();
      } catch (e) {
        useFallback = true;
      }
    }

    // Fallback logic
    const words = getLocal(`vocab:words:${language}`, []);
    wordPairs.forEach(wordPair => {
      const idx = words.findIndex(w => w.id === wordPair.id);
      if (idx > -1) {
        words[idx] = wordPair;
      } else {
        words.push(wordPair);
      }
    });
    setLocal(`vocab:words:${language}`, words);
    return words;
  },

  async deleteWord(language, id) {
    if (!useFallback) {
      try {
        const res = await fetch(`${API_BASE}/api/words/${encodeURIComponent(language)}/${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        if (res.ok) return await res.json();
      } catch (e) {
        useFallback = true;
      }
    }

    // Fallback logic
    let words = getLocal(`vocab:words:${language}`, []);
    words = words.filter(w => w.id !== id);
    setLocal(`vocab:words:${language}`, words);
    return words;
  },

  async saveLog(language, logEntry, wordPair) {
    if (!useFallback) {
      try {
        const res = await fetch(`${API_BASE}/api/logs/${encodeURIComponent(language)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ logEntry, wordPair }),
        });
        if (res.ok) return await res.json();
      } catch (e) {
        useFallback = true;
      }
    }

    // Fallback logic
    const logs = getLocal(`vocab:logs:${language}`, []);
    logs.push(logEntry);
    setLocal(`vocab:logs:${language}`, logs);

    let words = null;
    if (wordPair) {
      words = getLocal(`vocab:words:${language}`, []);
      const idx = words.findIndex(w => w.id === wordPair.id);
      if (idx > -1) {
        words[idx] = wordPair;
        setLocal(`vocab:words:${language}`, words);
      }
    }
    return { logs, words };
  }
};
