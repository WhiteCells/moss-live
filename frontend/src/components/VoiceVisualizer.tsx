import {useEffect, useRef, type RefObject} from 'react';
import {VStack} from '@astryxdesign/core/VStack';
import type {
  AudioSignal,
  CallPhase,
} from '../hooks/useLiveCall';

const BAR_COUNT = 44;
const CENTER = 160;
const BASE_RADIUS = 96;
const MARK_BARS = [
  {x: 138, height: 22},
  {x: 149, height: 42},
  {x: 160, height: 54},
  {x: 171, height: 36},
  {x: 182, height: 18},
];

interface VoiceVisualizerProps {
  phase: CallPhase;
  signalRef: RefObject<AudioSignal | null>;
}

export function VoiceVisualizer({phase, signalRef}: VoiceVisualizerProps) {
  const linesRef = useRef<Array<SVGLineElement | null>>([]);
  const ringRef = useRef<SVGCircleElement | null>(null);

  useEffect(() => {
    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    let frameId = 0;
    let lastTime = performance.now();
    let level = 0;
    const samples = new Float32Array(512);

    const draw = (now: number) => {
      const elapsed = Math.min(64, Math.max(0, now - lastTime));
      lastTime = now;
      const frames = elapsed / 16.67;
      const signal = signalRef.current;

      let peak = 0;
      if (signal) {
        peak = signal.micPeak;
        signal.micPeak *= Math.pow(0.85, frames);
        const meter = signal.player.meter;
        if (samples.length === meter.fftSize) {
          meter.getFloatTimeDomainData(samples);
          for (const value of samples) peak = Math.max(peak, Math.abs(value));
        }
      }
      level = Math.max(
        level * Math.pow(0.88, frames),
        Math.min(1, peak * 3.6),
      );

      const connecting = phase === 'requesting' || phase === 'connecting';
      const active = phase === 'active';
      const ended = phase === 'ended';
      const speed = active ? 260 : connecting ? 170 : 1050;
      const clock = reduceMotion ? 0 : now / speed;
      const energy = active
        ? Math.min(1, 0.16 + level)
        : connecting
          ? 0.58
          : ended
            ? 0.12
            : 0.2;

      for (let i = 0; i < BAR_COUNT; i++) {
        const line = linesRef.current[i];
        if (!line) continue;
        const angle = (i / BAR_COUNT) * Math.PI * 2 - Math.PI / 2;
        const wave = 0.5 + 0.5 * Math.sin(clock + i * 0.62);
        const ripple = 0.5 + 0.5 * Math.cos(clock * 0.7 - i * 0.35);
        let length: number;
        if (connecting) {
          length = 8 + 22 * (0.3 + 0.7 * wave) + 4 * ripple;
        } else if (active) {
          length =
            7 +
            28 * energy * (0.32 + 0.68 * wave) +
            5 * ripple * level;
        } else if (ended) {
          length = 5 + 4 * wave;
        } else {
          length = 7 + 10 * wave;
        }
        const inner = BASE_RADIUS;
        const outer = BASE_RADIUS + length;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        line.setAttribute('x1', (CENTER + cos * inner).toFixed(2));
        line.setAttribute('y1', (CENTER + sin * inner).toFixed(2));
        line.setAttribute('x2', (CENTER + cos * outer).toFixed(2));
        line.setAttribute('y2', (CENTER + sin * outer).toFixed(2));
        line.style.opacity = String(
          active ? 0.52 + 0.48 * (length / 38) : connecting ? 0.74 : 0.42,
        );
      }
      if (ringRef.current) {
        ringRef.current.style.opacity = active
          ? String(0.36 + level * 0.5)
          : connecting
            ? '0.55'
            : '0.26';
      }
      if (!reduceMotion) frameId = requestAnimationFrame(draw);
    };

    draw(performance.now());
    return () => cancelAnimationFrame(frameId);
  }, [phase, signalRef]);

  return (
    <VStack
      className={`voice-visual voice-visual--${phase}`}
      gap={0}
      hAlign="center"
      vAlign="center">
      <svg
        className="voice-visual-svg"
        viewBox="0 0 320 320"
        aria-hidden="true"
        focusable="false">
        <defs>
          <linearGradient
            id="moss-viz-gradient"
            x1="40"
            y1="40"
            x2="280"
            y2="280"
            gradientUnits="userSpaceOnUse">
            <stop offset="0" className="viz-stop-start" />
            <stop offset="1" className="viz-stop-end" />
          </linearGradient>
          <radialGradient id="moss-core-fill" cx="50%" cy="38%" r="70%">
            <stop offset="0" className="viz-core-light" />
            <stop offset="1" className="viz-core-dark" />
          </radialGradient>
        </defs>
        <circle cx={CENTER} cy={CENTER} r={126} className="viz-halo" />
        <circle cx={CENTER} cy={CENTER} r={116} className="viz-orbit" />
        {Array.from({length: BAR_COUNT}, (_, index) => (
          <line
            key={index}
            ref={element => {
              linesRef.current[index] = element;
            }}
            className="viz-bar"
            x1={CENTER}
            y1={CENTER - BASE_RADIUS}
            x2={CENTER}
            y2={CENTER - BASE_RADIUS}
          />
        ))}
        <circle
          ref={ringRef}
          cx={CENTER}
          cy={CENTER}
          r={82}
          className="viz-ring"
        />
        <circle cx={CENTER} cy={CENTER} r={68} className="viz-core" />
        <g className="viz-mark">
          {MARK_BARS.map(({x, height}) => (
            <line
              key={x}
              x1={x}
              y1={CENTER - height / 2}
              x2={x}
              y2={CENTER + height / 2}
            />
          ))}
        </g>
      </svg>
    </VStack>
  );
}
