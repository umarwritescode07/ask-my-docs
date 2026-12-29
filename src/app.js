import { KeywordIndex, chunkPages, hasEvidence, hybridSearch, locateAnswer } from "./search.js";
import { embed, loadEmbedder, loadReader, readAnswer, readFile } from "./models.js";
import { sample } from "./sample.js";

const $ = (id) => document.getElementById(id);
const state = { chunks: [], vectors: [], keywordIndex: null, busy: false };

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function setStatus(text, isError = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", isError);
}

function setBusy(busy) {
  state.busy = busy;
  $("file").disabled = busy;
  $("sample").disabled = busy;
  $("question").disabled = busy || !state.chunks.length;
  $("ask").disabled = busy || !state.chunks.length;
  for (const button of $("suggestions").children) button.disabled = busy;
}

async function run(task) {
  if (state.busy) return;
  setBusy(true);
  try {
    await task();
  } catch (error) {
    console.error(error);
    setStatus(`Something went wrong: ${error.message}`, true);
  } finally {
    setBusy(false);
  }
}

async function openDocument(name, pages, questions = []) {
  const chunks = chunkPages(pages);
  if (!chunks.length) throw new Error("no readable text was found. Scanned PDFs are not supported.");
  await loadEmbedder((percent) => setStatus(`Downloading search model: ${percent}%`));
  const vectors = [];
  for (const chunk of chunks) {
    setStatus(`Reading passage ${vectors.length + 1} of ${chunks.length}`);
    vectors.push(await embed(chunk.text));
  }
  await loadReader((percent) => setStatus(`Downloading answer model: ${percent}%`));
  state.chunks = chunks;
  state.vectors = vectors;
  state.keywordIndex = new KeywordIndex(chunks.map((chunk) => chunk.text));
  $("document").textContent = name;
  $("results").replaceChildren();
  $("suggestions").replaceChildren(
    ...questions.map((question) => {
      const button = element("button", "chip", question);
      button.type = "button";
      button.addEventListener("click", () => {
        $("question").value = question;
        run(() => ask(question));
      });
      return button;
    })
  );
  setStatus(`Ready. ${chunks.length} passages from ${pages.length} pages.`);
}

function renderPassage(result, answer) {
  const card = element("li", "passage");
  const text = element("p");
  const span = answer && locateAnswer(result.text, answer);
  if (span) {
    text.append(
      result.text.slice(0, span.start),
      element("mark", "", result.text.slice(span.start, span.end)),
      result.text.slice(span.end)
    );
  } else {
    text.textContent = result.text;
  }
  const match = Math.round(Math.max(result.semantic, 0) * 100);
  card.append(element("span", "page", `Page ${result.page} · ${match}% meaning match`), text);
  return card;
}

async function ask(question) {
  setStatus("Searching");
  const results = hybridSearch({ ...state, query: question, queryVector: await embed(question) });
  const best = hasEvidence(results) ? await readAnswer(question, results.slice(0, 3)) : null;
  const output = [];
  if (best) {
    const span = locateAnswer(best.passage.text, best.answer);
    const answer = span ? best.passage.text.slice(span.start, span.end) : best.answer;
    output.push(element("p", "answer", answer));
    output.push(element("p", "source", `From page ${best.passage.page}`));
  } else {
    output.push(element("p", "answer", "I could not find this in the document."));
  }
  const list = element("ol", "passages");
  const ordered = best ? [best.passage, ...results.filter((r) => r.id !== best.passage.id)] : results;
  list.append(...ordered.map((r) => renderPassage(r, r.id === best?.passage.id ? best.answer : "")));
  if (ordered.length) output.push(element("h2", "", "Closest passages"), list);
  $("results").replaceChildren(...output);
  setStatus("Done");
}

$("file").addEventListener("change", ({ target }) => {
  const [file] = target.files;
  if (file) run(async () => openDocument(file.name, await readFile(file)));
  target.value = "";
});

$("sample").addEventListener("click", () =>
  run(() => openDocument(sample.name, sample.pages, sample.questions))
);

$("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const question = $("question").value.trim();
  if (question) run(() => ask(question));
});
