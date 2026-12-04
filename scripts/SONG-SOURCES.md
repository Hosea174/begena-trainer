The 120 `nigat-*` scores come from Nigat Systems' Begena 1.3 score book.

- APK package: `com.nigatsystems.ye_begena_mezmuroch`
- APK SHA-256: `7af53548691e21fd71ca00101a0722e1c2203847f7b537554225a8d6cf1c514b`
- Its resource string pool points to https://yealem.nigatsystems.com/ye_begena_mezmuroch/config.json
- That configuration's `app.ebook_pdf_url` points to https://yealem.nigatsystems.com/ye_begena_mezmuroch/BegenaKirarMezmursV1.pdf
- PDF SHA-256: `edf09b7266f5e802ab1ab74fde090a293b1108c7eafebae1fc0c82b0e649aab0`
- Retrieved December 4, 2026. 294 pages, 120 indexed scores.

REA safely extracted the APK, evidence `ev_bd3fbbdd24013c24631bbe6710cc5284a26f2d1f1ffba70c824c99c6be23c467`. Python independently decoded its Android resource string pool; pypdf extracted the downloaded book. The APK was not executed. JADX analysis was unavailable because the REA server has no configured JADX JAR.

Run `python scripts/extract-songs.py /path/to/BegenaKirarMezmursV1.pdf` with pypdf installed to regenerate `src/data/nigat-songs.json`.

Only the explicitly labelled begena sections are playable. Krar numbers and lyric repetition marks outside those sections are excluded. Source dashes are treated as phrase separators, not measured rests. Explicit line repeat annotations `(2x)`, `(3)`, or `/2/` expand the written line. The raw notation, complete heading, and PDF page remain in every source record for review. Source annotations are not a precise rhythmic transcription; playback uses the trainer's regular practice pulse. Lyrics are not automatically aligned to notes. Latin titles are approximate transliterations generated for English search, not translations.
