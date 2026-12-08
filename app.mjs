import { HZ, benchmark, infer, parseCsv, recalibrate, simulate, train } from './engine.mjs';

const get = id => document.getElementById(id);
const weights = train();
const summary = benchmark(weights);
let uploaded = null;
let cameraOff = false;
let offsets = [0, 0];
let calibrationNote = '';

function dataset() {
  return uploaded ?? simulate(get('scenario').value, Number(get('count').value));
}

function addSignal(label, values, color, markers = []) {
  const figure = document.createElement('figure');
  figure.className = 'signal';
  const caption = document.createElement('figcaption');
  caption.textContent = label;
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 90;
  canvas.setAttribute('aria-hidden', 'true');
  figure.append(caption, canvas);
  get('signals').append(figure);

  const ctx = canvas.getContext('2d');
  const x = index => 10 + index * (canvas.width - 20) / (values.length - 1);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  let connected = false;
  values.forEach((value, index) => {
    if (value === null) {
      connected = false;
      return;
    }
    const y = 80 - value * 68;
    if (connected) ctx.lineTo(x(index), y);
    else ctx.moveTo(x(index), y);
    connected = true;
  });
  ctx.stroke();
  ctx.fillStyle = color;
  markers.forEach(index => ctx.fillRect(x(index) - 2, 4, 4, 82));
}

function addMetric(label, value) {
  const box = document.createElement('div');
  const metric = document.createElement('strong');
  metric.textContent = value;
  box.append(metric, document.createTextNode(label));
  get('metrics').append(box);
}

function render() {
  const rows = dataset();
  const result = infer(rows, weights, cameraOff, offsets);
  const cameraAvailable = rows.every(row => row.camera !== null);
  const observationSource = uploaded ? 'Observed camera input' : 'Simulated camera input';
  const count = result.markers.length;
  get('source').textContent = (uploaded ? 'Uploaded feature data' : 'Simulated sensor data') + ' · 25 samples/s';
  get('camera').disabled = !cameraAvailable;
  get('camera').textContent = !cameraAvailable ? 'Camera samples missing' :
    cameraOff ? 'Restore and recalibrate camera' : 'Simulate camera failure';
  get('scenario').disabled = get('count').disabled = Boolean(uploaded);
  get('reset').disabled = !uploaded;
  get('signals').replaceChildren();
  addSignal(result.observed ? 'Camera feature' : 'Camera unavailable',
    rows.map(row => result.observed ? row.camera : null), '#a3bfff');
  addSignal('Microphone energy', rows.map(row => row.audio), '#f8c990');
  addSignal('Wrist motion', rows.map(row => row.motion), '#d4b2ff');
  addSignal(result.observed ? 'Camera tap timeline' : 'Reconstructed tap timeline',
    result.scores, '#9de8c6', result.markers);
  get('axis').textContent = 'Time window · 0 to ' + ((rows.length - 1) / HZ).toFixed(2) + ' seconds';

  get('origin').textContent = result.observed ? observationSource : 'AI-inferred';
  const actions = ['No command', 'Show captions', 'Pause captions', 'Repeat last caption'];
  get('command').textContent = result.declined ? 'Repeat command' :
    count > 3 ? 'Unmapped tap pattern' : actions[count];
  get('detail').textContent = result.declined ?
    'No command issued. The remaining signals could not confirm a tap pattern.' :
    count + (count === 1 ? ' tap' : ' taps');
  get('confidence-label').hidden = result.observed;
  get('confidence').value = result.confidence ?? 0;
  get('score').textContent = Math.round((result.confidence ?? 0) * 100) + '%';
  get('health').replaceChildren();
  ['Camera', 'Microphone', 'Wrist motion'].forEach((name, index) => {
    const item = document.createElement('div');
    const label = document.createElement('dt');
    const state = document.createElement('dd');
    label.textContent = name;
    state.textContent = index === 0 ? (result.observed ? 'Available' : 'Unavailable') :
      Math.round(result.quality[index - 1] * 100) + '% signal quality';
    item.append(label, state);
    get('health').append(item);
  });
  get('offsets').textContent = calibrationNote;
}

function resetCalibration() {
  offsets = [0, 0];
  calibrationNote = '';
}

get('camera').addEventListener('click', () => {
  cameraOff = !cameraOff;
  if (!cameraOff) {
    const rows = dataset();
    offsets = recalibrate(rows, offsets);
    calibrationNote = 'Recovery check complete. Timing offsets · audio ' +
      (offsets[0] * 1000 / HZ) + ' ms, wrist ' + (offsets[1] * 1000 / HZ) + ' ms.';
  }
  render();
});
for (const id of ['scenario', 'count']) get(id).addEventListener('change', render);
get('file').addEventListener('change', async event => {
  const selected = event.target.files[0];
  if (!selected) return;
  get('error').hidden = true;
  try {
    if (selected.size > 100000) throw new Error('Choose a CSV smaller than 100 KB.');
    uploaded = parseCsv(await selected.text());
    cameraOff = false;
    resetCalibration();
    render();
  } catch (error) {
    get('error').textContent = error.message;
    get('error').hidden = false;
  } finally {
    event.target.value = '';
  }
});
get('reset').addEventListener('click', () => {
  uploaded = null;
  cameraOff = false;
  get('error').hidden = true;
  resetCalibration();
  render();
});

const sampleRows = simulate('normal', 2);
get('sample').href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(
  ['camera,audio,motion', ...sampleRows.map(row =>
    [row.camera, row.audio.toFixed(4), row.motion.toFixed(4)].join(','))].join('\n')
);
addMetric('Correct tap counts', summary.correct + ' / ' + summary.total);
addMetric('Clap false triggers', summary.falseTriggers + ' / 9');
addMetric('Repeat prompts', summary.abstained + ' / ' + summary.total);
render();
