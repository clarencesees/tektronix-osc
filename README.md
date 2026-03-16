# Tektronix Oscilloscope Live Stream

A Flask web application that streams live waveform data from a Tektronix oscilloscope to a browser using Server-Sent Events (SSE) and Plotly.js.

## Features

- Connects to Tektronix oscilloscopes via PyVISA (TCPIP/GPIB/USB)
- Continuous background acquisition at configurable rate (default ~50 Hz)
- Real-time streaming to multiple browser clients simultaneously via SSE
- Per-client start/stop streaming — each user independently controls their own view
- Per-client channel selector — checkboxes to show/hide CH1–CH4
- Freeze & Save — capture an instantaneous snapshot and download as:
  - `.csv` (time + voltage data for all visible channels)
  - `.png` (1920x1080 plot screenshot)
  - Filenames include timestamps by default
- Manual scaling refresh — click **Refresh Scaling** after changing channels/V-div/timebase on the oscilloscope
- Graceful startup — server starts even if the oscilloscope is unreachable; connect/reconnect from the UI
- Interactive Plotly.js charts with voltage vs. time display

## Project Structure

```
tektronix_osc/
├── oscilloscope_stream_server.py   # Flask server + VISA acquisition
├── config.json                     # User configuration (VISA address, channels, etc.)
├── templates/
│   └── index.html                  # Web UI
├── static/
│   └── plot.js                     # Client-side SSE, Plotly, freeze/save logic
├── requirements.txt
├── PROMPTS.md                      # Development process summary
└── README.md
```

## Setup

### 1. Create and activate the conda environment

```bash
conda create -n tektronix_osc python=3.11 -y
conda activate tektronix_osc
```

### 2. Install dependencies

```bash
pip install -r requirements.txt
```

### 3. Configure the oscilloscope

Edit `config.json`:

```json
{
    "visa_address": "TCPIP0::192.168.100.165::INSTR",
    "channels": ["CH1", "CH2", "CH3", "CH4"],
    "points": 500,
    "buffer_size": 50,
    "acquisition_rate_hz": 50,
    "server_host": "0.0.0.0",
    "server_port": 5000
}
```

| Field | Description |
|-------|-------------|
| `visa_address` | VISA resource string for your oscilloscope |
| `channels` | List of channels to acquire |
| `points` | Number of waveform points per acquisition |
| `buffer_size` | Ring buffer depth (number of frames kept in memory) |
| `acquisition_rate_hz` | Background polling rate |
| `server_host` | Network interface to bind (`0.0.0.0` for all interfaces) |
| `server_port` | HTTP port for the web UI |

### 4. Run the server

```bash
python oscilloscope_stream_server.py
```

Open `http://<your-computer-ip>:5000` in a browser.

### 5. Firewall (if accessing from another PC)

```bash
sudo ufw allow 5000/tcp
```

## Usage

1. Click **Connect** to establish (or re-establish) the oscilloscope connection
2. Click **Start Streaming** to begin receiving live data in your browser
3. Use the **channel checkboxes** to show/hide individual channels
4. Click **Refresh Scaling** after changing channels, V/div, or timebase on the oscilloscope
5. Click **Freeze** to capture the current waveform, then **Save CSV** or **Save PNG**
6. Click **Unfreeze** to resume live updates
7. Click **Stop Streaming** to close your SSE connection (does not affect other users)

## Multi-User

Multiple users can open the web UI simultaneously. Each client independently controls:
- Start/stop streaming (opens/closes their own SSE connection)
- Channel visibility (client-side filtering)
- Freeze and save (captures from their own view)

The oscilloscope acquisition runs continuously in the background regardless of how many clients are connected.

## Requirements

- Python 3.11+
- A Tektronix oscilloscope accessible via VISA (network, USB, or GPIB)
- A VISA backend (`pyvisa-py` is included as a pure-Python backend; install NI-VISA for full hardware support)
