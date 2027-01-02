"""ACE-Step 1.0 inference modules adapted from ace-step/ACE-Step (Apache-2.0).

Source revision 74121a5d8a9af2fd651ba70869e78868442f6329. The modules hold what
makes a song and read the released weights under their names; what only the training
used is left out, and its weights are not loaded. A LoRA may name such layers
(``_keys_to_ignore_on_load_unexpected``). Inference needs neither librosa nor
torchaudio. See LICENSE.txt.
"""
