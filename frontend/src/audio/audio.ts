import {responseKey, type ClientEvent, type ResponseRef} from '../lib/protocol';

// The worklet has no audio outputs. The mic stays live while MOSS is talking,
// without routing the microphone back to the speakers.
export function capture(
  ctx: AudioContext,
  stream: MediaStream,
  onPacket: (pcm: ArrayBuffer) => void,
): AudioWorkletNode {
  const mic = ctx.createMediaStreamSource(stream);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 7100;
  const encoder = new AudioWorkletNode(ctx, 'microphone', {
    numberOfOutputs: 0,
    channelCount: 1,
    channelCountMode: 'explicit',
  });
  encoder.port.onmessage = ({data}: MessageEvent<ArrayBuffer>) => onPacket(data);
  mic.connect(filter).connect(encoder);
  return encoder;
}

interface Run {
  id: ResponseRef;
  queue: Chunk[];
  done: boolean;
}

interface Chunk {
  source: AudioBufferSourceNode;
  start: number;
  end: number;
  chunk_id?: string;
}

export class Playback {
  readonly ctx: AudioContext;
  readonly send: (event: ClientEvent) => void;
  readonly output: GainNode;
  readonly meter: AnalyserNode;
  readonly runs = new Map<string, Run>();
  private nextTime = 0;

  constructor(ctx: AudioContext, send: (event: ClientEvent) => void) {
    this.ctx = ctx;
    this.send = send;
    this.output = ctx.createGain();
    this.meter = ctx.createAnalyser();
    this.meter.fftSize = 512;
    this.output.connect(this.meter).connect(ctx.destination);
  }

  run({run_id, turn_id}: ResponseRef): Run {
    const id = {run_id, turn_id};
    const key = responseKey(id);
    let run = this.runs.get(key);
    if (!run) {
      run = {id, queue: [], done: false};
      this.runs.set(key, run);
    }
    return run;
  }

  enqueue(
    context: ResponseRef & {chunk_id?: string},
    pcm: ArrayBuffer,
  ): void {
    const run = this.run(context);
    const view = new DataView(pcm);
    const buffer = this.ctx.createBuffer(1, view.byteLength / 2, 48000);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = view.getInt16(2 * i, true) / 32768;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.output);
    // Use the Web Audio clock, not network arrival times, to join PCM chunks.
    const start =
      this.nextTime >= this.ctx.currentTime && this.nextTime > 0
        ? this.nextTime
        : this.ctx.currentTime + 0.035;
    this.nextTime = start + buffer.duration;
    const chunk: Chunk = {
      source,
      start,
      end: this.nextTime,
      chunk_id: context.chunk_id,
    };
    run.queue.push(chunk);
    // onended can run before the exposed currentTime advances a render quantum.
    source.onended = () => this.confirm(run, chunk.end);
    source.start(start);
  }

  confirm(run: Run, until = this.ctx.currentTime): void {
    while (run.queue.length && run.queue[0].end <= until) {
      const chunk = run.queue.shift()!;
      chunk.source.onended = null;
      this.send({
        action: 'playback.chunk.completed',
        ...run.id,
        chunk_id: chunk.chunk_id,
      });
    }
    if (
      run.done &&
      !run.queue.length &&
      this.runs.delete(responseKey(run.id))
    ) {
      this.send({action: 'playback.completed', ...run.id});
    }
  }

  done(data: ResponseRef): void {
    const run = this.run(data);
    run.done = true;
    this.confirm(run);
  }

  stop(data: ResponseRef, acknowledge = true): void {
    const run = this.run(data);
    run.done = false;
    const now = this.ctx.currentTime;
    this.confirm(run, now);
    const head = run.queue[0];
    // Only the unconfirmed head contributes to played_audio_ms.
    const played = head ? Math.max(0, now - head.start) : 0;
    for (const chunk of run.queue) {
      chunk.source.onended = null;
      chunk.source.stop();
    }
    run.queue.length = 0;
    this.runs.delete(responseKey(data));
    this.nextTime = Math.max(
      0,
      ...Array.from(this.runs.values(), r => r.queue.at(-1)?.end ?? 0),
    );
    if (acknowledge) {
      this.send({
        action: 'playback.stopped',
        ...run.id,
        played_audio_ms: Math.floor(played * 1000),
      });
    }
  }
}
