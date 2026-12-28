# On-device research

Smart uses Auto for every on-device command. Installed PWAs and the Android web wrapper fetch the runtime and weights after startup, including on first launch after an upgrade. Browser-only visitors start setup when they open **On-device research** in Settings or Search. No model picker is needed. The total download is about 269 MB. Use Wi-Fi when possible.

Completed files are reused on the next launch. A failed file restarts from its beginning. Recovery runs on reconnection, reopening the panel or restarting the installed app. When Data Saver is detected, use Resume setup to override it. Pausing or removing downloads persists until Resume setup. Browser storage can also be evicted.

The separate command field stays local. Standard search still queries external services. Opening papers may load external content. The agent searches loaded and saved paper metadata only. It does not read every PDF or generate a scientific assessment.

- MiniLM Q8_0 embeds the query and up to 20 keyword-shortlisted titles and excerpts (10 when deviceMemory reports 4 GiB or less). Up to 96 document vectors stay in memory per page.
- Auto uses the stock FunctionGemma Q4_0 model to predict one tool name. If routing is unavailable or unrecognized, the local fallback handles explicit compare and save requests and defaults to search. Compare shows two source excerpts. Shortlist requires a tap for every saved record. The model cannot execute code.
- The existing LinUCB approximation personalizes For You from reading feedback, including saves. Model inference runs only for explicit local searches.
- wllama 2.3.7 (MIT, see assets/vendor/wllama-LICENSE.txt) runs one single-threaded WebAssembly worker at a time. RAM can exceed the download size. A mobile browser with WebAssembly SIMD, module workers and Cache Storage is needed for inference.

## Model sources

Pinned downloads and byte sizes live in assets/edge.js. The app retrieves them directly during setup. No weights are hosted in this repository.

- [MiniLM](https://huggingface.co/second-state/All-MiniLM-L6-v2-Embedding-GGUF) Q8_0, 25,008,064 bytes
- [FunctionGemma](https://huggingface.co/unsloth/functiongemma-270m-it-GGUF) Q4_0, 241,587,424 bytes, [Gemma terms](https://ai.google.dev/gemma/terms)
- Shared runtime from jsDelivr, 2,158,740 bytes plus the bundled JS module

Run `node tests/edge.cjs`, `node tests/for-you.cjs` and `python scripts/test_smart.py`. The browser test uses short fixtures for setup and failed inference. For real inference, open On-device research and wait for both downloads. Try “Compare watermarking papers”, then “Save watermarking papers”. Confirm a single save, reopen the app and verify that the library and downloaded files are still available.

## Explain simply

Scholar → Brief has an **Explain simply** card. Qwen3-0.6B writes a short explanation from the title and abstract, on the device. The reader picks New, Student or Expert; the choice is remembered, and topics the reader follows are mentioned to the model only when the paper itself contains them. The last 40 explanations are kept for offline reading.

- Setup starts only after a tap: 382 MB for the model and 10 MB for wllama 4.1.0. An interrupted download continues. Remove the model deletes both.
- A sentence with a number, acronym or technical name that the abstract does not contain is not shown. This does not catch every mistake, and the card says so.
- wllama 4.1.0 uses the GPU when the browser offers it, and one processor thread otherwise. The older 2.3.7 runtime above needed about three times as long for the same model.
- The idea to use this model came from llm.asm. That engine itself is x86-64 Linux only, so it cannot run in a browser or on a phone.

Source: [Qwen3-0.6B](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF) Q4_0, 382,156,480 bytes, Apache 2.0, pinned in assets/explain.js.

Run `node tests/explain.cjs` and `python scripts/test_explain.py`. `python scripts/try_explain.py` downloads the real model and prints explanations of papers from the feed; the workflow "Explain simply with the real model" runs it on every change.
