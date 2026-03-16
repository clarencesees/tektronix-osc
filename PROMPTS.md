# Development Prompts

Summary of the prompts and development steps used to build this project, assisted by Claude Code.

## 1. Initial Setup

**Prompt:** *Review code structure in current folder. Create conda pyenv for this project, create requirements file in root, and install requirements.*

- Reviewed the existing `oscilloscope_stream_server.py`, `templates/index.html`, and `static/plot.js`
- Created conda environment `tektronix_osc` with Python 3.11
- Created `requirements.txt` with `pyvisa`, `pyvisa-py`, `numpy`, `flask`
- Installed all dependencies

## 2. User Configuration File

**Prompt:** *Create a user config file in root which is then referenced in the Python script.*

- Created `config.json` with all tunable parameters (VISA address, channels, points, buffer size, acquisition rate, server host/port)
- Refactored `oscilloscope_stream_server.py` to load settings from `config.json` at startup, replacing all hardcoded values

## 3. Bug Review

**Prompt:** *Review the code for bugs.*

Five bugs were identified and fixed:

1. **No VISA thread safety** — Added `scope_lock` mutex around VISA I/O in `read_channel`
2. **SSE sends duplicate frames** — Added `frame_id` counter; SSE only yields when ID changes
3. **EventSource never closed on stop** — `stopStream()` now calls `eventSource.close()` and resets to `null`
4. **`time_axis` can be `None`** — Added null guard in the acquisition loop
5. **Hardcoded port in print** — Changed to use `SERVER_PORT` from config

## 4. Graceful Startup (Connection Failure)

**Prompt:** *\[Server crashed with `VisaIOError: VI_ERROR_RSRC_NFOUND` because scope was unreachable\]*

- Moved all VISA connection and scaling code into `connect_scope()` function
- Server starts even if scope is unreachable
- Added `/connect` endpoint for retrying connection from the UI
- Added `/status` endpoint to check connection state
- Added Connect button and status indicator to the frontend
- `/toggle` returns 503 if scope isn't connected

## 5. HTTPS Connection Attempts (No Code Change)

**Prompt:** *\[Server logs showed 400 errors from TLS ClientHello bytes\]*

- Identified as a client at `192.168.101.107` trying HTTPS on the plain HTTP port
- Harmless — no code changes needed

## 6. Freeze & Save Feature

**Prompt:** *Update the software to include an option to freeze and save an instantaneous shot of the data in .csv and a screenshot in .png format (with timestamps in its filename as default). It should prompt the user where this file should be saved locally.*

- Added Freeze/Unfreeze button — pauses live plot updates and captures current frame
- Save CSV — builds CSV from frozen data (Time + all channel voltages), triggers browser download
- Save PNG — uses `Plotly.toImage()` at 1920x1080, triggers browser download
- Filenames include timestamps: `oscilloscope_YYYYMMDD_HHmmss.csv/.png`
- Browser save dialog prompts for location
- All processing is client-side — no new server endpoints needed

## 7. Multi-User Architecture Discussion

**Prompt:** *Just to clarify, can multiple users open the same browser to view? And what happens when they independently freeze?*

- Confirmed: multiple users can view simultaneously; freeze is fully independent per client (JS-local state)
- Identified issue: `streaming_enabled` was a shared server-side flag — any user toggling it affected everyone

## 8. Per-Client Streaming

**Prompt:** *Implement the continuous polling in the background with start/stop streaming per-client.*

- Removed `streaming_enabled` server-side flag and `/toggle` endpoint
- Acquisition thread now runs continuously whenever the scope is connected
- Start/Stop buttons only open/close the client's own EventSource connection
- Each browser tab independently controls its own stream without affecting others

## 9. Channel Selection & Scaling Bug Fix

**Prompt:** *The page currently only shows CH1. Do we need an interface for checking off/selecting more than one channels?*

Bug identified: Scaling parameters were cached once at `connect_scope()` time and never refreshed. Channels turned off on the oscilloscope at connection time were permanently excluded.

Fixes and features:
- Added `refresh_scaling()` function called every 2 seconds in the acquisition loop
- Channels turned on/off on the oscilloscope are detected dynamically
- Added channel checkboxes to the UI — each client independently selects which channels to display
- Channels not currently active on the scope are shown grayed out
- `/status` now returns both `channels_configured` and `channels_active`

## 10. Push to GitHub

**Prompt:** *Push this to a github repo, update the README.md, and create a separate PROMPTS.md summarising the development process thus far.*

- Updated `README.md` to reflect all current features, configuration, usage, and multi-user support
- Created this `PROMPTS.md` file
- Initialized git repo and pushed to GitHub

## 11. Acquisition Performance Optimization

**Prompt:** *The plot update rate has taken a hit since the last changes. How do we improve this?*

Two performance bottlenecks identified:

1. **`refresh_scaling()` blocking acquisition** — 20 VISA round-trips (5 queries × 4 channels) every 2 seconds while holding the lock stalled frame acquisition for hundreds of ms each time
2. **Lock acquired per-channel** — 4 separate lock/unlock cycles per frame instead of one

Initial fix:
- Single lock acquisition per loop iteration — covers both scaling refresh and all channel reads, eliminating redundant lock overhead
- Scaling refresh interval increased from 2s to 30s (configurable via `scaling_refresh_s` in `config.json`)

## 12. Scaling Refresh as Manual Toggle

**Prompt:** *Actually, instead, would it make more sense to configure the scaling refresh as a toggle?*

Agreed that periodic polling was unnecessary — scaling only changes when the user adjusts the oscilloscope settings, which is infrequent and deliberate.

Changes:
- Removed periodic `refresh_scaling()` from the acquisition loop entirely — loop now does pure data reads with zero overhead
- Added `POST /refresh` endpoint that re-queries scaling under the lock on demand
- Added **Refresh Scaling** button to the UI next to channel checkboxes
- Removed `scaling_refresh_s` from `config.json` (no longer needed)
- Acquisition performance fully restored — no VISA overhead except data reads
