# CRITICAL: Import torch and sentence_transformers before any TensorFlow / Keras
# libraries to prevent LLVM symbol collision:
# "CommandLine Error: Option 'bitcode-mdindex-threshold' registered more than once!"
try:
    import torch  # noqa: F401
    import sentence_transformers  # noqa: F401
except ImportError:
    pass
