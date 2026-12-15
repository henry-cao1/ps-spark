# PS Spark 1.7.2 — Windows & macOS

A Photoshop (UXP) panel for AI image generation and editing: text-to-image, reference-guided
variations, inpainting, outpainting, object removal, cutout, layer decomposition, batch processing
and history — all without leaving Photoshop.

Licensed under **AGPL-3.0**. Not an Adobe product; not affiliated with or endorsed by Adobe.

## Downloads

| Platform | Package | Default UI |
|---|---|---|
| Windows 10/11 | `PS-Spark-1.7.2-en-win-2026-12-15.zip` | English |
| macOS | `PS-Spark-1.7.2-mac-2026-12-15.zip` | English |

The language can be switched at runtime under Settings ▸ Language.

## What's new since 1.7.1

- **Drop-in transparent layers for Split (Decompose)** — when the selected model supports native
  alpha (`nano-banana-3`, `gpt-image-2.6`, `gpt-image-2.5`, `gpt-image-2.5-flare`,
  `gpt-image-2.5-sunburst`, `gpt-image-2`), element layers are requested as true transparent PNGs
  and placed directly with their native alpha — no more color-keying that leaves a colored halo
  around edges. Models without alpha support keep the solid magenta background + color-key path.
  If the model returns an opaque image anyway, the plugin says so ("模型未给透明底") instead of
  keying anyway.
- **`gpt-image-2.6` is the default and supports transparency** — verified against both
  `/v1/images/generations` and `/v1/images/edits`; it now uses the transparent drop path.
- **Network policy module (`net.js`)** — requests go direct first; only real network errors fall
  back to the optional local helper proxy (`127.0.0.1:18765`). HTTP 4xx/5xx business errors never
  trigger a downgrade. Environment self-check reports whether a local proxy was detected.
- **Fixed multipart uploads** — the multipart boundary token contained a space, which made the
  server reject `/v1/images/edits` with `HTTP 400 Parameter data type error`. Boundaries are now
  token-safe, so transparent Split/Edit works reliably through both direct and proxy routes.
- **Environment self-check** — 6 read-only checks (Photoshop version, image service, network /
  local proxy, API key, text service, local ComfyUI / history folder), a first-run prompt after
  install or upgrade, and "Copy diagnostics" with keys masked.
- **Batch processing tab** — input from a folder, a CSV (with placeholder columns and `a|b`
  Cartesian expansion), or a product matrix; choose the tool and model right in the batch page;
  runs serially, a failed item does not stop the rest, results are written with `{index}` /
  `{name}` / `{{column}}` naming.
- **Split blueprint fix** — manual blueprint entry now starts with an element row, and a run with
  only the background layer checked is blocked with a clear hint (previously the single visible row
  was the background layer, so the instruction was ignored and only a background image was made).
- `nano-banana-pro` was tested and does **not** return an alpha channel, so it stays on the
  magenta color-key path.

## Features

- **Generate** — text to image, similar image from a reference, batch variations
- **Edit** — local redraw, outpaint, erase, cutout, recolor, retouch, art fusion, composite
- **Decompose** — split one image into separate layers; each element keeps its original
  position and scale, with a transparent background
- **Batch** — folder / CSV / matrix, run unattended with per-item results
- **History** — browse past results, insert as a layer, rerun
- **Local ComfyUI (optional)** — run supported workflows on your own machine; cloud features
  do not depend on it
- **Bilingual UI** — English and Chinese, switchable at runtime

## Requirements

- Photoshop 24.4+ with Developer Mode enabled for sideloading (see `INSTALL-Windows.txt` or
  `INSTALL-macOS.txt`)
- An API key for the image service; keys are stored per machine and are not carried across
  installs
