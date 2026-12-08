import test from 'node:test';
import assert from 'node:assert/strict';
import { benchmark, infer, parseCsv, recalibrate, simulate, train } from '../engine.mjs';

const weights = train();

test('reconstructs one, two, and three taps with the camera withheld', () => {
  for (const count of [1, 2, 3]) {
    const rows = simulate('normal', count);
    const observed = infer(rows, weights);
    const fallback = infer(rows, weights, true, recalibrate(rows));
    assert.equal(observed.observed, true);
    assert.equal(fallback.observed, false);
    assert.equal(fallback.declined, false);
    assert.equal(fallback.markers.length, count);
    assert.ok(fallback.markers.every((index, i) => Math.abs(index - observed.markers[i]) <= 2));
  }
});

test('withholds commands when microphone and wrist do not agree or a signal is degraded', () => {
  for (const scenario of ['clap', 'noisy', 'disconnected']) {
    const result = infer(simulate(scenario, 2), weights, true);
    assert.equal(result.declined, true);
    assert.deepEqual(result.markers, []);
  }
});

test('recalibrates sample offsets against observed camera taps', () => {
  assert.deepEqual(recalibrate(simulate('normal', 2)), [1, -1]);
  assert.deepEqual(recalibrate(simulate('clap', 2), [1, -1]), [1, -1]);
});

test('validates upload data and automatically detects missing camera', () => {
  const csv = 'camera,audio,motion\n' + simulate('normal', 2).map(row =>
    ['', row.audio.toFixed(4), row.motion.toFixed(4)].join(',')
  ).join('\n');
  assert.equal(infer(parseCsv(csv), weights).markers.length, 2);
  assert.throws(() => parseCsv(csv.replace('camera', 'video')), /columns/);
  assert.throws(() => parseCsv(csv.replace(/0\.\d+/, '2')), /Invalid sample/);
});

test('held-out normal taps and clap distractors produce the expected output', () => {
  assert.deepEqual(benchmark(weights), {correct: 36, falseTriggers: 0, abstained: 9, total: 36});
});
