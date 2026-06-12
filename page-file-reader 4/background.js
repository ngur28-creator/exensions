// Fetch a URL and return base64 content + mime type
// Used for downloading files cross-origin
async function fetchFile(url) {
  try {
    const resp = await fetch(url, { credentials: 'omit' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    const ab = await blob.arrayBuffer();
    const bytes = new Uint8Array(ab);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return {
      ok: true,
      base64: btoa(bin),
      mime: blob.type || 'application/octet-stream',
      size: bytes.length
    };
  } catch(e) {
    return { ok: false, error: e.message };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'fetchFile') {
    fetchFile(msg.url).then(sendResponse);
    return true;
  }
  if (msg.action === 'downloadBlob') {
    // Create a blob URL and trigger download
    chrome.downloads.download({
      url: msg.dataUrl,
      filename: msg.filename,
      saveAs: msg.saveAs || false
    }, id => sendResponse({ id }));
    return true;
  }
});
