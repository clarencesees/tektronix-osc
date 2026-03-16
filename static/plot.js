let eventSource = null;
let initialized = false;
let frozen = false;
let frozenFrame = null;
let enabledChannels = {};

function updateStatus() {

    fetch("/status")
        .then(r => r.json())
        .then(data => {

            const el = document.getElementById("status");

            if (data.connected) {
                el.textContent = "Connected";
                el.style.color = "green";
            } else {
                el.textContent = "Disconnected";
                el.style.color = "red";
            }

            buildChannelToggles(data.channels_configured, data.channels_active);

        });

}

function buildChannelToggles(configured, active) {

    const container = document.getElementById("channelToggles");
    container.innerHTML = "";

    for (const ch of configured) {

        if (!(ch in enabledChannels)) {
            enabledChannels[ch] = true;
        }

        const label = document.createElement("label");
        label.style.marginRight = "12px";

        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = enabledChannels[ch];
        cb.onchange = function() { enabledChannels[ch] = cb.checked; };

        const isActive = active.includes(ch);

        label.appendChild(cb);
        label.appendChild(document.createTextNode(" " + ch));

        if (!isActive) {
            label.style.color = "gray";
            label.title = "Channel not active on oscilloscope";
        }

        container.appendChild(label);

    }

}

function refreshScaling() {

    fetch("/refresh", {method: "POST"})
        .then(r => r.json())
        .then(data => {

            if (data.error) {
                alert(data.error);
            } else {
                updateStatus();
            }

        });

}

function connectScope() {

    const el = document.getElementById("status");
    el.textContent = "Connecting...";
    el.style.color = "orange";

    fetch("/connect", {method: "POST"})
        .then(r => r.json())
        .then(data => { updateStatus(); });

}

function startStream() {

    if (eventSource) return;

    eventSource = new EventSource("/stream");

    eventSource.onmessage = function(event) {

        const frame = JSON.parse(event.data);

        updatePlot(frame);

    };

}

window.addEventListener("load", updateStatus);

function stopStream() {

    if (eventSource) {
        eventSource.close();
        eventSource = null;
    }

}


function updatePlot(frame) {

    if (frozen) return;

    const time = frame.time;

    let traces = [];

    for (const ch in frame.channels) {

        if (!enabledChannels[ch]) continue;

        traces.push({
            x: time,
            y: frame.channels[ch],
            mode: "lines",
            type: "scattergl",
            name: ch
        });

    }

    if (!initialized) {

        Plotly.newPlot("plot", traces, {
            title: "Oscilloscope Waveforms",
            xaxis: {title: "Time (s)"},
            yaxis: {title: "Voltage (V)"}
        });

        initialized = true;

    } else {

        Plotly.react("plot", traces);

    }

}


// ==============================
// FREEZE & SAVE
// ==============================

function getTimestamp() {

    const now = new Date();
    const pad = (n, d) => String(n).padStart(d, "0");

    return now.getFullYear()
        + pad(now.getMonth() + 1, 2)
        + pad(now.getDate(), 2)
        + "_"
        + pad(now.getHours(), 2)
        + pad(now.getMinutes(), 2)
        + pad(now.getSeconds(), 2);

}

function toggleFreeze() {

    const btn = document.getElementById("freezeBtn");
    const statusEl = document.getElementById("freezeStatus");
    const csvBtn = document.getElementById("csvBtn");
    const pngBtn = document.getElementById("pngBtn");

    if (!frozen) {

        // Capture the current frame from the plot
        const plotDiv = document.getElementById("plot");

        if (!plotDiv.data || plotDiv.data.length === 0) {
            alert("No data to freeze.");
            return;
        }

        frozenFrame = {
            time: plotDiv.data[0].x,
            channels: {}
        };

        for (const trace of plotDiv.data) {
            frozenFrame.channels[trace.name] = trace.y;
        }

        frozen = true;
        btn.textContent = "Unfreeze";
        statusEl.textContent = "Frozen";
        statusEl.style.color = "blue";
        csvBtn.disabled = false;
        pngBtn.disabled = false;

    } else {

        frozen = false;
        frozenFrame = null;
        btn.textContent = "Freeze";
        statusEl.textContent = "";
        csvBtn.disabled = true;
        pngBtn.disabled = true;

    }

}

function saveCSV() {

    if (!frozenFrame) return;

    const time = frozenFrame.time;
    const channels = Object.keys(frozenFrame.channels);

    // Build CSV header
    let csv = "Time (s)," + channels.join(",") + "\n";

    // Build CSV rows
    for (let i = 0; i < time.length; i++) {

        let row = time[i];

        for (const ch of channels) {
            row += "," + frozenFrame.channels[ch][i];
        }

        csv += row + "\n";

    }

    const filename = "oscilloscope_" + getTimestamp() + ".csv";

    downloadFile(csv, filename, "text/csv");

}

function savePNG() {

    if (!frozenFrame) return;

    const filename = "oscilloscope_" + getTimestamp() + ".png";

    Plotly.toImage("plot", {format: "png", width: 1920, height: 1080})
        .then(function(dataUrl) {

            const a = document.createElement("a");
            a.href = dataUrl;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);

        });

}

function downloadFile(content, filename, mimeType) {

    const blob = new Blob([content], {type: mimeType});
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();

    document.body.removeChild(a);
    URL.revokeObjectURL(url);

}