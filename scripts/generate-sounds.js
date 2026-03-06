const fs = require('fs');
const path = require('path');

const SAMPLE_RATE = 22050;

function writeWav(filePath, samples) {
  const buffer = Buffer.alloc(44 + samples.length * 2);
  const dataSize = samples.length * 2;

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.floor(s * 32767), 44 + i * 2);
  }

  fs.writeFileSync(filePath, buffer);
}

function envelope(time, duration) {
  const attack = Math.min(0.02, duration * 0.2);
  const release = Math.min(0.08, duration * 0.4);

  if (time < attack) {
    return time / attack;
  }

  if (time > duration - release) {
    return Math.max(0, (duration - time) / release);
  }

  return 1;
}

function tone({
  frequency = 440,
  durationMs = 220,
  secondFrequency = null,
  volume = 0.45,
  wobble = 0,
}) {
  const duration = durationMs / 1000;
  const totalSamples = Math.floor(duration * SAMPLE_RATE);
  const samples = new Float32Array(totalSamples);

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / SAMPLE_RATE;
    const env = envelope(t, duration);
    const wobbleFactor = wobble ? Math.sin(2 * Math.PI * wobble * t) * 4 : 0;
    const freq = frequency + wobbleFactor;
    let sample = Math.sin(2 * Math.PI * freq * t);

    if (secondFrequency) {
      sample = (sample + Math.sin(2 * Math.PI * secondFrequency * t)) * 0.5;
    }

    samples[i] = sample * env * volume;
  }

  return samples;
}

function concatSamples(chunks, gapMs = 0) {
  const gapSamples = Math.floor((gapMs / 1000) * SAMPLE_RATE);
  const gap = new Float32Array(gapSamples);
  const full = [];

  chunks.forEach((chunk, idx) => {
    full.push(chunk);
    if (idx < chunks.length - 1 && gapSamples > 0) {
      full.push(gap);
    }
  });

  const total = full.reduce((sum, arr) => sum + arr.length, 0);
  const merged = new Float32Array(total);

  let pointer = 0;
  for (let i = 0; i < full.length; i += 1) {
    merged.set(full[i], pointer);
    pointer += full[i].length;
  }

  return merged;
}

function generate() {
  const soundsDir = path.join(__dirname, '..', 'public', 'sounds');
  if (!fs.existsSync(soundsDir)) {
    fs.mkdirSync(soundsDir, { recursive: true });
  }

  const files = {
    'button-click.wav': tone({ frequency: 740, durationMs: 90, volume: 0.35 }),
    'game-start.wav': concatSamples([
      tone({ frequency: 430, durationMs: 130, volume: 0.42 }),
      tone({ frequency: 520, durationMs: 120, volume: 0.44 }),
      tone({ frequency: 640, durationMs: 150, volume: 0.46 }),
    ], 16),
    'move-placed.wav': tone({ frequency: 660, secondFrequency: 880, durationMs: 110, volume: 0.38 }),
    'win.wav': concatSamples([
      tone({ frequency: 520, durationMs: 140, volume: 0.4 }),
      tone({ frequency: 680, durationMs: 140, volume: 0.44 }),
      tone({ frequency: 860, durationMs: 190, volume: 0.48 }),
    ], 22),
    'lose.wav': concatSamples([
      tone({ frequency: 390, durationMs: 180, volume: 0.38 }),
      tone({ frequency: 300, durationMs: 210, volume: 0.42 }),
    ], 10),
    'draw.wav': concatSamples([
      tone({ frequency: 420, durationMs: 130, volume: 0.34, wobble: 4 }),
      tone({ frequency: 460, durationMs: 130, volume: 0.34, wobble: 4 }),
    ], 14),
    'notify.wav': tone({ frequency: 980, durationMs: 90, volume: 0.3 }),
  };

  Object.entries(files).forEach(([name, samples]) => {
    writeWav(path.join(soundsDir, name), samples);
  });

  console.log(`Generated ${Object.keys(files).length} sound files in ${soundsDir}`);
}

generate();
