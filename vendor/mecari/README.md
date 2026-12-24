# Mecari engine, pinned

`mecari_wasm_wrapper.js` and `mecari_wasm_wrapper.wasm` are unmodified copies of the build served by
the official demo (https://google.github.io/mecari/) on 2026-12-23. Apache License 2.0, see `LICENSE`;
the libraries compiled into the engine are in `THIRD_PARTY.txt`, which is not from upstream.
Source: https://github.com/google/mecari. Not an official Google product.

They are kept here because the demo only ever serves its latest build: on 2026-12-23 it replaced the
engine and renamed the models, and every page that loaded them from there stopped working. The models
that go with this engine are release `models-20261223`; `scripts/mecari-files.mjs` has the URLs and
checksums. Engine and models are upgraded together, then `npm run record` and `npm test`.
