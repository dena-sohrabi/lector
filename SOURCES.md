# Source and licensing notes

Lector is distributed under GPL-3.0-only. The readable extension sources, installation instructions and packaging script are in this repository. Open the corresponding release tag when inspecting a specific ZIP. No build step or external runtime download is needed.

## Speech synthesis

- [Kokoro-82M by hexgrad](https://huggingface.co/hexgrad/Kokoro-82M) and the [pinned ONNX export](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231) use the [Apache 2.0 license](extension/ai/Apache-2.0.txt). The five English embeddings are unmodified. The vocabulary comes from the tokenizer. Lector exposes the existing duration tensor as a second output of the quantized model to align highlights. To recreate it, install Python's `onnx` package and run `python3 scripts/model.py path/to/model_quantized.onnx` with the pinned file.
- [ONNX Runtime Web 1.31.1](https://www.npmjs.com/package/onnxruntime-web/v/1.31.1) supplies the WASM runtime and JavaScript loader, distributed under the [MIT license](extension/ai/ORT-LICENSE.txt). See the [runtime source](https://github.com/microsoft/onnxruntime).

## Pronunciation

The [espeak-phonemizer 0.1.2 source and build scripts](https://github.com/bernardoviotti/espeak-phonemizer/tree/4ff1fa8eb45d746f3670d17f75edb2b21d842d32) use [eSpeak NG and ucd-tools at revision 724808c](https://github.com/espeak-ng/espeak-ng/tree/724808c5a83f9ef95fdd0db886ba7ba537ff224a). Both the wrapper and engine are covered by GPLv3. See the [upstream notices](extension/ai/espeak/THIRD_PARTY_NOTICES.md) and [build instructions](extension/ai/espeak/BUILDING.md).

To rebuild the upstream assets with the toolchain listed in those instructions, run

```sh
git clone https://github.com/bernardoviotti/espeak-phonemizer.git
cd espeak-phonemizer
git checkout 4ff1fa8eb45d746f3670d17f75edb2b21d842d32
git submodule update --init
npm run build
```

The packaged WASM files, shared core data, manifest and English dictionary bucket come from [the 0.1.2 package](https://www.npmjs.com/package/espeak-phonemizer/v/0.1.2). Lector includes only the data buckets it needs. Its modified wrapper in `extension/ai/espeak/src/espeak.mjs` removes the network fallback. The adapter in `extension/ai/phonemizer.mjs` selects the local British or American voice rules. The speech engine does not fetch remote code or data.
