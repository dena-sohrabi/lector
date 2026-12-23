"""Expose token durations without changing the model weights."""
import hashlib
from pathlib import Path
import sys
import onnx

source = Path(sys.argv[1])
if hashlib.sha256(source.read_bytes()).hexdigest() != 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478':
    raise ValueError('Expected the pinned Kokoro model_quantized.onnx file')
model = onnx.load(source)
model.graph.output.append(onnx.helper.make_tensor_value_info(
    '/encoder/Gather_output_0', onnx.TensorProto.INT64, ['tokens']))
onnx.checker.check_model(model)
onnx.save(model, Path(__file__).resolve().parents[1] / 'extension/ai/reader.onnx')
