/**
 * Pure-JS Offline PDF Text + Coordinate Table Reconstructor + Embedded Photo Extractor (v3.2)
 * Properly reconstructs iText / JasperReports PdfPTable rows used by Indian Visa Online BGD PDFs
 * by tracking (X, Y) coordinates across ALL BT..ET blocks on each page!
 */
(function (global) {
  'use strict';

  function bytesToLatin1(bytes, start = 0, end = bytes.length) {
    let out = '';
    const chunkSize = 0x8000;
    for (let i = start; i < end; i += chunkSize) {
      const slice = bytes.subarray(i, Math.min(i + chunkSize, end));
      out += String.fromCharCode.apply(null, slice);
    }
    return out;
  }

  function bytesToBase64(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
      binary += String.fromCharCode.apply(null, slice);
    }
    return btoa(binary);
  }

  async function inflateBytes(compressed) {
    for (const algo of ['deflate', 'deflate-raw']) {
      try {
        const ds = new DecompressionStream(algo);
        const writer = ds.writable.getWriter();
        writer.write(compressed);
        writer.close();
        const response = new Response(ds.readable);
        const buf = await response.arrayBuffer();
        return new Uint8Array(buf);
      } catch (_) {}
    }
    return null;
  }

  function decodeLiteralString(raw) {
    let result = '';
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === '\\' && i + 1 < raw.length) {
        const next = raw[++i];
        if (next === 'n') result += '\n';
        else if (next === 'r') result += '\r';
        else if (next === 't') result += '\t';
        else if (next === 'b') result += '\b';
        else if (next === 'f') result += '\f';
        else if (next === '(' || next === ')' || next === '\\') result += next;
        else if (next === '\r' || next === '\n') {
          if (next === '\r' && raw[i + 1] === '\n') i++;
        } else if (/[0-7]/.test(next)) {
          let oct = next;
          if (/[0-7]/.test(raw[i + 1] || '')) oct += raw[++i];
          if (/[0-7]/.test(raw[i + 1] || '')) oct += raw[++i];
          result += String.fromCharCode(parseInt(oct, 8));
        } else {
          result += next;
        }
      } else {
        result += ch;
      }
    }
    return result;
  }

  function hexToUnicode(hex) {
    const clean = hex.replace(/\s+/g, '');
    if (clean.length === 0) return '';
    if (clean.length <= 2) return String.fromCharCode(parseInt(clean, 16));
    let out = '';
    for (let i = 0; i < clean.length; i += 4) {
      const slice = clean.slice(i, i + 4);
      if (slice.length === 4 || slice.length === 2) {
        out += String.fromCharCode(parseInt(slice, 16));
      }
    }
    return out;
  }

  function parseCMap(cmapText, map) {
    const bfcharBlocks = cmapText.match(/beginbfchar[\s\S]*?endbfchar/g) || [];
    for (const block of bfcharBlocks) {
      const re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
      let m;
      while ((m = re.exec(block)) !== null) {
        map.set(m[1].toUpperCase(), hexToUnicode(m[2]));
      }
    }
    const bfrangeBlocks = cmapText.match(/beginbfrange[\s\S]*?endbfrange/g) || [];
    for (const block of bfrangeBlocks) {
      const re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]+)\])/g;
      let m;
      while ((m = re.exec(block)) !== null) {
        const start = parseInt(m[1], 16);
        const end = parseInt(m[2], 16);
        const width = m[1].length;
        if (m[3]) {
          let dstCode = parseInt(m[3], 16);
          for (let c = start; c <= end && c - start < 4096; c++) {
            map.set(c.toString(16).toUpperCase().padStart(width, '0'), String.fromCodePoint(dstCode++));
          }
        } else if (m[4]) {
          const targets = m[4].match(/<([0-9A-Fa-f]+)>/g) || [];
          for (let i = 0; i < targets.length && start + i <= end; i++) {
            map.set((start + i).toString(16).toUpperCase().padStart(width, '0'), hexToUnicode(targets[i].slice(1, -1)));
          }
        }
      }
    }
  }

  function decodeHexString(hexRaw, cmap) {
    const clean = hexRaw.replace(/\s+/g, '').toUpperCase();
    if (!clean) return '';
    if (clean.startsWith('FEFF')) return hexToUnicode(clean.slice(4));
    if (cmap && cmap.size > 0) {
      let decoded = '', matched = 0;
      if (clean.length % 4 === 0) {
        for (let i = 0; i < clean.length; i += 4) {
          const k = clean.slice(i, i + 4);
          if (cmap.has(k)) { decoded += cmap.get(k); matched++; }
          else { const code = parseInt(k, 16); decoded += code >= 32 && code < 127 ? String.fromCharCode(code) : ''; }
        }
        if (matched > 0) return decoded;
      }
      decoded = ''; matched = 0;
      for (let i = 0; i < clean.length; i += 2) {
        const k = clean.slice(i, i + 2);
        if (cmap.has(k)) { decoded += cmap.get(k); matched++; }
        else { const code = parseInt(k, 16); decoded += code >= 32 && code < 127 ? String.fromCharCode(code) : ''; }
      }
      if (matched > 0) return decoded;
    }
    if (clean.length >= 4 && clean.length % 4 === 0 && clean.slice(0, 2) === '00') {
      return hexToUnicode(clean);
    }
    let out = '';
    for (let i = 0; i < clean.length; i += 2) {
      const code = parseInt(clean.slice(i, i + 2), 16);
      if (code >= 32 && code <= 126) out += String.fromCharCode(code);
      else if (code === 9 || code === 10 || code === 13) out += ' ';
    }
    return out;
  }

  /**
   * Tokenize a full PDF content stream tracking graphics state (q/Q/cm) and text matrix (BT/ET/Tm/Td/TD/TL/T*)
   * so table cells drawn in separate BT..ET blocks reconstruct into exact visual rows!
   */
  function extractTextFromContentStream(streamText, cmap) {
    const len = streamText.length;
    let i = 0;
    const tokens = [];

    while (i < len) {
      const ch = streamText[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === '%') { while (i < len && streamText[i] !== '\n' && streamText[i] !== '\r') i++; continue; }
      if (ch === '(') {
        let depth = 1, j = i + 1;
        while (j < len && depth > 0) {
          if (streamText[j] === '\\') { j += 2; continue; }
          if (streamText[j] === '(') depth++;
          else if (streamText[j] === ')') depth--;
          j++;
        }
        tokens.push({ type: 'str', value: decodeLiteralString(streamText.slice(i + 1, j - 1)) });
        i = j; continue;
      }
      if (ch === '<' && streamText[i + 1] !== '<') {
        const end = streamText.indexOf('>', i + 1);
        if (end !== -1) {
          tokens.push({ type: 'hex', value: decodeHexString(streamText.slice(i + 1, end), cmap) });
          i = end + 1; continue;
        }
      }
      if (ch === '<' && streamText[i + 1] === '<') { i += 2; continue; }
      if (ch === '>' && streamText[i + 1] === '>') { i += 2; continue; }
      if (ch === '[') {
        const arrItems = [];
        i++;
        while (i < len && streamText[i] !== ']') {
          if (/\s/.test(streamText[i])) i++;
          else if (streamText[i] === '(') {
            let depth = 1, j = i + 1;
            while (j < len && depth > 0) {
              if (streamText[j] === '\\') { j += 2; continue; }
              if (streamText[j] === '(') depth++;
              else if (streamText[j] === ')') depth--;
              j++;
            }
            arrItems.push({ type: 'str', value: decodeLiteralString(streamText.slice(i + 1, j - 1)) });
            i = j;
          } else if (streamText[i] === '<' && streamText[i + 1] !== '<') {
            const end = streamText.indexOf('>', i + 1);
            if (end !== -1) { arrItems.push({ type: 'hex', value: decodeHexString(streamText.slice(i + 1, end), cmap) }); i = end + 1; }
            else i++;
          } else {
            let j = i;
            while (j < len && !/[\s\[\]()<>]/.test(streamText[j])) j++;
            const num = parseFloat(streamText.slice(i, j));
            if (!isNaN(num)) arrItems.push({ type: 'num', value: num });
            i = j;
          }
        }
        if (streamText[i] === ']') i++;
        tokens.push({ type: 'arr', value: arrItems });
        continue;
      }
      if (ch === '/') {
        let j = i + 1;
        while (j < len && !/[\s\[\]()<>\/%]/.test(streamText[j])) j++;
        tokens.push({ type: 'name', value: streamText.slice(i, j) });
        i = j; continue;
      }
      let j = i;
      while (j < len && !/[\s\[\]()<>\/%]/.test(streamText[j])) j++;
      if (j === i) { i++; continue; }
      const word = streamText.slice(i, j);
      const num = Number(word);
      if (!isNaN(num) && /^-?\d*\.?\d+$/.test(word)) {
        tokens.push({ type: 'num', value: num });
      } else {
        tokens.push({ type: 'op', value: word });
      }
      i = j;
    }

    // Track CTM stack (q / Q / cm) and text position (BT / ET / Tm / Td / TD / TL / T*)
    const ctmStack = [];
    let ctm = { tx: 0, ty: 0, sx: 1, sy: 1 };
    let inText = false;
    let x = 0, y = 0, leading = 12;
    const fragments = [];
    let seq = 0;

    const pushFragment = (str) => {
      const cleaned = str.replace(/\u0000/g, '').replace(/\s+/g, ' ');
      if (!cleaned.trim()) return;
      const absX = ctm.tx + x * ctm.sx;
      const absY = ctm.ty + y * ctm.sy;
      fragments.push({ x: absX, y: absY, text: cleaned.trim(), seq: seq++ });
    };

    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      if (tok.type !== 'op') continue;
      const op = tok.value;

      if (op === 'q') {
        ctmStack.push({ ...ctm });
      } else if (op === 'Q') {
        if (ctmStack.length > 0) ctm = ctmStack.pop();
      } else if (op === 'cm') {
        const f = tokens[t - 1]?.value, e = tokens[t - 2]?.value;
        const d = tokens[t - 3]?.value, a = tokens[t - 6]?.value;
        if (typeof e === 'number' && typeof f === 'number') {
          ctm = {
            tx: ctm.tx + e * ctm.sx,
            ty: ctm.ty + f * ctm.sy,
            sx: typeof a === 'number' && a !== 0 ? ctm.sx * a : ctm.sx,
            sy: typeof d === 'number' && d !== 0 ? ctm.sy * d : ctm.sy
          };
        }
      } else if (op === 'BT') {
        inText = true;
        x = 0; y = 0;
      } else if (op === 'ET') {
        inText = false;
      } else if (op === 'TL' && inText) {
        const l = tokens[t - 1]?.value;
        if (typeof l === 'number') leading = l;
      } else if (op === 'Tm' && inText) {
        const ty = tokens[t - 1]?.value, tx = tokens[t - 2]?.value;
        if (typeof tx === 'number' && typeof ty === 'number') {
          x = tx; y = ty;
        }
      } else if ((op === 'Td' || op === 'TD') && inText) {
        const dy = tokens[t - 1]?.value, dx = tokens[t - 2]?.value;
        if (typeof dx === 'number' && typeof dy === 'number') {
          x += dx; y += dy;
          if (op === 'TD') leading = -dy;
        }
      } else if (op === 'T*' && inText) {
        y -= leading;
      } else if ((op === 'Tj' || op === "'" || op === '"') && inText) {
        if (op === "'" || op === '"') y -= leading;
        const prev = tokens[t - 1];
        if (prev && (prev.type === 'str' || prev.type === 'hex')) {
          pushFragment(prev.value);
          x += prev.value.length * 4.5;
        }
      } else if (op === 'TJ' && inText) {
        const prev = tokens[t - 1];
        if (prev && prev.type === 'arr') {
          let buf = '';
          for (const item of prev.value) {
            if (item.type === 'str' || item.type === 'hex') buf += item.value;
            else if (item.type === 'num' && item.value < -160) buf += ' ';
          }
          pushFragment(buf);
          x += buf.length * 4.5;
        }
      }
    }

    if (fragments.length === 0) return '';

    // Group fragments into visual rows (tolerance ±4.5pt on Y), sorted top-to-bottom (higher Y first in PDF space)
    const sorted = [...fragments].sort((a, b) => {
      if (Math.abs(b.y - a.y) > 4.5) return b.y - a.y;
      if (Math.abs(a.x - b.x) > 1.5) return a.x - b.x;
      return a.seq - b.seq;
    });

    const rows = [];
    for (const frag of sorted) {
      const lastRow = rows[rows.length - 1];
      if (lastRow && Math.abs(lastRow.y - frag.y) <= 4.5) {
        lastRow.items.push(frag);
      } else {
        rows.push({ y: frag.y, items: [frag] });
      }
    }

    const lines = rows.map((row) => {
      row.items.sort((a, b) => a.x - b.x || a.seq - b.seq);
      let line = '';
      let prevEndX = null;
      for (const item of row.items) {
        if (prevEndX !== null) {
          const gap = item.x - prevEndX;
          line += gap > 14 ? '  |  ' : (gap > 2 ? ' ' : '');
        }
        line += item.text;
        prevEndX = item.x + item.text.length * 4.2;
      }
      return line.trim();
    }).filter(Boolean);

    return lines.join('\n');
  }

  /**
   * Extract BOTH coordinate-reconstructed text AND embedded Applicant Photo (JPEG XObject) from a PDF!
   */
  async function extractPDFData(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const latin1 = bytesToLatin1(bytes);
    const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n/g;
    const rawStreams = [];
    const candidatePhotos = [];
    let match;

    while ((match = streamRegex.exec(latin1)) !== null) {
      const dict = match[1];
      const streamStart = match.index + match[0].length;
      const endIndex = latin1.indexOf('endstream', streamStart);
      if (endIndex === -1) break;
      let streamEnd = endIndex;
      while (streamEnd > streamStart && (bytes[streamEnd - 1] === 10 || bytes[streamEnd - 1] === 13)) streamEnd--;

      const rawSlice = bytes.subarray(streamStart, streamEnd);

      if (/\/Subtype\s*\/Image\b/.test(dict)) {
        if (/\/DCTDecode\b/.test(dict) && rawSlice.length > 2000 && rawSlice[0] === 0xff && rawSlice[1] === 0xd8) {
          const wMatch = dict.match(/\/Width\s+(\d+)/);
          const hMatch = dict.match(/\/Height\s+(\d+)/);
          const w = wMatch ? parseInt(wMatch[1], 10) : 0;
          const h = hMatch ? parseInt(hMatch[1], 10) : 0;
          const ratio = w && h ? w / h : 1;
          const isPortraitOrSquare = ratio >= 0.65 && ratio <= 1.35;
          candidatePhotos.push({
            slice: rawSlice,
            score: (isPortraitOrSquare ? 1000000 : 0) + rawSlice.length
          });
        }
        streamRegex.lastIndex = endIndex + 9;
        continue;
      }

      rawStreams.push({
        dict,
        rawSlice,
        isFlate: /\/Filter[\s\S]*?\/FlateDecode\b/.test(dict)
      });
      streamRegex.lastIndex = endIndex + 9;
    }

    const decodedStreams = [];
    const cmap = new Map();
    for (const s of rawStreams) {
      let decodedBytes = s.rawSlice;
      if (s.isFlate) {
        const inflated = await inflateBytes(s.rawSlice);
        if (!inflated) continue;
        decodedBytes = inflated;
      }
      const text = bytesToLatin1(decodedBytes);
      if (text.includes('beginbfchar') || text.includes('beginbfrange')) parseCMap(text, cmap);
      else if (text.includes('BT') && (text.includes('Tj') || text.includes('TJ'))) decodedStreams.push(text);
    }

    const pageTexts = [];
    for (const content of decodedStreams) {
      const extracted = extractTextFromContentStream(content, cmap);
      if (extracted.trim()) pageTexts.push(extracted);
    }

    let photoDataUrl = '';
    if (candidatePhotos.length > 0) {
      candidatePhotos.sort((a, b) => b.score - a.score);
      photoDataUrl = 'data:image/jpeg;base64,' + bytesToBase64(candidatePhotos[0].slice);
    }

    return {
      text: pageTexts.join('\n\n--- PAGE ---\n\n'),
      photoDataUrl,
      base64Pdf: bytesToBase64(bytes)
    };
  }

  async function extractTextFromPDF(arrayBuffer) {
    const res = await extractPDFData(arrayBuffer);
    return res.text;
  }

  global.PDFExtractor = {
    extractPDFData,
    extractTextFromPDF,
    extractTextFromContentStream
  };
})(typeof window !== 'undefined' ? window : globalThis);
