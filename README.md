# BubbleNote

**BubbleNote** is a tactile, fluid visual notes and task tank where thoughts float like iridescent lava-lamp orbs in a 3D viewport—paired with a fast, scannable **List View**, zero-friction **Undo/Redo** safety, server-backed persistence, and an integrated **Photo-to-Video Studio**.

---

## Features

### Dual Workspace Views
- **3D Tank View**: Interactive Three.js WebGL fluid tank with physics-driven drifting orbs, soft organic membrane squish on hover/collision, pointer dragging, and subtle zoom/camera control.
- **Scannable List View (`V`)**: Clean, sortable table view sharing the exact same category, tag, and keyword search filters as the 3D tank.
  - Focus segments: **All**, **Today**, and **Overdue**
  - Sort options: **Urgency**, **Importance**, **Newest**, **Oldest**, and **Title**
  - Inline row actions: toggle **Today**, **Restore Saturation** (for aged items), and **Complete / Pop**

### Organizing, Searching & Filtering
- **Categories**: Seven built-in categories (`Bills & Expenses`, `Money In & Opps`, `Kids & Family`, `Work`, `Ideas`, `Personal`, `General`), all customizable (name and description) inside **Settings → Categories**.
- **Custom `#tags`**: Add lowercase normalized tags inside any bubble and filter by tag right from the expandable bottom dock filter bar.
- **Quick Keyword Search (`/` or `Cmd/Ctrl+K`)**: Matches both bubble titles and full note bodies, with inline `<mark>` highlighting, match count, and a mode toggle:
  - **Filter** — dims non-matching orbs
  - **Glow** — spotlights matching orbs while keeping the rest visible
- **Today Zone & Deadlines**: Drag bubbles into the Today goal zone or toggle **Today** from the Note editor or List View. Deadlines surface urgency cues (`Overdue`, `Today`, `Tomorrow`, `X days left`).
- **Importance Scaling**: Levels `1` (Tiny) through `5` (Critical) scale orb radius, physics mass, and visual weight. Dynamic sizing also grows slightly for longer notes.

### Tactile Merge, Split & Undo/Redo Safety
- **Instant Drag-to-Merge**: Drag one orb directly onto another to combine their titles, notes, tags, deadlines, Today status, and importance (capped at Level 5). Configure whether merging is **Same Category Only** (default) or **Allow Cross-Category** in Settings.
- **Split Bubble**: Open any orb and choose **Split** to divide a merged or multi-line note back into two separate drifting orbs (with smart pre-filled suggestions).
- **Zero-Friction Undo / Redo**: Up to 30 immutable snapshots cover merges, pops/completions, deletes, splits, restores, clearing popped history, JSON imports, and resetting defaults.
  - Click **Undo** directly inside the floating action toast (stays visible for 5s, pauses on hover) or via the dock **Undo** button
  - Or use `Cmd/Ctrl+Z` (Undo) and `Cmd/Ctrl+Shift+Z` / `Ctrl+Y` (Redo)
- **Popped Archive**: Completed bubbles move into the **Popped** modal where they can be restored back to the tank or cleared.

### Visual Themes, Readability & Ambience
- **Tank Themes**: Switch live between **Deep Obsidian** (`#030508`) and **Midnight** (`#000000` void-black with high-contrast `#00f5d4` bioluminescent highlights).
- **3D Orb Material Styles**: `Iridescent Liquid Metal`, `Molten Wax Lava`, `Smoked Frosted Glass`, and `Bioluminescent Pearls`.
- **Lava-Lamp Drift Pace**: Choose **Ultra-Slow**, **Slow / Calm**, or **Gentle** base motion.
- **Thermal Pulse**: Optional heated state that boosts convection speed, turbulence, and plinth glow.
- **Aging Patina & Restore Saturation**: Older orbs gradually desaturate and become slightly more translucent over ~21 days while keeping text fully crisp. Click **Restore Saturation** in the Note modal or List View to refresh an orb back to full vibrancy.
- **Bubble Text Readability**: Soft radial contrast scrim behind upright DOM labels, hover zoom/spotlight with unclamped titles, and an optional **Solid Dark Glass Label Pill** toggle in Settings.
- **Zen Mode (`Z`)**: Hides all text labels in the 3D tank for a purely meditative visual experience.
- **Synthesized Fluid Audio**: Optional acoustic pops, squishes, bounces, and chimes toggled from the dock or Settings.

