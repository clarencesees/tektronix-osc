import os
import pyvisa
import numpy as np
import threading
import time
import json
from collections import deque
from flask import Flask, render_template, Response, request

# ==============================
# LOAD USER CONFIGURATION
# ==============================

CONFIG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.json")

with open(CONFIG_PATH, "r") as f:
    config = json.load(f)

VISA_ADDRESS = config["visa_address"]
CHANNELS = config["channels"]
POINTS = config["points"]
BUFFER_SIZE = config["buffer_size"]
ACQ_INTERVAL = 1.0 / config["acquisition_rate_hz"]
SERVER_HOST = config["server_host"]
SERVER_PORT = config["server_port"]

# ==============================
# GLOBAL STATE
# ==============================

scope = None
scaling = {}
time_axis = None

buffer = deque(maxlen=BUFFER_SIZE)
frame_id = 0
connected = False
scope_lock = threading.Lock()

# ==============================
# VISA CONNECTION
# ==============================

def connect_scope():

    global scope, scaling, time_axis, connected

    try:

        rm = pyvisa.ResourceManager()
        scope = rm.open_resource(VISA_ADDRESS)

        scope.timeout = 5000
        scope.chunk_size = 102400
        scope.write_termination = "\n"
        scope.read_termination = "\n"

        # Configure binary waveform transfer
        scope.write("DATA:ENC RPB")
        scope.write("DATA:WIDTH 1")
        scope.write("DATA:START 1")
        scope.write(f"DATA:STOP {POINTS}")

        # Query initial scaling to verify connection works
        refresh_scaling()

        connected = True
        print(f"Connected to oscilloscope at {VISA_ADDRESS}")

    except Exception as e:

        connected = False
        print(f"Could not connect to oscilloscope: {e}")
        print("Server will start anyway. Use /connect to retry.")

# ==============================
# SCALING REFRESH
# ==============================

def refresh_scaling():

    global scaling, time_axis

    new_scaling = {}

    for ch in CHANNELS:

        try:

            scope.write(f"DATA:SOURCE {ch}")

            ymult = float(scope.query("WFMPRE:YMULT?"))
            yzero = float(scope.query("WFMPRE:YZERO?"))
            yoff = float(scope.query("WFMPRE:YOFF?"))

            xincr = float(scope.query("WFMPRE:XINCR?"))
            xzero = float(scope.query("WFMPRE:XZERO?"))

            new_scaling[ch] = {
                "ymult": ymult,
                "yzero": yzero,
                "yoff": yoff,
                "xincr": xincr,
                "xzero": xzero
            }

            time_axis = (np.arange(POINTS) * xincr + xzero).tolist()

        except Exception:
            pass

    scaling = new_scaling

# ==============================
# ACQUISITION FUNCTION
# ==============================

def read_channel(ch):

    scope.write(f"DATA:SOURCE {ch}")

    raw = scope.query_binary_values(
        "CURVE?",
        datatype="B",
        container=np.array
    )

    s = scaling[ch]

    voltage = (raw - s["yoff"]) * s["ymult"] + s["yzero"]

    return voltage.tolist()


# ==============================
# ACQUISITION THREAD
# ==============================

SCALING_REFRESH_INTERVAL = 2.0

def acquisition_loop():

    global buffer, frame_id

    last_scaling_refresh = 0

    while True:

        if connected and scope is not None:

            now = time.time()

            if now - last_scaling_refresh > SCALING_REFRESH_INTERVAL:

                try:
                    with scope_lock:
                        refresh_scaling()
                except Exception:
                    pass

                last_scaling_refresh = now

            if time_axis is not None:

                frame = {
                    "id": frame_id,
                    "time": time_axis,
                    "channels": {}
                }

                for ch in CHANNELS:

                    if ch in scaling:

                        try:
                            with scope_lock:
                                frame["channels"][ch] = read_channel(ch)
                        except Exception:
                            pass

                if frame["channels"]:
                    buffer.append(frame)
                    frame_id += 1

        time.sleep(ACQ_INTERVAL)


threading.Thread(target=acquisition_loop, daemon=True).start()

# ==============================
# FLASK SERVER
# ==============================

app = Flask(__name__)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/connect", methods=["POST"])
def reconnect():

    connect_scope()

    return {"connected": connected}


@app.route("/status")
def status():

    return {
        "connected": connected,
        "channels_configured": CHANNELS,
        "channels_active": list(scaling.keys())
    }


@app.route("/stream")
def stream():

    def event_stream():

        last_id = -1

        while True:

            if buffer:

                frame = buffer[-1]

                if frame["id"] != last_id:
                    last_id = frame["id"]
                    data = json.dumps(frame)
                    yield f"data: {data}\n\n"

            time.sleep(0.03)

    return Response(event_stream(), mimetype="text/event-stream")


# ==============================
# START SERVER
# ==============================

if __name__ == "__main__":

    connect_scope()

    print("Server running on:")
    print(f"http://<your-computer-ip>:{SERVER_PORT}")

    app.run(host=SERVER_HOST, port=SERVER_PORT, threaded=True)
