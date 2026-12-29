const STOP_WORDS = new Set(
  "a an and are as at be by can do does for from had has have how i in is it its me my of on or that the their there they this to was we were what when where which who why will with you your".split(" ")
);

export function tokenize(text) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words
    .filter((word) => !STOP_WORDS.has(word))
    .map((word) => (word.length > 3 ? word.replace(/(?<!s)s$/, "") : word));
}

export function splitSentences(text) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}"'(])/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function splitLongSentence(sentence, maxWords) {
  const words = sentence.split(" ");
  const parts = [];
  for (let i = 0; i < words.length; i += maxWords) {
    parts.push(words.slice(i, i + maxWords).join(" "));
  }
  return parts;
}

export function chunkPages(pages, maxWords = 90) {
  const chunks = [];
  for (const { page, text } of pages) {
    const sentences = splitSentences(text).flatMap((s) => splitLongSentence(s, maxWords));
    let current = [];
    let count = 0;
    for (const sentence of sentences) {
      const size = sentence.split(" ").length;
      if (count + size > maxWords && current.length) {
        chunks.push({ id: chunks.length, page, text: current.join(" ") });
        const last = current.at(-1);
        const overlap = last.split(" ").length;
        const keep = current.length > 1 && overlap + size <= maxWords;
        current = keep ? [last] : [];
        count = keep ? overlap : 0;
      }
      current.push(sentence);
      count += size;
    }
    if (current.length) {
      chunks.push({ id: chunks.length, page, text: current.join(" ") });
    }
  }
  return chunks;
}

export class KeywordIndex {
  constructor(texts, k1 = 1.4, b = 0.75) {
    this.k1 = k1;
    this.b = b;
    this.docs = texts.map((text) => {
      const counts = new Map();
      const tokens = tokenize(text);
      for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
      return { counts, length: tokens.length };
    });
    const total = this.docs.reduce((sum, doc) => sum + doc.length, 0);
    this.averageLength = total / Math.max(this.docs.length, 1) || 1;
    this.frequency = new Map();
    for (const { counts } of this.docs) {
      for (const token of counts.keys()) {
        this.frequency.set(token, (this.frequency.get(token) ?? 0) + 1);
      }
    }
  }

  scores(query) {
    const tokens = [...new Set(tokenize(query))];
    return this.docs.map(({ counts, length }) =>
      tokens.reduce((score, token) => {
        const tf = counts.get(token);
        if (!tf) return score;
        const df = this.frequency.get(token);
        const idf = Math.log(1 + (this.docs.length - df + 0.5) / (df + 0.5));
        const norm = this.k1 * (1 - this.b + (this.b * length) / this.averageLength);
        return score + (idf * tf * (this.k1 + 1)) / (tf + norm);
      }, 0)
    );
  }
}

export function cosine(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA && normB ? dot / Math.sqrt(normA * normB) : 0;
}

function rank(scores) {
  return scores
    .map((score, id) => ({ id, score }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ id }) => id);
}

export function fuseRankings(scoreLists, k = 60) {
  const fused = new Map();
  for (const scores of scoreLists) {
    rank(scores).forEach((id, position) => {
      fused.set(id, (fused.get(id) ?? 0) + 1 / (k + position + 1));
    });
  }
  return [...fused].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
}

export function hybridSearch({ query, queryVector, chunks, vectors, keywordIndex, limit = 4 }) {
  const keyword = keywordIndex.scores(query);
  const semantic = vectors.map((vector) => cosine(queryVector, vector));
  return fuseRankings([keyword, semantic])
    .slice(0, limit)
    .map(({ id, score }) => ({
      ...chunks[id],
      score,
      keyword: keyword[id],
      semantic: semantic[id],
    }));
}

export function hasEvidence(results, minSemantic = 0.3) {
  return results.some(({ semantic }) => semantic >= minSemantic);
}

export function locateAnswer(text, answer) {
  const letters = [...answer.replace(/\s+/g, "")];
  if (!letters.length) return null;
  const pattern = letters.map((c) => c.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")).join("\\s*");
  const match = new RegExp(pattern, "iu").exec(text);
  return match ? { start: match.index, end: match.index + match[0].length } : null;
}
