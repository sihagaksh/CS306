/**
 * parser.js
 * Parses an input word for Step Automaton simulation.
 *
 * Supported token syntax:
 *   - `1`              → empty action token
 *   - `a`              → single symbol token  (any identifier not starting with ⟨ or step)
 *   - `⟨|b,c|⟩`        → step token (unicode angle brackets)
 *   - `step(b,c)`      → step token (ASCII alternative)
 *   - `<|b,c|>`        → step token (ASCII angle bracket alternative)
 *
 * Returns: Array<{type, value}>
 *   type ∈ {"symbol", "step", "empty"}
 *   value: string (for symbol/empty) | [{symbol, count}] (for step)
 */

const STEP_UNICODE_RE = /⟨\|([^|]*)\|⟩/y;
const STEP_ASCII_RE   = /step\(([^)]*)\)/iy;
const STEP_ANGLE_RE   = /<\|([^|]*)\|>/y;
const SYMBOL_RE       = /[a-zA-Z_][a-zA-Z0-9_]*/y;
const DIGIT_RE        = /[0-9]+/y;
const WS_RE           = /\s+/y;

/**
 * Parse input text into a list of tokens.
 * @param {string} text
 * @returns {{type:string, value:any}[]}
 */
export function parseInput (text) {
  text = text.normalize('NFC');
  const tokens = [];
  let pos = 0;

  while (pos < text.length) {
    // Skip whitespace
    WS_RE.lastIndex = pos;
    const ws = WS_RE.exec(text);
    if (ws) { pos += ws[0].length; continue; }

    // Skip commas/dots used as separators
    if (text[pos] === ',' || text[pos] === '.' || text[pos] === '·') { pos++; continue; }

    // Unicode step ⟨|...|⟩
    STEP_UNICODE_RE.lastIndex = pos;
    const su = STEP_UNICODE_RE.exec(text);
    if (su) {
      tokens.push({ type: 'step', value: parseMultiset(su[1]) });
      pos += su[0].length;
      continue;
    }

    // ASCII <|...|>
    STEP_ANGLE_RE.lastIndex = pos;
    const sa = STEP_ANGLE_RE.exec(text);
    if (sa) {
      tokens.push({ type: 'step', value: parseMultiset(sa[1]) });
      pos += sa[0].length;
      continue;
    }

    // step(...) keyword form
    STEP_ASCII_RE.lastIndex = pos;
    const sk = STEP_ASCII_RE.exec(text);
    if (sk) {
      tokens.push({ type: 'step', value: parseMultiset(sk[1]) });
      pos += sk[0].length;
      continue;
    }

    // Symbol or keyword
    SYMBOL_RE.lastIndex = pos;
    const sym = SYMBOL_RE.exec(text);
    if (sym) {
      const word = sym[0];
      if (word === '1') {
        tokens.push({ type: 'empty', value: '1' });
      } else {
        tokens.push({ type: 'symbol', value: word });
      }
      pos += word.length;
      continue;
    }

    // Single character that is digit 1
    if (text[pos] === '1') {
      tokens.push({ type: 'empty', value: '1' });
      pos++;
      continue;
    }

    // Single character symbol fallback (e.g. greek letters, single chars)
    const ch = text[pos];
    if (ch && ch.trim().length > 0 && !/[()[\]{}|<>]/.test(ch)) {
      tokens.push({ type: 'symbol', value: ch });
      pos++;
      continue;
    }

    // Unknown character — skip with warning
    console.warn(`Skipping unknown character '${text[pos]}' at position ${pos}`);
    pos++;
  }

  return tokens;
}

/**
 * Parse the interior of a step bracket: "b, c, b" → [{symbol:'b',count:2},{symbol:'c',count:1}]
 * @param {string} inner
 */
function parseMultiset (inner) {
  const counts = new Map();
  const parts = inner.split(',').map(s => s.trim()).filter(Boolean);
  for (const part of parts) {
    const sym = part.trim();
    if (!sym) continue;
    counts.set(sym, (counts.get(sym) ?? 0) + 1);
  }
  return [...counts.entries()].map(([symbol, count]) => ({ symbol, count }));
}

/**
 * Validate tokens against an automaton's alphabet.
 * Returns array of error strings (empty if valid).
 */
export function validateTokens (tokens, alphabet) {
  const errors = [];
  const alphaSet = new Set(alphabet);
  for (const t of tokens) {
    if (t.type === 'symbol') {
      if (alphaSet.size > 0 && !alphaSet.has(t.value)) {
        errors.push(`Symbol '${t.value}' is not in the alphabet [${alphabet.join(', ')}]`);
      }
    } else if (t.type === 'step') {
      for (const { symbol } of t.value) {
        if (alphaSet.size > 0 && !alphaSet.has(symbol)) {
          errors.push(`Symbol '${symbol}' in step is not in the alphabet [${alphabet.join(', ')}]`);
        }
      }
    }
  }
  return errors;
}
