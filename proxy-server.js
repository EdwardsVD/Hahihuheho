/**
 * CORS Proxy Server untuk Multi AI Chat
 * 
 * Jalankan dengan: node proxy-server.js
 * Server akan jalan di http://localhost:3001
 * 
 * Endpoints:
 * - POST /proxy/nvidia/chat - Proxy ke NVIDIA Chat API
 * - POST /proxy/nvidia/images/generations - Proxy ke NVIDIA Image Gen
 * - POST /proxy/nvidia/images/edits - Proxy ke NVIDIA Image Edit
 * - POST /proxy/ollama/* - Proxy ke Ollama API
 * - POST /proxy/* - Generic proxy (pass target URL in body)
 */

const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept']
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.text({ limit: '50mb' }));

// Logging middleware
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// Health check
app.get('/', (req, res) => {
  res.json({ 
    status: 'ok', 
    message: 'CORS Proxy Server Running',
    endpoints: [
      'POST /proxy/nvidia/chat',
      'POST /proxy/nvidia/images/generations', 
      'POST /proxy/nvidia/images/edits',
      'POST /proxy/ollama/chat',
      'POST /proxy/ollama/chat/completions'
    ]
  });
});

// Generic fetch function with streaming support
async function proxyRequest(targetUrl, req, res) {
  try {
    const fetch = (await import('node-fetch')).default;
    
    const headers = {
      'Content-Type': req.headers['content-type'] || 'application/json',
    };
    
    // Forward Authorization header
    if (req.headers.authorization) {
      headers['Authorization'] = req.headers.authorization;
    }
    
    // Forward Accept header
    if (req.headers.accept) {
      headers['Accept'] = req.headers.accept;
    }

    console.log(`[PROXY] -> ${targetUrl}`);
    
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(req.body)
    });

    console.log(`[PROXY] <- ${response.status} ${response.statusText}`);

    // Set response headers
    res.status(response.status);
    
    // Check if streaming response
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/event-stream') || contentType.includes('application/x-ndjson')) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      
      // Stream the response
      response.body.pipe(res);
    } else {
      // Regular JSON response
      const data = await response.text();
      res.setHeader('Content-Type', contentType || 'application/json');
      res.send(data);
    }
  } catch (error) {
    console.error(`[ERROR] ${error.message}`);
    res.status(500).json({ error: error.message });
  }
}

// NVIDIA Chat Completions
app.post('/proxy/nvidia/chat', (req, res) => {
  const targetUrl = 'https://integrate.api.nvidia.com/v1/chat/completions';
  proxyRequest(targetUrl, req, res);
});

// NVIDIA Image Generations - try multiple endpoints
app.post('/proxy/nvidia/images/generations', async (req, res) => {
  const endpoints = [
    'https://ai.api.nvidia.com/v1/genai/qwen/qwen-image-2512',
    'https://integrate.api.nvidia.com/v1/images/generations',
    'https://api.immers.cloud/v1/images/generations',
  ];
  
  for (const url of endpoints) {
    try {
      console.log(`[IMG] Trying: ${url}`);
      const fetch = (await import('node-fetch')).default;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': req.headers['content-type'] || 'application/json',
          'Authorization': req.headers.authorization || '',
          'Accept': 'application/json',
        },
        body: JSON.stringify(req.body)
      });
      
      if (response.ok) {
        console.log(`[IMG] Success: ${url}`);
        const data = await response.text();
        res.status(200).setHeader('Content-Type', 'application/json').send(data);
        return;
      }
      console.log(`[IMG] ${url}: ${response.status}`);
    } catch (e) {
      console.log(`[IMG] ${url}: ${e.message}`);
    }
  }
  res.status(502).json({ error: 'All image generation endpoints failed' });
});

// NVIDIA Image Edits - try multiple endpoints
app.post('/proxy/nvidia/images/edits', async (req, res) => {
  const endpoints = [
    'https://ai.api.nvidia.com/v1/genai/qwen/qwen-image-edit-2511',
    'https://integrate.api.nvidia.com/v1/images/edits',
    'https://api.immers.cloud/v1/images/edits',
  ];
  
  for (const url of endpoints) {
    try {
      console.log(`[EDIT] Trying: ${url}`);
      const fetch = (await import('node-fetch')).default;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': req.headers['content-type'] || 'application/json',
          'Authorization': req.headers.authorization || '',
          'Accept': 'application/json',
        },
        body: JSON.stringify(req.body)
      });
      
      if (response.ok) {
        console.log(`[EDIT] Success: ${url}`);
        const data = await response.text();
        res.status(200).setHeader('Content-Type', 'application/json').send(data);
        return;
      }
      console.log(`[EDIT] ${url}: ${response.status}`);
    } catch (e) {
      console.log(`[EDIT] ${url}: ${e.message}`);
    }
  }
  res.status(502).json({ error: 'All image edit endpoints failed' });
});

