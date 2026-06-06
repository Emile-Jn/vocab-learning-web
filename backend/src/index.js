const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // Handle CORS preflight options request
    if (method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    try {
      // 1. GET /api/data - fetch all data
      if (path === "/api/data" && method === "GET") {
        const languages = JSON.parse(await env.VOCAB_KV.get("vocab:languages")) || [];
        const hiddenLanguages = JSON.parse(await env.VOCAB_KV.get("vocab:hidden_languages")) || [];

        const allLangs = [...new Set([...languages, ...hiddenLanguages])];
        const words = {};
        const logs = {};

        await Promise.all(
          allLangs.map(async (lang) => {
            const wordList = JSON.parse(await env.VOCAB_KV.get(`vocab:words:${lang}`)) || [];
            const logList = JSON.parse(await env.VOCAB_KV.get(`vocab:logs:${lang}`)) || [];
            words[lang] = wordList;
            logs[lang] = logList;
          })
        );

        return new Response(JSON.stringify({ languages, hiddenLanguages, words, logs }), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      // 2. POST /api/languages - create new language
      if (path === "/api/languages" && method === "POST") {
        const { name } = await request.json();
        if (!name || typeof name !== "string") {
          return new Response("Invalid language name", { status: 400, headers: corsHeaders });
        }

        let languages = JSON.parse(await env.VOCAB_KV.get("vocab:languages")) || [];
        let hiddenLanguages = JSON.parse(await env.VOCAB_KV.get("vocab:hidden_languages")) || [];

        if (languages.includes(name)) {
          return new Response("Language already exists", { status: 409, headers: corsHeaders });
        }

        // If it was hidden, recover it
        if (hiddenLanguages.includes(name)) {
          hiddenLanguages = hiddenLanguages.filter(l => l !== name);
          languages.push(name);
          await env.VOCAB_KV.put("vocab:hidden_languages", JSON.stringify(hiddenLanguages));
        } else {
          languages.push(name);
          // Initialize empty keys
          await env.VOCAB_KV.put(`vocab:words:${name}`, JSON.stringify([]));
          await env.VOCAB_KV.put(`vocab:logs:${name}`, JSON.stringify([]));
        }

        await env.VOCAB_KV.put("vocab:languages", JSON.stringify(languages));

        return new Response(JSON.stringify({ languages, hiddenLanguages }), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      // 3. DELETE /api/languages/:name - hide language
      if (path.startsWith("/api/languages/") && method === "DELETE") {
        const name = decodeURIComponent(path.substring("/api/languages/".length));
        let languages = JSON.parse(await env.VOCAB_KV.get("vocab:languages")) || [];
        let hiddenLanguages = JSON.parse(await env.VOCAB_KV.get("vocab:hidden_languages")) || [];

        if (!languages.includes(name)) {
          return new Response("Language not found", { status: 404, headers: corsHeaders });
        }

        languages = languages.filter(l => l !== name);
        if (!hiddenLanguages.includes(name)) {
          hiddenLanguages.push(name);
        }

        await env.VOCAB_KV.put("vocab:languages", JSON.stringify(languages));
        await env.VOCAB_KV.put("vocab:hidden_languages", JSON.stringify(hiddenLanguages));

        return new Response(JSON.stringify({ languages, hiddenLanguages }), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      // 4. POST /api/languages/:name/recover - recover language
      if (path.startsWith("/api/languages/") && path.endsWith("/recover") && method === "POST") {
        const name = decodeURIComponent(path.substring("/api/languages/".length, path.length - "/recover".length));
        let languages = JSON.parse(await env.VOCAB_KV.get("vocab:languages")) || [];
        let hiddenLanguages = JSON.parse(await env.VOCAB_KV.get("vocab:hidden_languages")) || [];

        if (!hiddenLanguages.includes(name)) {
          return new Response("Language not found in hidden list", { status: 404, headers: corsHeaders });
        }

        hiddenLanguages = hiddenLanguages.filter(l => l !== name);
        if (!languages.includes(name)) {
          languages.push(name);
        }

        await env.VOCAB_KV.put("vocab:languages", JSON.stringify(languages));
        await env.VOCAB_KV.put("vocab:hidden_languages", JSON.stringify(hiddenLanguages));

        return new Response(JSON.stringify({ languages, hiddenLanguages }), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      // 5. POST /api/words/:language/batch - batch insert or update word pairs
      if (path.startsWith("/api/words/") && path.endsWith("/batch") && method === "POST") {
        const language = decodeURIComponent(path.substring("/api/words/".length, path.length - "/batch".length));
        const { wordPairs } = await request.json();

        if (!wordPairs || !Array.isArray(wordPairs)) {
          return new Response("Invalid word pairs array", { status: 400, headers: corsHeaders });
        }

        const words = JSON.parse(await env.VOCAB_KV.get(`vocab:words:${language}`)) || [];
        wordPairs.forEach(wordPair => {
          const index = words.findIndex(w => w.id === wordPair.id);
          if (index > -1) {
            words[index] = wordPair;
          } else {
            words.push(wordPair);
          }
        });

        await env.VOCAB_KV.put(`vocab:words:${language}`, JSON.stringify(words));

        return new Response(JSON.stringify(words), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      // 5.1. POST /api/words/:language - insert or update a word pair
      if (path.startsWith("/api/words/") && method === "POST") {
        const language = decodeURIComponent(path.substring("/api/words/".length));
        const { wordPair } = await request.json();

        if (!wordPair || !wordPair.id || !wordPair.wordA || !wordPair.wordB) {
          return new Response("Invalid word pair", { status: 400, headers: corsHeaders });
        }

        const words = JSON.parse(await env.VOCAB_KV.get(`vocab:words:${language}`)) || [];
        const index = words.findIndex(w => w.id === wordPair.id);

        if (index > -1) {
          words[index] = wordPair;
        } else {
          words.push(wordPair);
        }

        await env.VOCAB_KV.put(`vocab:words:${language}`, JSON.stringify(words));

        return new Response(JSON.stringify(words), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      // 6. DELETE /api/words/:language/:id - delete a word pair
      if (path.startsWith("/api/words/") && method === "DELETE") {
        const parts = path.substring("/api/words/".length).split("/");
        if (parts.length < 2) {
          return new Response("Missing parameters", { status: 400, headers: corsHeaders });
        }
        const language = decodeURIComponent(parts[0]);
        const id = decodeURIComponent(parts[1]);

        let words = JSON.parse(await env.VOCAB_KV.get(`vocab:words:${language}`)) || [];
        words = words.filter(w => w.id !== id);

        await env.VOCAB_KV.put(`vocab:words:${language}`, JSON.stringify(words));

        return new Response(JSON.stringify(words), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      // 7. POST /api/logs/:language - save a log entry and optional wordPair update
      if (path.startsWith("/api/logs/") && method === "POST") {
        const language = decodeURIComponent(path.substring("/api/logs/".length));
        const { logEntry, wordPair } = await request.json();

        if (!logEntry || !logEntry.wordID || !logEntry.dateTime) {
          return new Response("Invalid log entry", { status: 400, headers: corsHeaders });
        }

        // 1. Save log
        const logs = JSON.parse(await env.VOCAB_KV.get(`vocab:logs:${language}`)) || [];
        logs.push(logEntry);
        await env.VOCAB_KV.put(`vocab:logs:${language}`, JSON.stringify(logs));

        // 2. Optional: update word pair memory scores
        let words = null;
        if (wordPair) {
          words = JSON.parse(await env.VOCAB_KV.get(`vocab:words:${language}`)) || [];
          const idx = words.findIndex(w => w.id === wordPair.id);
          if (idx > -1) {
            words[idx] = wordPair;
            await env.VOCAB_KV.put(`vocab:words:${language}`, JSON.stringify(words));
          }
        }

        return new Response(JSON.stringify({ logs, words }), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      return new Response("Not Found", { status: 404, headers: corsHeaders });
    } catch (e) {
      return new Response(JSON.stringify({ error: e.message }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
  },
};
