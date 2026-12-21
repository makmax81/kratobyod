/**
 * Official Bank of Thailand EMVCo PromptPay QR Payload + Pure-JS ISO/IEC 18004 QR SVG Encoder
 * + Deterministic FNV-1a Unlock Code Verifier (matches holdco/unlock.py 100%).
 *
 * Uses QR Version 6-M (41x41, 4 blocks x 27 data + 16 EC bytes = 106 byte capacity, 15% EC)
 * so EVERY Thai PromptPay payload (mobile 10-digit, National/Tax ID 13-digit, e-Wallet 15-digit,
 * any THB amount) scans reliably on K PLUS, SCB EASY, Krungthai NEXT, Bualuang, TrueMoney, etc.
 */
(function (global) {
  // --- 1. EMVCo PromptPay Payload (Official CRC-16/CCITT-FALSE) ---
  function crc16CcittFalse(str) {
    let crc = 0xffff;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (let b = 0; b < 8; b++) {
        crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  function tlv(tag, value) {
    return tag + String(value.length).padStart(2, "0") + value;
  }

  function buildPromptPayPayload(promptpayId, amountThb) {
    const digits = String(promptpayId || "").replace(/\D/g, "");
    let targetTag, targetVal;
    if (digits.length === 10 && digits.startsWith("0")) {
      targetTag = "01";
      targetVal = "0066" + digits.slice(1);
    } else if (digits.length === 13) {
      targetTag = "02";
      targetVal = digits;
    } else if (digits.length === 15) {
      targetTag = "03";
      targetVal = digits;
    } else {
      throw new Error("เลขพร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลัก, เลข ปชช./ภาษี 13 หลัก หรือ e-Wallet 15 หลัก");
    }

    const merchantInfo = tlv("00", "A000000677010111") + tlv(targetTag, targetVal);
    const hasAmount = typeof amountThb === "number" && amountThb > 0;
    const parts = [
      tlv("00", "01"),
      tlv("01", hasAmount ? "12" : "11"),
      tlv("29", merchantInfo),
      tlv("53", "764"),
    ];
    if (hasAmount) parts.push(tlv("54", amountThb.toFixed(2)));
    parts.push(tlv("58", "TH"));
    const raw = parts.join("") + "6304";
    return raw + crc16CcittFalse(raw);
  }

  // --- 2. Pure-JS ISO/IEC 18004 QR Encoder (Version 6-M: 41x41, 106-byte capacity) ---
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(ecCount) {
    let poly = [1];
    for (let i = 0; i < ecCount; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeEC(dataBlock, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const rem = new Uint8Array(ecCount);
    for (let i = 0; i < dataBlock.length; i++) {
      const factor = dataBlock[i] ^ rem[0];
      for (let j = 0; j < ecCount - 1; j++) rem[j] = rem[j + 1];
      rem[ecCount - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecCount; j++) rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return Array.from(rem);
  }

  function computeFormatBits(ecLevelBits, maskPattern) {
    const data = (ecLevelBits << 3) | maskPattern;
    let rem = data << 10;
    const poly = 0x537;
    for (let i = 14; i >= 10; i--) {
      if ((rem >> i) & 1) rem ^= poly << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function encodeQRVersion6M(asciiText) {
    const bytes = Array.from(new TextEncoder().encode(asciiText));
    // Version 6-M: 108 total data codewords (4 blocks of 27), 16 EC codewords/block
    const TOTAL_DATA = 108;
    const NUM_BLOCKS = 4;
    const BLOCK_DATA = 27;
    const EC_PER_BLOCK = 16;
    const SIZE = 41;

    if (bytes.length > 106) throw new Error("Payload exceeds QR Version 6-M capacity (106 bytes)");

    // Build bitstream: mode 0100 (byte), 8-bit length, payload bytes, terminator, pad bytes
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };
    pushBits(0b0100, 4);
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);
    const termLen = Math.min(4, TOTAL_DATA * 8 - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i + b];
      dataCodewords.push(byte);
    }
    const padBytes = [0xec, 0x11];
    let pIdx = 0;
    while (dataCodewords.length < TOTAL_DATA) {
      dataCodewords.push(padBytes[pIdx++ % 2]);
    }

    // Split into 4 blocks of 27 + compute 16 EC each + interleave
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < NUM_BLOCKS; b++) {
      const blk = dataCodewords.slice(b * BLOCK_DATA, (b + 1) * BLOCK_DATA);
      dataBlocks.push(blk);
      ecBlocks.push(rsComputeEC(blk, EC_PER_BLOCK));
    }

    const interleaved = [];
    for (let i = 0; i < BLOCK_DATA; i++) {
      for (let b = 0; b < NUM_BLOCKS; b++) interleaved.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < EC_PER_BLOCK; i++) {
      for (let b = 0; b < NUM_BLOCKS; b++) interleaved.push(ecBlocks[b][i]);
    }

    // Build final bit stream (172 codewords * 8 + 7 remainder bits for Version 6 = 1383 bits)
    const finalBits = [];
    for (const cw of interleaved) {
      for (let b = 7; b >= 0; b--) finalBits.push((cw >> b) & 1);
    }
    for (let r = 0; r < 7; r++) finalBits.push(0);

    // Initialize matrix & function mask
    const base = Array.from({ length: SIZE }, () => new Uint8Array(SIZE));
    const isFunc = Array.from({ length: SIZE }, () => new Uint8Array(SIZE));

    const setFunc = (r, c, dark) => {
      if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) {
        base[r][c] = dark ? 1 : 0;
        isFunc[r][c] = 1;
      }
    };

    // Finder patterns + separators
    const drawFinder = (top, left) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = top + dr, c = left + dc;
          if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark =
            inOuter &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFunc(r, c, dark);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, SIZE - 7);
    drawFinder(SIZE - 7, 0);

    // Alignment pattern for Version 6 at (34, 34) [ISO/IEC 18004 Annex E: 6, 34]
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
        setFunc(34 + dr, 34 + dc, dark);
      }
    }

    // Timing patterns
    for (let i = 8; i < SIZE - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Reserve format info cells + Dark Module at (4*5 + 9, 8) = (29, 8)
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        setFunc(8, i, false);
        setFunc(i, 8, false);
      }
    }
    for (let i = 0; i < 8; i++) setFunc(8, SIZE - 1 - i, false);
    for (let i = 0; i < 7; i++) setFunc(SIZE - 1 - i, 8, false);
    setFunc(SIZE - 8, 8, true); // Dark Module

    // Place data bits in standard zigzag order
    let bitIdx = 0;
    let upward = true;
    for (let col = SIZE - 1; col >= 1; col -= 2) {
      if (col === 6) col--; // Skip vertical timing column
      for (let step = 0; step < SIZE; step++) {
        const row = upward ? SIZE - 1 - step : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx;
          if (!isFunc[row][c]) {
            base[row][c] = bitIdx < finalBits.length ? finalBits[bitIdx++] : 0;
          }
        }
      }
      upward = !upward;
    }

    const maskFns = [
      (r, c) => (r + c) % 2 === 0,
      (r, c) => r % 2 === 0,
      (r, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0,
      (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
      (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
      (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
      (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
    ];

    function applyFormat(mat, maskNum) {
      const fmt = computeFormatBits(0b00, maskNum); // 0b00 = Level M
      // Bit 14 = MSB, Bit 0 = LSB
      const bit = (pos) => (fmt >> pos) & 1;
      // Top-left horizontal & vertical
      const tlRow = [0, 1, 2, 3, 4, 5, 7, 8];
      for (let i = 0; i < 8; i++) mat[8][tlRow[i]] = bit(14 - i);
      const tlCol = [7, 5, 4, 3, 2, 1, 0];
      for (let i = 0; i < 7; i++) mat[tlCol[i]][8] = bit(6 - i);
      // Bottom-left vertical (bits 14..8) & Top-right horizontal (bits 7..0)
      for (let i = 0; i < 7; i++) mat[SIZE - 1 - i][8] = bit(14 - i);
      for (let i = 0; i < 8; i++) mat[8][SIZE - 8 + i] = bit(7 - i);
    }

    function penaltyScore(mat) {
      let pen = 0;
      for (let r = 0; r < SIZE; r++) {
        let runR = 1, runC = 1;
        for (let c = 1; c < SIZE; c++) {
          if (mat[r][c] === mat[r][c - 1]) {
            runR++;
            if (runR === 5) pen += 3;
            else if (runR > 5) pen += 1;
          } else runR = 1;
          if (mat[c][r] === mat[c - 1][r]) {
            runC++;
            if (runC === 5) pen += 3;
            else if (runC > 5) pen += 1;
          } else runC = 1;
        }
      }
      for (let r = 0; r < SIZE - 1; r++) {
        for (let c = 0; c < SIZE - 1; c++) {
          const s = mat[r][c] + mat[r][c + 1] + mat[r + 1][c] + mat[r + 1][c + 1];
          if (s === 0 || s === 4) pen += 3;
        }
      }
      return pen;
    }

    let bestMat = null;
    let bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      const mat = base.map((row) => Uint8Array.from(row));
      const fn = maskFns[m];
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
          if (!isFunc[r][c] && fn(r, c)) mat[r][c] ^= 1;
        }
      }
      applyFormat(mat, m);
      const sc = penaltyScore(mat);
      if (sc < bestScore) {
        bestScore = sc;
        bestMat = mat;
      }
    }
    return bestMat;
  }

  function renderPromptPayQrSvg(promptpayId, amountThb, pxSize = 220) {
    const payload = buildPromptPayPayload(promptpayId, amountThb);
    const mat = encodeQRVersion6M(payload);
    const quiet = 4;
    const total = mat.length + quiet * 2;
    let pathD = "";
    for (let r = 0; r < mat.length; r++) {
      for (let c = 0; c < mat.length; c++) {
        if (mat[r][c]) {
          pathD += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pxSize}" height="${pxSize}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${pathD}" fill="#0f172a"/></svg>`;
    return { payload, svg };
  }

  // --- 3. Deterministic FNV-1a Unlock Code Verifier (matches holdco/unlock.py) ---
  function fnv1a32Hex(text) {
    const bytes = new TextEncoder().encode(text);
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) {
      h ^= bytes[i];
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).toUpperCase().padStart(8, "0");
  }

  function verifyUnlockCode(code, salt) {
    const clean = String(code || "").trim().toUpperCase();
    const parts = clean.split("-");
    if (parts.length !== 3 || parts[0] !== "KY") return false;
    const expected = fnv1a32Hex(`${parts[1]}:${salt}`).slice(0, 4);
    return parts[2] === expected;
  }

  global.KratobPay = {
    crc16CcittFalse,
    buildPromptPayPayload,
    encodeQRVersion6M,
    renderPromptPayQrSvg,
    verifyUnlockCode,
  };
})(window);