### Photo-to-Video Studio
- Upload a PNG, JPEG, or WebP photo, pick **16:9 Landscape** or **9:16 Portrait**, enter a motion prompt (or choose a preset), and generate an animated MP4 clip via the server's Gemini Interactions API proxy (`gemini-omni-1.2-flash`).
- Generated clips are saved persistently to the server, listed under **Saved Clips** in the studio, can be deleted from disk, and can be attached to existing orbs or launched as new bubbles.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `V` | Toggle between **3D Tank** and **List View** |
| `Z` | Toggle **Zen Mode** (Tank view) |
| `H` | Hide / show the bottom control dock |
| `/` or `Cmd/Ctrl+K` | Focus the keyword search bar |
| `Esc` | Clear search (if active) or blur search input |
| `Cmd/Ctrl+Z` | Undo last structural action (when not typing in a field) |
| `Cmd/Ctrl+Shift+Z` or `Ctrl+Y` | Redo last undone action |

---

## How to Use

1. **Create a Bubble**: Click **New Bubble** in the bottom dock, add a short title, optional full note, category, `#tags`, color, importance level, deadline, and optional Today status or video clip.
2. **Interact in the Tank**:
   - **Click** any orb to edit, attach/play video, restore saturation, split, complete, or delete it.
   - **Drag** an orb onto another orb to merge them immediately (with a one-click **Undo** toast if accidental).
   - **Swirl** gently agitates the fluid; **Reset View** returns the camera angle and zoom to default.
3. **Triage Quickly in List View**: Click **List** (or press `V`) to scan deadlines, sort by urgency or priority, filter **Today** / **Overdue**, toggle Today status, refresh faded colors, or check off tasks in one click.
4. **Customize in Settings**: Open the gear icon to switch themes, orb materials, merge rules, drift speed, Thermal Pulse, Solid Dark Glass Label Pill, workflow hints, sound effects, category names, and backups.
5. **Back Up or Restore**: Server storage saves automatically; use **Export JSON** / **Import JSON** in Settings for portable backups of all active and popped notes.

---

## Getting Started (Local Development)

### Prerequisites
- Node.js 20+ (or compatible LTS)
- npm (or Bun)

### Installation
```bash
npm install
```

### Environment Variables
Create a `.env` file (based on `.env.example`):

```env
# Required only for the Photo-to-Video Studio (billing-enabled Gemini API key)
GEMINI_API_KEY="your-gemini-api-key"

# Optional: server port (defaults to 3000)
PORT=3000

# Optional: public app URL (injected automatically in hosted environments)
APP_URL="http://localhost:3000"
```

> **Note:** Notes, List View, Undo/Redo, categories, tags, search, and server-side persistence work fully without `GEMINI_API_KEY`. The key is only required when generating new videos in the Photo-to-Video Studio.

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Express + Vite middleware dev server (`tsx server.ts`) on port `3000` |
| `npm run build` | Compiles the frontend bundle to `dist/` via Vite |
| `npm run start` | Runs the production server (`node server.ts`) serving `dist/` and `/api/*` routes |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |
| `npm run clean` | Removes `dist/` and `server.js` |

---

## Data Persistence & Durability

BubbleNote persists data automatically on the Express server using atomic writes (write temp file → rename) inside the git-ignored `data/` directory:

- `data/state.json` — Active and popped notes plus workspace configuration (`AppConfig`)
- `data/videos.json` — Saved video clip metadata index
- `data/videos/<id>.<ext>` — Generated MP4/WebM video files streamed with HTTP `206 Partial Content` Range headers

### Sync & Migration Behavior
- **Automatic First-Run Migration**: If `data/state.json` does not exist yet while the browser already contains saved data in `localStorage`, BubbleNote silently migrates those notes and settings to the server on first load.
- **Debounced Auto-Save + Local Mirror**: Changes update the UI immediately, mirror to `localStorage` as a local cache, and save to the server after a `350ms` debounce (plus a `keepalive` flush on tab hide/close).
- **Conflict Guard**: A monotonic save revision ensures older in-flight responses never overwrite newer state.
- **Ephemeral Hosting Note**: Server disk files survive browser clears, incognito tabs, and server restarts. If your hosting environment wipes local container disk on full image redeploys, use **Settings → Export JSON** to keep an offline backup.

