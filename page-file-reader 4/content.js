(function() {
  'use strict';

  const isTop = window === window.top;
  const href = window.location.href;

  // ── CHILD FRAMES (including gstatic/googleusercontent) ───────────────────
  // Intercepts the postMessage that Google Sites sends into embed frames
  // containing the raw custom HTML. Reports it up to the top frame.
  if (!isTop) {
    if (window.__pageFileReaderChildRunning) return;
    window.__pageFileReaderChildRunning = true;

    const sent = new Set();

    function extractEmbed(raw) {
      if (!raw || typeof raw !== 'string' || raw.length < 40) return null;
      // Google Sites custom HTML embed: !_{"s":"updateUserHtmlFrame","a":["<HTML>"]}
      if (raw.startsWith('!_')) {
        try {
          const j = JSON.parse(raw.slice(2));
          if (j.s === 'updateUserHtmlFrame' && Array.isArray(j.a) && typeof j.a[0] === 'string' && j.a[0].length > 20)
            return { html: j.a[0].trim(), label: 'Custom HTML Embed (Google Sites)' };
        } catch(e) {}
      }
      // Google Apps Script embed: {"uh":"<HTML>"}
      if (raw.startsWith('{')) {
        try {
          const j = JSON.parse(raw);
          if (typeof j.uh === 'string' && j.uh.trim().length > 20)
            return { html: j.uh.trim(), label: 'Apps Script Embed (Google Sites)' };
        } catch(e) {}
      }
      return null;
    }

    window.addEventListener('message', function(evt) {
      if (!evt.data) return;
      const raw = typeof evt.data === 'string' ? evt.data : JSON.stringify(evt.data);
      const result = extractEmbed(raw);
      if (!result) return;
      const key = result.html.slice(0, 150);
      if (sent.has(key)) return;
      sent.add(key);
      try {
        window.top.postMessage({
          __pfr_embed: true,
          html: result.html,
          label: result.label,
          frameUrl: href
        }, '*');
      } catch(e) {}
    }, true);

    return; // child frames only do embed interception
  }

  // ── TOP FRAME ─────────────────────────────────────────────────────────────
  if (window.__pageFileReaderRunning) return;
  window.__pageFileReaderRunning = true;

  // Collect embeds reported from child frames
  const embeds = [];
  const embedSeen = new Set();

  window.addEventListener('message', function(evt) {
    if (!evt.data || !evt.data.__pfr_embed) return;
    const key = evt.data.html.slice(0, 150);
    if (embedSeen.has(key)) return;
    embedSeen.add(key);
    embeds.push({ html: evt.data.html, label: evt.data.label, frameUrl: evt.data.frameUrl });
  }, true);

  // ── Page resource scanner ─────────────────────────────────────────────────
  function getExt(url) {
    try {
      const path = new URL(url).pathname;
      const m = path.match(/\.([a-zA-Z0-9]+)(\?|$)/);
      return m ? m[1].toLowerCase() : '';
    } catch(e) { return ''; }
  }

  function getCategory(url, tag, ext) {
    const u = url.toLowerCase();
    if (u.includes('game') || u.includes('poki') || u.includes('unity') || u.includes('itch.io') || ext === 'wasm' || ext === 'unity3d') return 'Game';
    if (tag === 'IFRAME') return 'Iframe';
    if (['js','mjs','jsx','ts'].includes(ext) || tag === 'SCRIPT') return 'JavaScript';
    if (['css','scss','sass','less'].includes(ext) || tag === 'STYLE' || tag === 'LINK') return 'CSS';
    if (['png','jpg','jpeg','gif','webp','svg','ico','avif','bmp'].includes(ext) || tag === 'IMG') return 'Image';
    if (['mp4','webm','ogg','mov','avi','mkv'].includes(ext) || tag === 'VIDEO') return 'Video';
    if (['mp3','wav','flac','aac','m4a'].includes(ext) || tag === 'AUDIO') return 'Audio';
    if (['woff','woff2','ttf','otf','eot'].includes(ext)) return 'Font';
    if (['html','htm'].includes(ext)) return 'HTML';
    if (['json','xml','csv','txt'].includes(ext)) return 'Data';
    if (ext === 'wasm') return 'WebAssembly';
    if (u.includes('api') || u.includes('/v1/') || u.includes('/v2/') || u.includes('/v3/') || u.includes('fetch') || u.includes('ajax')) return 'API';
    return 'Other';
  }

  function getType(url, ext) {
    const map = { js:'js', mjs:'js', css:'css', scss:'css', png:'image', jpg:'image', jpeg:'image', gif:'image', webp:'image', ico:'image', avif:'image', bmp:'image', svg:'svg', mp4:'video', webm:'video', mov:'video', mp3:'audio', wav:'audio', aac:'audio', woff:'font', woff2:'font', ttf:'font', otf:'font', html:'html', htm:'html', json:'json', xml:'xml', wasm:'wasm' };
    if (url.startsWith('data:')) return 'data-uri';
    return map[ext] || ext || 'other';
  }

  function scanPage() {
    const files = [];
    const seen = new Set();

    function add(url, tag, extra) {
      if (!url || url.startsWith('javascript:') || url.startsWith('about:')) return;
      if (seen.has(url)) return;
      seen.add(url);
      const ext = getExt(url);
      const cat = getCategory(url, tag, ext);
      const type = getType(url, ext);
      let size = null;
      try {
        const e = performance.getEntriesByName(url);
        if (e.length) size = e[0].transferSize || e[0].encodedBodySize || null;
      } catch(e) {}
      files.push({ url, tag, ext, cat, type, size, ...extra });
    }

    document.querySelectorAll('script[src]').forEach(el => add(el.src, 'SCRIPT', { async: el.async, defer: el.defer }));
    document.querySelectorAll('link[rel="stylesheet"]').forEach(el => add(el.href, 'LINK', {}));
    document.querySelectorAll('link[rel="preload"],link[rel="prefetch"]').forEach(el => add(el.href, 'LINK', { as: el.as }));
    document.querySelectorAll('img[src]').forEach(el => add(el.src, 'IMG', { alt: el.alt, width: el.naturalWidth, height: el.naturalHeight }));
    document.querySelectorAll('img[srcset]').forEach(el => { el.srcset.split(',').forEach(s => { const u = s.trim().split(' ')[0]; if (u) add(u, 'IMG', {}); }); });
    document.querySelectorAll('*').forEach(el => {
      const bg = window.getComputedStyle(el).backgroundImage;
      const m = bg.match(/url\(["']?([^"')]+)["']?\)/);
      if (m && m[1] && !m[1].startsWith('data:')) add(m[1], 'CSS-BG', {});
    });
    document.querySelectorAll('iframe').forEach(el => {
      if (el.src) add(el.src, 'IFRAME', { sandbox: el.getAttribute('sandbox'), title: el.title });
      const sd = el.getAttribute('srcdoc');
      if (sd) { const key = 'srcdoc:'+sd.slice(0,80); if (!seen.has(key)) { seen.add(key); files.push({ url: '[srcdoc]', tag: 'IFRAME', ext: 'html', cat: 'Iframe', type: 'html', size: sd.length, srcdoc: sd }); } }
    });
    document.querySelectorAll('video source,video[src]').forEach(el => add(el.src||el.getAttribute('src'), 'VIDEO', { type: el.type }));
    document.querySelectorAll('audio source,audio[src]').forEach(el => add(el.src||el.getAttribute('src'), 'AUDIO', { type: el.type }));
    try {
      Array.from(document.styleSheets).forEach(ss => {
        try { Array.from(ss.cssRules||[]).forEach(rule => { if (rule.type===CSSRule.FONT_FACE_RULE) { const src=rule.style.getPropertyValue('src'); for (const m of src.matchAll(/url\(["']?([^"')]+)["']?\)/g)) add(m[1],'FONT',{family:rule.style.getPropertyValue('font-family')}); } }); } catch(e) {}
      });
    } catch(e) {}
    try {
      performance.getEntriesByType('resource').forEach(e => add(e.name, e.initiatorType?.toUpperCase()||'FETCH', { initiator: e.initiatorType, duration: Math.round(e.duration), size: e.transferSize||e.encodedBodySize||null }));
    } catch(e) {}
    document.querySelectorAll('link[rel*="icon"]').forEach(el => { if (el.href) add(el.href, 'ICON', {}); });
    document.querySelectorAll('link[rel="manifest"]').forEach(el => add(el.href, 'MANIFEST', {}));

    const lsItems = [];
    try { for (let i=0;i<localStorage.length;i++) { const k=localStorage.key(i),v=localStorage.getItem(k); lsItems.push({key:k,value:v,size:(k+v).length}); } } catch(e) {}
    const ssItems = [];
    try { for (let i=0;i<sessionStorage.length;i++) { const k=sessionStorage.key(i),v=sessionStorage.getItem(k); ssItems.push({key:k,value:v,size:(k+v).length}); } } catch(e) {}
    const cookies = [];
    try { document.cookie.split(';').forEach(c => { const [k,...v]=c.trim().split('='); if(k) cookies.push({key:k.trim(),value:v.join('=')}); }); } catch(e) {}

    return { files, embeds, localStorage: lsItems, sessionStorage: ssItems, cookies };
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === 'scanFiles') {
      // Wait a moment for any pending postMessages from child frames
      setTimeout(() => {
        try {
          sendResponse({ success: true, data: scanPage(), url: window.location.href, title: document.title });
        } catch(e) {
          sendResponse({ success: false, error: e.message });
        }
      }, 400);
      return true;
    }
  });

})();
