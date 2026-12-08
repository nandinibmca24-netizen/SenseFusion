export const HZ = 25;
export const FEATURES = ['audio', 'motion'];

export function simulate(kind, count, seed = 42) {
  let state = seed >>> 0;
  const noise = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const taps = Array.from({length: count}, (_, i) => 14 + 13 * i + Math.floor(noise() * 4));
  return Array.from({length: 64}, (_, i) => {
    const pulse = (offset) => taps.some(t => Math.abs(i - t - offset) <= 1);
    const camera = pulse(0) && kind !== 'clap' ? 1 : 0;
    const audio = 0.1 * noise() + (pulse(1) ? 0.65 + 0.20 * noise() : 0);
    const motion = 0.12 * noise() + (pulse(-1) && kind !== 'clap' ? 0.65 + 0.20 * noise() : 0);
    return {
      camera,
      audio: kind === 'noisy' ? Math.min(1, audio + 0.55 * noise()) : audio,
      motion: kind === 'disconnected' ? null : motion
    };
  });
}

function peakNear(rows, index, key) {
  const samples = rows.slice(Math.max(0, index - 2), index + 3).map(row => row[key]);
  return Math.max(0, ...samples.filter(value => value !== null));
}

function sigmoid(value) {
  return 1 / (1 + Math.exp(-value));
}

export function train() {
  const examples = [];
  for (let seed = 1; seed <= 72; seed++) {
    const rows = simulate(seed % 4 === 0 ? 'clap' : 'normal', 1 + seed % 3, seed * 317);
    rows.forEach((_, i) => {
      examples.push({
        inputs: [1, ...FEATURES.map(key => peakNear(rows, i, key))],
        target: Number(peakNear(rows, i, 'camera') === 1)
      });
    });
  }
  const weights = [0, 0, 0];
  for (let epoch = 0; epoch < 360; epoch++) {
    const gradient = [0, 0, 0];
    for (const {inputs, target} of examples) {
      const score = sigmoid(inputs.reduce((sum, input, j) => sum + input * weights[j], 0));
      inputs.forEach((input, j) => { gradient[j] += (score - target) * input; });
    }
    weights.forEach((_, j) => { weights[j] -= gradient[j] / examples.length; });
  }
  return weights;
}

function percentile(values, fraction) {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * fraction)] ?? 0;
}

export function reliability(rows, key) {
  const valid = rows.map(row => row[key]).filter(value => value !== null);
  const coverage = valid.length / rows.length;
  const quietLevel = percentile(valid, 0.5);
  return coverage * Math.max(0, 1 - 1.65 * quietLevel);
}

export function events(series, threshold = 0.5) {
  const markers = [];
  let start = null;
  for (let i = 0; i <= series.length; i++) {
    if (i < series.length && series[i] >= threshold) {
      start ??= i;
    } else if (start !== null) {
      markers.push(Math.floor((start + i - 1) / 2));
      start = null;
    }
  }
  return markers;
}

export function infer(rows, weights, forceCameraOff = false, offsets = [0, 0]) {
  const quality = FEATURES.map(key => reliability(rows, key));
  const observed = !forceCameraOff && rows.every(row => row.camera !== null);
  const camera = rows.map(row => row.camera);
  if (observed) return {quality, observed, markers: events(camera), scores: camera, confidence: null, declined: false};

  const scores = rows.map((_, i) => sigmoid(weights[0] + FEATURES.reduce(
    (sum, key, j) => sum + weights[j + 1] * peakNear(rows, i + offsets[j], key) * quality[j], 0
  )));
  const markers = events(scores, 0.6);
  const confidence = markers.length ? Math.min(...markers.map(index =>
    Math.max(...scores.slice(Math.max(0, index - 1), index + 2))
  )) : Math.max(...scores);
  const declined = quality.some(value => value < 0.55) || markers.length === 0 || markers.length > 3;
  return {quality, observed, markers: declined ? [] : markers, scores, confidence, declined};
}

export function recalibrate(rows, previous = [0, 0]) {
  const reference = events(rows.map(row => row.camera));
  return FEATURES.map((key, j) => {
    if (reference.length === 0 || reliability(rows, key) < 0.65) return previous[j];
    const markers = events(rows.map(row => row[key]));
    const matches = reference.map(index => markers.reduce((closest, marker) =>
      Math.abs(marker - index) < Math.abs(closest - index) ? marker : closest, Infinity
    ) - index).filter(offset => Math.abs(offset) <= 3);
    return matches.length ? Math.round(percentile(matches, 0.5)) : previous[j];
  });
}

export function parseCsv(csv) {
  const [header, ...lines] = csv.trim().replace(/^\uFEFF/, '').split(/\r?\n/);
  if (header.trim() !== 'camera,audio,motion') throw new Error('Expected columns camera,audio,motion.');
  if (lines.length < 20 || lines.length > 1500) throw new Error('Use between 20 and 1,500 aligned samples.');
  return lines.map((line, i) => {
    const cells = line.split(',').map(cell => cell.trim());
    if (cells.length !== 3 || cells.some(cell => cell !== '' &&
        (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(cell) || Number(cell) > 1))) {
      throw new Error('Invalid sample on line ' + (i + 2) + '. Use values from 0 to 1 or a blank for missing.');
    }
    const [camera, audio, motion] = cells.map(cell => cell === '' ? null : Number(cell));
    return {camera, audio, motion};
  });
}

export function benchmark(weights) {
  const summary = {correct: 0, falseTriggers: 0, abstained: 0, total: 36};
  for (let index = 0; index < summary.total; index++) {
    const clap = index % 4 === 0;
    const count = 1 + index % 3;
    const rows = simulate(clap ? 'clap' : 'normal', count, 14000 + index * 173);
    const prediction = infer(rows, weights, true);
    if (prediction.declined) summary.abstained++;
    if (clap && prediction.markers.length) summary.falseTriggers++;
    if (prediction.markers.length === (clap ? 0 : count)) summary.correct++;
  }
  return summary;
}