// Ollama API
app.post('/proxy/ollama/chat', (req, res) => {
  const targetUrl = 'https://ollama.com/api/chat';
  proxyRequest(targetUrl, req, res);
});

app.post('/proxy/ollama/chat/completions', (req, res) => {
  const targetUrl = 'https://ollama.com/v1/chat/completions';
  proxyRequest(targetUrl, req, res);
});

// Generic proxy - pass target in query param (POST)
app.post('/proxy', (req, res) => {
  const targetUrl = req.query.url;
  if (!targetUrl) {
    return res.status(400).json({ error: 'Missing url query parameter' });
  }
  proxyRequest(decodeURIComponent(targetUrl), req, res);
});

// Generic GET proxy for search APIs
app.get('/proxy', async (req, res) => {
  const targetUrl = req.query.url;
  if (!targetUrl) {
    return res.status(400).json({ error: 'Missing url query parameter' });
  }
  try {
    const fetch = (await import('node-fetch')).default;
    const decoded = decodeURIComponent(targetUrl);
    console.log(`[PROXY GET] -> ${decoded.substring(0, 100)}...`);
    const response = await fetch(decoded, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AIChat/1.0)' }
    });
    const data = await response.text();
    res.status(response.status)
       .setHeader('Content-Type', response.headers.get('content-type') || 'application/json')
       .send(data);
  } catch (error) {
    console.error(`[GET ERROR] ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

// Powerful search endpoint using DuckDuckGo HTML scraping (server-side, no CORS)
app.get('/search', async (req, res) => {
  const q = req.query.q;
  if (!q) return res.status(400).json({ error: 'Missing q parameter' });
  
  console.log(`[SEARCH] Query: "${q}"`);
  const fetch = (await import('node-fetch')).default;
  
  // === Method 1: DuckDuckGo HTML scraping (most reliable) ===
  try {
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
    const response = await fetch(ddgUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' },
    });
    if (response.ok) {
      const html = await response.text();
      const results = [];
      // Parse results with regex (no DOM on server)
      const resultBlocks = html.split('class="result__a"').slice(1);
      for (const block of resultBlocks.slice(0, 8)) {
        const titleMatch = block.match(/href="([^"]*)"[^>]*>([^<]*(?:<[^>]*>[^<]*)*)<\/a>/);
        const snippetMatch = block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/td>/);
        if (titleMatch) {
          let url = titleMatch[1] || '';
          // Decode DDG redirect URL
          if (url.includes('uddg=')) {
            try { url = decodeURIComponent(url.split('uddg=')[1].split('&')[0]); } catch(e) {}
          }
          const title = (titleMatch[2] || '').replace(/<[^>]*>/g, '').trim();
          const snippet = snippetMatch ? snippetMatch[1].replace(/<[^>]*>/g, '').trim() : '';
          if (title && url.startsWith('http')) {
            results.push({ title, url, content: snippet, description: snippet });
          }
        }
      }
      if (results.length) {
        console.log(`[SEARCH] DDG HTML: ${results.length} results`);
        return res.json({ results });
      }
    }
  } catch (e) { console.log(`[SEARCH] DDG HTML: ${e.message}`); }
  
  // === Method 2: DuckDuckGo Lite ===
  try {
    const liteUrl = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}`;
    const response = await fetch(liteUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AIChat/1.0)' },
    });
    if (response.ok) {
      const html = await response.text();
      const results = [];
      const links = html.match(/class="result-link"[^>]*href="([^"]*)"[^>]*>([^<]*)/g) || [];
      const snippets = html.match(/class="result-snippet"[^>]*>([\s\S]*?)<\/td>/g) || [];
      links.forEach((l, i) => {
        const urlMatch = l.match(/href="([^"]*)"/);
        const titleMatch = l.match(/>([^<]*)/);
        let url = urlMatch?.[1] || '';
        if (url.includes('uddg=')) try { url = decodeURIComponent(url.split('uddg=')[1].split('&')[0]); } catch(e) {}
        const title = titleMatch?.[1]?.trim() || '';
        const snippet = snippets[i] ? snippets[i].replace(/<[^>]*>/g, '').replace(/class="result-snippet"[^>]*>/,'').trim() : '';
        if (title && url.startsWith('http')) results.push({ title, url, content: snippet, description: snippet });
      });
      if (results.length) {
        console.log(`[SEARCH] DDG Lite: ${results.length} results`);
        return res.json({ results });
      }
    }
  } catch (e) { console.log(`[SEARCH] DDG Lite: ${e.message}`); }
  
  // === Method 3: DuckDuckGo API ===
  try {
    const apiUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`;
    const response = await fetch(apiUrl);
    if (response.ok) {
      const data = await response.json();
      const results = [];
      if (data.AbstractText) results.push({ title: data.Heading || q, url: data.AbstractURL || '', content: data.AbstractText, description: data.AbstractText });
      if (data.RelatedTopics) {
        for (const r of data.RelatedTopics.slice(0, 6)) {
          if (r.Text) results.push({ title: r.Text.substring(0, 80), url: r.FirstURL || '', content: r.Text, description: r.Text });
        }
      }
      if (results.length) {
        console.log(`[SEARCH] DDG API: ${results.length} results`);
        return res.json({ results });
      }
    }
  } catch (e) { console.log(`[SEARCH] DDG API: ${e.message}`); }
  
  // === Method 4: SearXNG ===
  const instances = ['https://search.sapti.me', 'https://searx.be', 'https://searx.tiekoetter.com'];
  for (const inst of instances) {
    try {
      // Try JSON first
      let url = `${inst}/search?q=${encodeURIComponent(q)}&format=json&categories=general`;
      let response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AIChat/1.0)' } });
      if (response.ok) {
        try {
          const data = await response.json();
          if (data.results?.length) {
            console.log(`[SEARCH] SearXNG JSON ${inst}: ${data.results.length} results`);
            return res.json(data);
          }
        } catch(e) {}
      }
      // Try HTML
      url = `${inst}/search?q=${encodeURIComponent(q)}&categories=general`;
      response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AIChat/1.0)' } });
      if (response.ok) {
        const html = await response.text();
        const results = [];
        const articles = html.match(/<article[^>]*>[\s\S]*?<\/article>/g) || [];
        for (const art of articles.slice(0, 8)) {
          const hrefMatch = art.match(/href="(https?:\/\/[^"]*)"/);
          const titleMatch = art.match(/<h[34][^>]*>([\s\S]*?)<\/h[34]>/);
          const snippetMatch = art.match(/<p[^>]*class="[^"]*content[^"]*"[^>]*>([\s\S]*?)<\/p>/);
          if (hrefMatch) {
            results.push({
              title: titleMatch ? titleMatch[1].replace(/<[^>]*>/g, '').trim() : '',
              url: hrefMatch[1],
              content: snippetMatch ? snippetMatch[1].replace(/<[^>]*>/g, '').trim() : '',
            });
          }
        }
        if (results.length) {
          console.log(`[SEARCH] SearXNG HTML ${inst}: ${results.length} results`);
          return res.json({ results });
        }
      }
    } catch (e) { console.log(`[SEARCH] SearXNG ${inst}: ${e.message}`); }
  }
  
  console.log(`[SEARCH] All methods failed for: "${q}"`);
  res.status(404).json({ results: [] });
});

// Fetch page content (for enriching search results)
app.get('/fetch', async (req, res) => {
  const url = req.query.url;
  if (!url) return res.status(400).json({ error: 'Missing url parameter' });
  try {
    const fetch = (await import('node-fetch')).default;
    console.log(`[FETCH] ${url.substring(0, 80)}...`);
    const response = await fetch(decodeURIComponent(url), {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AIChat/1.0)' },
    });
    const html = await response.text();
    // Extract text content (strip HTML tags, scripts, styles)
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .substring(0, 5000);
    res.json({ content: text, url });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Start server
app.listen(PORT, () => {
  console.log('');
  console.log('╔═══════════════════════════════════════════════════════════╗');
  console.log('║                                                           ║');
  console.log('║   🚀 CORS Proxy Server Started!                           ║');
  console.log('║                                                           ║');
  console.log(`║   Local:   http://localhost:${PORT}                          ║`);
  console.log('║                                                           ║');
  console.log('║   Endpoints:                                              ║');
  console.log('║   • POST /proxy/nvidia/chat                               ║');
  console.log('║   • POST /proxy/nvidia/images/generations                 ║');
  console.log('║   • POST /proxy/nvidia/images/edits                       ║');
  console.log('║   • POST /proxy/ollama/chat                               ║');
  console.log('║                                                           ║');
  console.log('║   Press Ctrl+C to stop                                    ║');
  console.log('║                                                           ║');
  console.log('╚═══════════════════════════════════════════════════════════╝');
  console.log('');
});
