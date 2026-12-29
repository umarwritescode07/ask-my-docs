import test from "node:test";
import assert from "node:assert/strict";
import {
  KeywordIndex,
  chunkPages,
  cosine,
  fuseRankings,
  hasEvidence,
  hybridSearch,
  locateAnswer,
  splitSentences,
  tokenize,
} from "../src/search.js";

test("tokenize drops stop words and plural endings", () => {
  assert.deepEqual(tokenize("How are the Laptops borrowed?"), ["laptop", "borrowed"]);
});

test("splitSentences keeps decimals together", () => {
  assert.deepEqual(splitSentences("It costs 2.5 dollars. Pay at the desk."), [
    "It costs 2.5 dollars.",
    "Pay at the desk.",
  ]);
});

test("chunkPages respects the word limit and keeps page numbers", () => {
  const text = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} has six words.`).join(" ");
  const chunks = chunkPages([{ page: 1, text }, { page: 2, text: "Last page." }], 40);
  assert.ok(chunks.every((chunk) => chunk.text.split(" ").length <= 40));
  assert.equal(chunks.at(-1).page, 2);
  assert.deepEqual(chunks.map((chunk) => chunk.id), chunks.map((_, i) => i));
});

test("chunkPages splits a sentence that is longer than the limit", () => {
  const text = Array.from({ length: 100 }, () => "word").join(" ");
  const chunks = chunkPages([{ page: 1, text }], 40);
  assert.deepEqual(chunks.map((chunk) => chunk.text.split(" ").length), [40, 40, 20]);
});

test("KeywordIndex ranks the matching text first", () => {
  const scores = new KeywordIndex(["cats sleep all day", "laptops are due in three days"]).scores("laptop");
  assert.equal(scores[0], 0);
  assert.ok(scores[1] > 0);
});

test("cosine handles equal, opposite and empty vectors", () => {
  assert.equal(cosine([1, 0], [1, 0]), 1);
  assert.equal(cosine([1, 0], [-1, 0]), -1);
  assert.equal(cosine([0, 0], [1, 0]), 0);
});

test("fuseRankings rewards agreement between rankings", () => {
  const fused = fuseRankings([[3, 2, 0], [0, 2, 3]]);
  assert.equal(fused[0].id, 1);
});

test("hybridSearch returns the best chunk and flags missing evidence", () => {
  const chunks = [
    { id: 0, page: 1, text: "Laptops can be borrowed for three days." },
    { id: 1, page: 2, text: "The garden closes at sunset." },
  ];
  const search = (query, queryVector) =>
    hybridSearch({
      query,
      queryVector,
      chunks,
      vectors: [[1, 0, 0], [0, 1, 0]],
      keywordIndex: new KeywordIndex(chunks.map((chunk) => chunk.text)),
    });
  const found = search("borrow a laptop", [0.9, 0.1, 0]);
  assert.equal(found[0].id, 0);
  assert.equal(hasEvidence(found), true);
  assert.equal(hasEvidence(search("volcano", [0, 0, 1])), false);
});

test("locateAnswer finds text that the model spaced differently", () => {
  const text = "Late returns cost $2.50 (per day).";
  const span = locateAnswer(text, "$ 2. 50 ( per day )");
  assert.equal(text.slice(span.start, span.end), "$2.50 (per day)");
  assert.equal(locateAnswer(text, "free"), null);
});