---

## Server API Reference

| Method & Endpoint | Description |
| :--- | :--- |
| `GET /api/state` | Returns saved notes, config, `updatedAt`, and whether `state.json` exists |
| `PUT /api/state` | Atomically persists `{ notes, config }` to `data/state.json` |
| `GET /api/videos` | Lists persisted video clip metadata whose backing files exist on disk |
| `DELETE /api/videos/:id` | Deletes a persisted clip file from disk and removes it from `videos.json` |
| `POST /api/video/generate` | Starts Photo-to-Video generation via `gemini-omni-1.2-flash` |
| `GET /api/video/status/:id` | Polls video generation status and saves completed video to `data/videos/` |
| `GET /api/video/stream/:id` | Streams saved video from disk with HTTP Range (`206`) seeking support |

---

## Project Structure

```text
├── server.ts                  # Express server, atomic JSON/video storage, Gemini API proxy
├── index.html                 # App entry point & fonts (Outfit, Plus Jakarta Sans, JetBrains Mono)
├── vite.config.ts             # Vite + Tailwind CSS v4 configuration
├── .env.example               # Environment variable template
├── data/                      # Runtime server storage (git-ignored, created automatically)
└── src/
    ├── App.tsx                # Root state, server sync, Undo/Redo stack, view switching, toast
    ├── types.ts               # Shared TypeScript interfaces & enums
    ├── constants.ts           # Themes, materials, categories, merge/split helpers, aging math
    ├── index.css              # Tailwind v4 import, Obsidian/Midnight CSS vars, orb animations
    ├── api/
    │   ├── stateClient.ts     # Client helpers for /api/state and /api/videos
    │   └── videoClient.ts     # Client helpers for Photo-to-Video generation & polling
    ├── audio/
    │   └── soundEffects.ts    # Web Audio API synthesized pops, squishes, chimes
    ├── scene/
    │   └── LavaLampTankEngine.ts # Three.js WebGL fluid tank, physics, collisions, shaders
    └── components/
        ├── TankCanvas.tsx     # WebGL mount wrapper + projected upright DOM orb overlays
        ├── ListView.tsx       # Scannable, sortable List View sharing all dock filters
        ├── BottomDock.tsx     # Collapsible HUD dock, view switcher, filters, search, Undo
        ├── NoteModal.tsx      # Full note editor, split flow, aging restore, video player
        ├── CreateBubbleModal.tsx # New bubble creator
        ├── CompletedListModal.tsx # Popped archive with restore & clear history
        ├── VideoStudioModal.tsx   # Photo-to-Video generator & saved clip library
        ├── SettingsModal.tsx  # Theme, material, drift pace, Thermal Pulse, backup & sync
        └── TagInput.tsx       # Normalized custom tag editor with suggestions
```

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide React
- **3D Engine**: Three.js (`MeshPhysicalMaterial`, custom organic animation, raycast dragging)
- **Audio**: Web Audio API (zero external audio files)
- **Backend**: Node.js, Express 4, `tsx` (dev runtime)
- **AI Video Generation**: `@google/genai` Interactions API (`gemini-omni-1.2-flash`)

---

## Troubleshooting

- **Video Studio returns 403 / 429**: Ensure `GEMINI_API_KEY` is configured with a valid, billing-enabled Gemini API key and restart the server.
- **`Save failed — Retry` in top-right corner**: The server could not write to `data/`. Your edits remain safely cached in browser `localStorage`; check server logs/permissions and click **Retry** (or **Settings → Sync now**).
- **WebGL graphics blank or restoring**: If the browser suspends the GPU context, `TankCanvas` displays a temporary recovery notice while restoring. You can always press `V` to keep working in **List View**.
- **Want a fresh start?**: Use **Settings → Reset Defaults** to restore starter sample bubbles (reversible via **Undo**).
