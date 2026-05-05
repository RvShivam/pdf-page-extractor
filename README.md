<div align="center">

# 📄 PDF Page Selector

**A privacy-first Chrome Extension to extract, reorder, rotate, and batch-download PDF pages — entirely in your browser.**

[![Version](https://img.shields.io/badge/version-1.1.0-4a90e2?style=flat-square)](https://github.com/yourusername/pdf-page-selector)
[![License: CC BY-NC 4.0](https://img.shields.io/badge/License-CC%20BY--NC%204.0-lightgrey?style=flat-square)](LICENSE)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-green?style=flat-square)](https://developer.chrome.com/docs/extensions/mv3/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen?style=flat-square)](CONTRIBUTING.md)

No uploads. No servers. No cost. Everything stays on your machine.

</div>

---

## ✨ Features

### v1.0 — Core
| Feature | Description |
|---|---|
| 🔍 **Auto-detection** | Automatically detects PDFs open in the active tab |
| ✂️ **Flexible selection** | Natural syntax: `1, 3, 5-8, 10` — pages and ranges |
| ⚡ **Vector-quality output** | Uses `pdf-lib` for direct page-stream copying — no rasterization, no quality loss |
| 🔒 **Encrypted PDFs** | Inline password prompt for password-protected files |
| 🧠 **Memory-safe** | Batched processing prevents crashes on large PDFs |
| 🚫 **Zero data sharing** | All processing is 100% client-side |

### v1.1 — Enhanced
| Feature | Description |
|---|---|
| ⠿ **Drag-and-drop reorder** | Reorder pages visually before downloading |
| 🔄 **Per-page rotation** | Rotate any page 90°/180°/270° with live thumbnail preview |
| 📦 **Batch processing** | Queue multiple PDFs and download all as a single ZIP |
| 💾 **Saved presets** | Save and recall common page-selection patterns |
| 🏷️ **Custom filename** | Name your output file before downloading |

---

## 📸 Screenshots

> _Add screenshots here after publishing_

---

## 🚀 Installation

### Option A — Developer Mode (local, free)

> No Chrome Web Store account or fee required.

1. Clone or download this repository
   ```bash
   git clone https://github.com/yourusername/pdf-page-selector.git
   ```
2. Open Chrome and navigate to `chrome://extensions`
3. Enable **Developer mode** (toggle, top-right corner)
4. Click **Load unpacked** → select the `pdf-page-selector/` directory
5. The extension icon will appear in your Chrome toolbar

### Option B — Chrome Web Store

> _Coming soon_

---

## 📖 Usage

### Basic extraction

1. Open any PDF in a Chrome tab (e.g. `https://example.com/report.pdf`)
2. Click the **PDF Page Selector** icon in the toolbar
3. Type your page selection in the input box
4. Review the page cards — each selected page appears as a draggable card with a thumbnail
5. Optionally enter a custom filename
6. Click **Download Pages** — the extracted PDF downloads automatically

### Page selection syntax

| Input | Pages extracted |
|---|---|
| `3` | Page 3 only |
| `1, 4, 7` | Pages 1, 4, and 7 |
| `5-8` | Pages 5, 6, 7, 8 (inclusive) |
| `1, 3, 5-8, 10` | Pages 1, 3, 5, 6, 7, 8, 10 |

### Reordering pages (v1.1)

Drag the **⠿** handle on any page card to reorder it. The output PDF will follow the card order, not the original document order.

### Rotating pages (v1.1)

Each card has **↺** (counter-clockwise) and **↻** (clockwise) buttons. Rotation is applied directly to the output PDF using `pdf-lib` — the original file is not modified.

### Batch processing (v1.1)

1. Click the **Batch** tab
2. Enter a PDF URL and page selection, then click **+ Add to Queue**
3. Repeat for as many PDFs as needed
4. Click **Process All & Download ZIP**

Each item shows its status (`pending → working → done / error`). The ZIP is assembled in-browser with no external calls.

### Saved presets (v1.1)

Type a preset name in the field beside 💾, then click 💾 to save the current page selection. Presets persist across browser sessions via `chrome.storage.local`. Click a preset pill to load it; click **×** to delete it.

---

## 🏗️ Architecture

```
pdf-page-selector/
├── manifest.json               # Manifest V3 config
├── icons/                      # 16 / 32 / 48 / 128 px icons
├── popup/
│   ├── popup.html              # UI: 4 states + tab bar
│   ├── popup.css               # Design system + v1.1 styles
│   └── popup.js                # All logic (~500 lines, 16 sections)
├── content/
│   └── content.js              # PDF detection + byte proxy
├── background/
│   └── service-worker.js       # Minimal MV3 service worker
└── lib/
    ├── pdf-lib.min.js           # Extraction engine (v1.17.1)
    ├── pdf.min.js               # PDF.js — rendering & encryption (v3.11.174)
    ├── pdf.worker.min.js        # PDF.js worker
    └── fflate.min.js            # ZIP creation for batch mode (v0.8.2)
```

### How extraction works

```
User types pages → parsePageInput() → pageCards[] (with rotation)
                                            ↓
                                   pdf-lib.copyPages()   ← raw stream copy, no canvas
                                            ↓
                                   page.setRotation()    ← rotation applied
                                            ↓
                                   PDFDocument.save()
                                            ↓
                                   chrome.downloads.download()
```

> **Why `pdf-lib` instead of jsPDF?**  
> The common `PDF.js → Canvas → jsPDF` pipeline re-encodes pages as rasterized images, destroying vector graphics, making text non-selectable, and inflating file size 5–20×. `pdf-lib` copies raw page object streams directly, preserving full fidelity.

### Memory management

Pages are processed in **batches of 10** with an event-loop yield between each batch. This prevents holding more than ~150 MB of data in memory simultaneously, which would crash on lower-end devices when handling 100-page PDFs.

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Extension framework | Chrome Manifest V3 |
| PDF extraction | [`pdf-lib`](https://github.com/Hopding/pdf-lib) v1.17.1 |
| PDF rendering / thumbnails | [`PDF.js`](https://mozilla.github.io/pdf.js/) v3.11.174 |
| ZIP assembly | [`fflate`](https://github.com/101arrowz/fflate) v0.8.2 |
| UI | Vanilla JS + CSS (no framework) |
| Persistence | `chrome.storage.local` |

---

## 🔐 Permissions

| Permission | Purpose |
|---|---|
| `activeTab` | Read the URL of the current tab |
| `tabs` | Query the active tab |
| `downloads` | Trigger PDF / ZIP download |
| `scripting` | Inject content script on demand |
| `storage` | Persist saved presets locally |
| `host_permissions: <all_urls>` | Fetch PDF bytes from any origin |

**No browsing history is accessed. No data ever leaves your machine.**

---

## 🗺️ Roadmap

| Version | Status | Highlights |
|---|---|---|
| v1.0 | ✅ Released | Core extraction, encrypted PDFs, memory-safe batching |
| v1.1 | ✅ Released | Drag-and-drop, rotation, batch/ZIP, presets, custom filename |
| v1.2 | 🔜 Planned | Page thumbnail gallery view, select-all, invert selection |
| v2.0 | 💡 Exploring | Optional Go backend for OCR, merge, cloud storage |

---

## 🤝 Contributing

Contributions are welcome for non-commercial improvements.

1. Fork the repo
2. Create a feature branch: `git checkout -b feat/your-feature`
3. Commit your changes: `git commit -m 'feat: add your feature'`
4. Push and open a Pull Request

Please read the [LICENSE](LICENSE) before contributing — this project is **not available for commercial use**.

---

## 📄 License

This project is licensed under the **Creative Commons Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)** license.

**You are free to:**
- Share — copy and redistribute in any medium or format
- Adapt — remix, transform, and build upon the material

**Under the following terms:**
- **Attribution** — You must give appropriate credit
- **NonCommercial** — You may **not** use this for commercial purposes

See the full [LICENSE](LICENSE) file for details.
