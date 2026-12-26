# On-device research

In the main web app, open Search → On-device research or Settings → On-device research. Lite needs no weights. Install MiniLM to rank a local shortlist, then add FunctionGemma for Auto. Manage models removes both model files and the WebAssembly download without removing saved papers. Browser storage can be evicted.

The separate command field stays local. Standard search still queries external services. Opening papers may load external content. The agent searches loaded and saved paper metadata only. It does not read every PDF or generate a scientific assessment.

- MiniLM Q8_0 embeds the query and up to 20 keyword-shortlisted titles and excerpts (10 when deviceMemory reports 4 GiB or less). Up to 96 document vectors stay in memory per page.
- Auto uses the stock FunctionGemma Q4_0 model to predict one tool name. Unrecognized output falls back to Find. Compare shows two source excerpts. Shortlist requires a tap for every saved record. The model cannot execute code.
- The existing LinUCB approximation personalizes For You from reading feedback, including saves. Model inference runs only for explicit local searches.
- wllama 2.3.7 (MIT, see assets/vendor/wllama-LICENSE.txt) runs one single-threaded WebAssembly worker at a time. RAM can exceed the download size. A mobile browser with WebAssembly SIMD, module workers and Cache Storage is needed for inference.

## Model sources

Pinned downloads and byte sizes live in assets/edge.js. The app retrieves them directly on request. No weights are hosted in this repository.

- [MiniLM](https://huggingface.co/second-state/All-MiniLM-L6-v2-Embedding-GGUF) Q8_0, 25,008,064 bytes
- [FunctionGemma](https://huggingface.co/unsloth/functiongemma-270m-it-GGUF) Q4_0, 241,587,424 bytes, [Gemma terms](https://ai.google.dev/gemma/terms)
- Shared runtime from jsDelivr, 2,158,740 bytes plus the bundled JS module

Run `node tests/edge.cjs` and `node tests/for-you.cjs`. For a browser smoke test, search for watermarking in Lite, install MiniLM and repeat. Add FunctionGemma and try “Compare watermarking papers”. Verify two source cards when available. Choose Shortlist, save one, reload, and remove the local models. The saved record should remain.
