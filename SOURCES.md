# Source and licensing notes

Lector is distributed under GPL-3.0-only. The readable extension sources, installation instructions and packaging script are in this repository. Open the corresponding release tag when inspecting a specific ZIP. The English reader runs directly from the extension directory.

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

## Optional local translation for Radian

The installer fetches [NLLB-200 distilled 600M](https://huggingface.co/facebook/nllb-200-distilled-600M) using a [quantized CTranslate2 conversion](https://huggingface.co/JustFrederik/nllb-200-distilled-600M-ct2-int8). The model is licensed CC BY-NC 4.0 and intended for research. This is a personal, noncommercial preview. Translation quality varies by language and passage.

Earlier preview builds used [Piper](https://github.com/OHF-Voice/piper1-gpl) and [Piper voices](https://huggingface.co/rhasspy/piper-voices) for the alternate Persian voice (Ganji Adabi), Arabic (Kareem), Spanish (Davefx), French (Siwis) and German (Thorsten). Each voice has its own model card. See languages/assets.json for exact upstream files, revisions, checksums and card locations. Model weights and the Python runtime are downloaded separately from the extension.


Persian prose uses [Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B) in the [Unsloth Q4_K_M format](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF) with a locally installed [llama.cpp](https://github.com/ggml-org/llama.cpp). The previous Persian narrator was [Piper Gyro, fa_IR](https://huggingface.co/rhasspy/piper-voices/tree/main/fa/fa_IR/gyro/medium). Alternatives included Ganji and [Mana Persian Piper](https://huggingface.co/MahtaFetrat/Mana-Persian-Piper). A [Persian ezafe classifier](https://huggingface.co/abreza/persian-ezafe-albert) marked the spoken links between words. Consult the respective model cards before redistributing any of the weights.

The language helper uses [Awesome Align, quantized ONNX](https://huggingface.co/cstr/awesome-align-onnx-int8) to relate English and translated words. The helper downloads its own model files during installation. The files and integrity hashes are listed in languages/assets.json.

The Radian pane uses [Allo by Josh Puckett](https://github.com/joshpuckett/allo) with [Vazirmatn by Saber Rastikerdar](https://github.com/rastikerdar/vazirmatn) for Persian characters. The font files and their SIL Open Font Licenses are included under fonts/.
