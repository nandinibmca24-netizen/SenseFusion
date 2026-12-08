# SenseFusion

A missing-sensor prototype for SNH-AI-04. It demonstrates how tap commands for assistive smart glasses could keep working when hand tracking becomes unavailable.

## Deploy to GitHub Pages

1. Extract the ZIP. Put the **contents** of the extracted folder at the root of a GitHub repository. Make sure `index.html`, `app.mjs`, `engine.mjs`, and `style.css` are at the root.
2. Push or upload those files to the `main` branch.
3. In the repository, open **Settings → Pages**. Choose **Deploy from a branch**, then **main → /(root)** and **Save**.
4. Open the published URL shown under **Settings → Pages**. The app has no backend, build step, API key, or package installation.

## Demo sequence

1. Leave the scenario on **Normal taps** and the count at **2**. The camera timeline shows two tap events and the command preview shows **Pause captions**.
2. Click **Simulate camera failure**. The camera signal is withheld from the model. The audio and wrist traces remain visible. The inferred timeline shows the recovered events, a model score, and the proposed command.
3. Switch to **Clap without wrist motion**, **Noisy microphone**, or **Wrist sensor disconnected** during the outage. The prototype asks for a repeat when its evidence is insufficient.
4. Select **Normal taps** again and click **Restore and recalibrate camera**. The app aligns the audio and wrist peaks against the returning camera tap reference. Start another outage to see the recalibrated model path.

The caption commands are output mappings for the demo. No glasses or captioning service is connected.

## Replay your own features

Use **Download sample CSV** as a template. Record and align all three signals using a common synchronization tap. Resample to 25 Hz and prepare 20–1,500 rows with the header below.

```csv
camera,audio,motion
0,0.05,0.02
1,0.83,0.74
```

Each row is one 40 ms sample. Use camera tap presence (0 or 1), normalized microphone energy, and normalized wrist acceleration magnitude after removing the gravity/quiet baseline. A blank cell means missing. Any missing camera sample switches that replay window to the reconstruction path. Files are processed in the browser. The interface accepts aligned features and does not extract them from raw recordings.

## How it works

- **Input health:** Sample coverage and median background level estimate audio and motion reliability.
- **Reconstruction:** A logistic regression model learns from deterministic simulated recordings. It predicts a camera-like tap-event timeline from nearby audio and wrist peaks, weighted by signal reliability. Consecutive detections become individual tap markers.
- **Uncertainty:** The score reflects the weakest detected tap peak. It is a model score and has not been calibrated on hardware. Quality thresholds, weak evidence or out-of-range tap counts can suppress a command.
- **Recovery:** On camera restoration, the model estimates timing offsets from nearby matched peaks and reuses them during later outages. It retains previous offsets when the returning window lacks reliable matches.
- **Evaluation:** The built-in benchmark uses different simulation seeds from training. No-command claps count as correct when no command is issued. Repeat prompts are also counted separately. These are simulation results and do not establish accuracy on real sensor recordings.

## Develop and test

Serve the repository over HTTP, then open `http://localhost:8000`.

```bash
python -m http.server 8000
```

Run the tests with Node.js 20 or newer.

```bash
node --test
```
