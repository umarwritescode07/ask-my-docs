import { env, pipeline } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";
import * as pdfjs from "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs";

env.allowLocalModels = false;
pdfjs.GlobalWorkerOptions.workerSrc =
  "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";

const loaded = new Map();

function load(task, model, onProgress) {
  if (!loaded.has(task)) {
    const request = pipeline(task, model, {
      dtype: "q8",
      progress_callback: ({ status, file, progress }) => {
        if (status === "progress" && file?.endsWith(".onnx")) onProgress(Math.round(progress));
      },
    });
    request.catch(() => loaded.delete(task));
    loaded.set(task, request);
  }
  return loaded.get(task);
}

export const loadEmbedder = (onProgress = () => {}) =>
  load("feature-extraction", "Xenova/all-MiniLM-L6-v2", onProgress);

export const loadReader = (onProgress = () => {}) =>
  load("question-answering", "Xenova/distilbert-base-cased-distilled-squad", onProgress);

export async function embed(text) {
  const model = await loadEmbedder();
  const output = await model(text, { pooling: "mean", normalize: true });
  return Array.from(output.data);
}

export async function readAnswer(question, passages) {
  const model = await loadReader();
  let best = null;
  for (const passage of passages) {
    const { answer, score } = await model(question, passage.text);
    const weighted = score * Math.max(passage.semantic, 0);
    if (answer.trim() && (!best || weighted > best.weighted)) {
      best = { answer: answer.trim(), score, weighted, passage };
    }
  }
  return best;
}

export async function readFile(file) {
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    return [{ page: 1, text: await file.text() }];
  }
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = [];
  for (let page = 1; page <= pdf.numPages; page++) {
    const content = await (await pdf.getPage(page)).getTextContent();
    const text = content.items.map((item) => item.str + (item.hasEOL ? "\n" : "")).join("");
    if (text.trim()) pages.push({ page, text });
  }
  return pages;
}
