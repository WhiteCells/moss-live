import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {Playback, capture} from '../audio/audio';
import workletUrl from '../audio/microphone-processor.js?url';
import {
  responseKey,
  type CallConfig,
  type ClientEvent,
  type EventData,
  type ResponseRef,
  type ServerEvent,
} from '../lib/protocol';
import {TranscriptTracker, type TranscriptEntry} from '../lib/transcript';

export type CallPhase =
  | 'idle'
  | 'requesting'
  | 'connecting'
  | 'active'
  | 'ended';

export type NoticeKind = 'info' | 'error';

export interface AudioSignal {
  player: Playback;
  micPeak: number;
}

export interface CallCopy {
  title: string;
  caption: string;
}

interface ActiveCall {
  id: symbol;
  config: CallConfig;
  audio?: AudioContext;
  stream?: MediaStream;
  encoder?: AudioWorkletNode;
  socket?: WebSocket;
  player?: Playback;
  ready: boolean;
  speaking: boolean;
  caption?: string;
  context?: ResponseRef | null;
  timeout?: number;
  timer?: number;
  closeTimer?: number;
  send: (event: ClientEvent) => void;
}

const errorMessages: Record<string, string> = {
  NotAllowedError: '请在浏览器的站点设置中允许使用麦克风，再开始对话。',
  NotFoundError: '没有检测到麦克风，请接入设备后重试。',
  NotReadableError: '无法读取麦克风，请检查设备是否被占用。',
};

export interface UseLiveCallOptions {
  onNotice: (message: string, kind: NoticeKind) => void;
  onAuthError?: (message: string) => void;
}

