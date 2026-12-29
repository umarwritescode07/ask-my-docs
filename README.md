# Ask My Docs

Ask questions about a PDF or text file and get a short answer with the exact passage it came from. The AI models run inside the browser tab, so there is no server, no API key, and the document never leaves your device.

**[Try the live demo](https://umarwritescode07.github.io/ask-my-docs/)**

The first run downloads about 90 MB of models. After that they load from the browser cache.

## How it works

1. **Read:** PDF.js extracts the text of each page.
2. **Split:** the text is cut into passages of up to 90 words, with a one-sentence overlap where it fits.
3. **Search:** every question runs through two searches. BM25 matches keywords, and MiniLM embeddings match meaning.
4. **Combine:** Reciprocal Rank Fusion merges both rankings.
5. **Answer:** DistilBERT reads the top three passages and picks the answer, which is highlighted in the source text.
6. **Refuse:** if no passage is close enough in meaning, the app says it could not find the answer.

## Built with

- JavaScript modules, with no framework and no build step
- [Transformers.js](https://github.com/huggingface/transformers.js) running `all-MiniLM-L6-v2` and `distilbert-base-cased-distilled-squad`
- [PDF.js](https://github.com/mozilla/pdf.js)
- BM25, cosine similarity and rank fusion written from scratch in `src/search.js`

## Run it locally

You need Node.js 22 or newer.

```bash
git clone https://github.com/umarwritescode07/ask-my-docs.git
cd ask-my-docs
npm start
```

Run the tests with `npm test`.

## Limits

- English documents only
- Scanned PDFs are not supported, because they contain images instead of text
- Answers are copied from the document, so it cannot summarize or combine facts from several places