export function useLiveCall({onNotice, onAuthError}: UseLiveCallOptions) {
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [activeStatus, setActiveStatus] = useState<CallCopy>({
    title: '我在听',
    caption: '现在可以直接说话了',
  });
  const [retryCaption, setRetryCaption] = useState<string | null>(null);
  const [entries, setEntries] = useState<TranscriptEntry[]>([]);
  const [usageMs, setUsageMs] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);

  const activeRef = useRef<ActiveCall | null>(null);
  const lastCallIdRef = useRef<symbol | null>(null);
  const trackerRef = useRef(new TranscriptTracker());
  const signalRef = useRef<AudioSignal | null>(null);
  const micMutedRef = useRef(micMuted);
  const speakerMutedRef = useRef(speakerMuted);
  const onNoticeRef = useRef(onNotice);
  onNoticeRef.current = onNotice;
  const onAuthErrorRef = useRef(onAuthError);
  onAuthErrorRef.current = onAuthError;

  const syncStatus = useCallback((call: ActiveCall) => {
    if (call !== activeRef.current || !call.ready) return;
    const muted = micMutedRef.current;
    const title = call.speaking
      ? '你正在说话'
      : (call.player?.runs.size ?? 0) > 0
        ? 'MOSS 正在说话'
        : muted
          ? '麦克风已静音'
          : '我在听';
    const hint =
      call.caption ||
      (muted ? '开启麦克风后就可以和我对话' : '现在可以直接说话了');
    setActiveStatus({title, caption: hint});
  }, []);

  const applyMic = useCallback(
    (call: ActiveCall | null) => {
      if (!call?.stream) return;
      const track = call.stream.getAudioTracks()[0];
      if (track) track.enabled = !micMutedRef.current;
      if (call.ready) {
        call.send({action: 'mic_state', enabled: !micMutedRef.current});
        if (micMutedRef.current) call.speaking = false;
        syncStatus(call);
      }
    },
    [syncStatus],
  );

  const finish = useCallback(
    (call: ActiveCall, message?: string, hangup = true) => {
      if (call !== activeRef.current) return;
      activeRef.current = null;
      window.clearInterval(call.timer);
      window.clearTimeout(call.timeout);
      call.stream?.getTracks().forEach(track => track.stop());
      call.encoder?.port.close();
      if (call.audio && call.audio.state !== 'closed') {
        void call.audio.close().catch(() => undefined);
      }
      const socket = call.socket;
      if (socket && socket.readyState === WebSocket.OPEN && call.ready) {
        if (hangup) call.send({action: 'session.close'});
        call.closeTimer = window.setTimeout(() => socket.close(), 5000);
      } else {
        socket?.close();
      }
      signalRef.current = null;
      setRetryCaption(null);
      setPhase(call.ready ? 'ended' : 'idle');
      const finalTitle = call.ready ? '对话已结束' : '';
      if (message && message !== finalTitle) {
        onNoticeRef.current(message, 'error');
      }
    },
    [],
  );

  const connected = useCallback(
    (call: ActiveCall) => {
      window.clearTimeout(call.timeout);
      call.ready = true;
      lastCallIdRef.current = call.id;
      trackerRef.current.clear();
      setEntries([]);
      setUsageMs(null);
      setPhase('active');
      setRetryCaption(null);
      setElapsedSeconds(0);
      const start = Date.now();
      call.timer = window.setInterval(() => {
        setElapsedSeconds(Math.floor((Date.now() - start) / 1000));
      }, 1000);
      applyMic(call);
      syncStatus(call);
    },
    [applyMic, syncStatus],
  );

  const receive = useCallback(
    (call: ActiveCall, packet: string | ArrayBuffer) => {
      if (packet instanceof ArrayBuffer) {
        if (
          call === activeRef.current &&
          call.context &&
          call.player
        ) {
          call.player.enqueue(call.context, packet);
          call.context = null;
          syncStatus(call);
        }
        return;
      }
      const event = JSON.parse(packet) as ServerEvent;
      const action = event.action;
      const data: EventData = event.data ?? {};
      if (action === 'session.closed') {
        const duration = data.usage?.audio_duration_ms;
        if (
          lastCallIdRef.current === call.id &&
          typeof duration === 'number' &&
          Number.isFinite(duration)
        ) {
          setUsageMs(duration);
        }
        finish(call, '对话已结束', false);
        return;
      }
      if (call !== activeRef.current) return;
      if (action === 'auth_error') {
        finish(call, undefined, false);
        onAuthErrorRef.current?.(
          event.message || '访问密钥无效，请重新输入。',
        );
        return;
      }

      switch (action) {
        case 'retrying':
          setRetryCaption(
            `MOSS 暂时繁忙，${String(event.delay ?? data.delay ?? 0)} 秒后自动重试`,
          );
          return;
        case 'ready':
          connected(call);
          return;
        case 'error':
          finish(
            call,
            event.message || 'MOSS 返回了会话错误，请重新连接。',
            false,
          );
          return;
        case 'session.closing':
          finish(call, '对话已结束', false);
          return;
        case 'input.speech.started':
          call.speaking = !micMutedRef.current;
          break;
        case 'input.speech.stopped':
          call.speaking = false;
          break;
        case 'response.audio.started':
          call.player?.run(data);
          break;
        case 'response.audio.context':
          call.context = data;
          return;
        case 'response.audio.done':
          call.player?.done(data);
          break;
        case 'response.audio.stop':
          if (
            call.context &&
            responseKey(call.context) === responseKey(data)
          ) {
            call.context = null;
          }
          call.player?.stop(data);
          break;
        case 'response.interrupted':
          if (
            call.player &&
            data.run_id != null &&
            call.player.runs.has(responseKey(data))
          ) {
            call.player.stop(data, false);
          }
          break;
        case 'response.ended':
          if (
            data.status !== 'completed' &&
            call.player &&
            data.run_id != null &&
            call.player.runs.has(responseKey(data))
          ) {
            call.player.stop(data, false);
          }
          if (data.status === 'failed') {
            onNoticeRef.current('这次回答未能完成，请再说一次。', 'info');
          }
          break;
        default:
          break;
      }

      const caption = trackerRef.current.apply(action, data);
      if (caption !== undefined) call.caption = caption;
      setEntries(trackerRef.current.snapshot());
      syncStatus(call);
    },
    [connected, finish, syncStatus],
  );

  const start = useCallback(
    (config: CallConfig) => {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        !window.AudioWorkletNode ||
        !window.AudioContext
      ) {
        onNoticeRef.current(
          '请用新版浏览器从 localhost 或 HTTPS 打开，才能使用麦克风。',
          'error',
        );
        return;
      }
      if (activeRef.current) return;

      const call: ActiveCall = {
        id: Symbol('call'),
        config,
        ready: false,
        speaking: false,
        send: () => undefined,
      };
      activeRef.current = call;
      setPhase('requesting');
      setRetryCaption(null);
      setElapsedSeconds(0);

      void (async () => {
        try {
          const ctx = (call.audio = new AudioContext({
            latencyHint: 'interactive',
          }));
          await ctx.resume();
          if (call !== activeRef.current) return;

          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              channelCount: 1,
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          if (call !== activeRef.current) {
            stream.getTracks().forEach(track => track.stop());
            return;
          }
          call.stream = stream;
          const track = stream.getAudioTracks()[0];
          if (track) {
            track.onended = () =>
              finish(call, '麦克风已断开，请检查设备。');
          }
          applyMic(call);
          setPhase('connecting');
          call.timeout = window.setTimeout(
            () => finish(call, '连接超时，请稍后重试。'),
            40000,
          );

          await ctx.audioWorklet.addModule(workletUrl);
          if (call !== activeRef.current) return;

          const url = new URL('/ws', location.href);
          url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
          const socket = (call.socket = new WebSocket(url));
          socket.binaryType = 'arraybuffer';
          call.send = event => {
            if (socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify(event));
            }
          };

          const player = (call.player = new Playback(ctx, event => {
            if (call === activeRef.current) {
              call.send(event);
              if (event.action === 'playback.completed') syncStatus(call);
            }
          }));
          signalRef.current = {player, micPeak: 0};
          player.output.gain.value = speakerMutedRef.current ? 0 : 1;

          const encoder = (call.encoder = capture(ctx, stream, pcm => {
            if (
              call !== activeRef.current ||
              !call.ready ||
              micMutedRef.current ||
              socket.readyState !== WebSocket.OPEN
            ) {
              return;
            }
            if (socket.bufferedAmount > 32000) return;
            socket.send(pcm);
            const samples = new Int16Array(pcm);
            let peak = 0;
            for (const sample of samples) {
              peak = Math.max(peak, Math.abs(sample) / 32768);
            }
            const signal = signalRef.current;
            if (signal?.player === player) {
              signal.micPeak = Math.max(signal.micPeak, peak);
            }
          }));
          encoder.onprocessorerror = () =>
            finish(call, '麦克风采集失败，请重试。');

          socket.onopen = () => call.send({...call.config});
          socket.onmessage = event => {
            try {
              receive(call, event.data as string | ArrayBuffer);
            } catch {
              finish(call, '处理语音数据失败，请重新连接。');
            }
          };
          socket.onclose = () => {
            window.clearTimeout(call.closeTimer);
            finish(call, '连接已断开，请重新开始对话。', false);
          };
        } catch (error) {
          const name =
            error instanceof DOMException || error instanceof Error
              ? error.name
              : '';
          finish(
            call,
            errorMessages[name] ??
              '无法启动语音，请检查浏览器和音频设备。',
          );
        }
      })();
    },
    [applyMic, finish, receive, syncStatus],
  );

  const hangup = useCallback(() => {
    const call = activeRef.current;
    if (call) finish(call);
  }, [finish]);

  const toggleMic = useCallback(() => {
    const next = !micMutedRef.current;
    micMutedRef.current = next;
    setMicMuted(next);
    const call = activeRef.current;
    applyMic(call);
    if (!call) {
      onNoticeRef.current(
        next ? '开始对话时麦克风将静音' : '开始对话时麦克风将开启',
        'info',
      );
    }
  }, [applyMic]);

  const toggleSpeaker = useCallback(() => {
    const next = !speakerMutedRef.current;
    speakerMutedRef.current = next;
    setSpeakerMuted(next);
    const player = activeRef.current?.player;
    if (player) player.output.gain.value = next ? 0 : 1;
    onNoticeRef.current(next ? '已关闭扬声器' : '已开启扬声器', 'info');
  }, []);

  useEffect(() => {
    const pageHide = () => {
      const call = activeRef.current;
      if (call) finish(call);
    };
    window.addEventListener('pagehide', pageHide);
    return () => {
      window.removeEventListener('pagehide', pageHide);
      const call = activeRef.current;
      if (call) finish(call);
    };
  }, [finish]);

  const copy = useMemo<CallCopy>(() => {
    switch (phase) {
      case 'idle':
        return {
          title: '',
          caption: '',
        };
      case 'requesting':
        return {title: '准备麦克风', caption: '请允许浏览器使用麦克风'};
      case 'connecting':
        return {
          title: '正在连接',
          caption: retryCaption ?? '正在建立实时语音会话',
        };
      case 'active':
        return activeStatus;
      case 'ended':
        return {
          title: '对话已结束',
          caption: '可以查看对话记录，或开始一段新对话',
        };
    }
  }, [activeStatus, phase, retryCaption]);

  return {
    phase,
    copy,
    entries,
    usageMs,
    elapsedSeconds,
    micMuted,
    speakerMuted,
    signalRef: signalRef as RefObject<AudioSignal | null>,
    start,
    hangup,
    toggleMic,
    toggleSpeaker,
  };
}
