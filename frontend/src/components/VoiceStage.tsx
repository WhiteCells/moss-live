import type {RefObject} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {Heading} from '@astryxdesign/core/Heading';
import {HStack} from '@astryxdesign/core/HStack';
import {VStack} from '@astryxdesign/core/VStack';
import {Text} from '@astryxdesign/core/Text';
import {StatusDot} from '@astryxdesign/core/StatusDot';
import {Button} from '@astryxdesign/core/Button';
import {IconButton} from '@astryxdesign/core/IconButton';
import {Icon} from '@astryxdesign/core/Icon';
import {Selector} from '@astryxdesign/core/Selector';
import {
  Clock,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Plus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AudioSignal,
  CallCopy,
  CallPhase,
} from '../hooks/useLiveCall';
import type {Voice, VoiceId} from '../lib/protocol';
import {VoiceVisualizer} from './VoiceVisualizer';

interface VoiceStageProps {
  phase: CallPhase;
  copy: CallCopy;
  elapsedSeconds: number;
  micMuted: boolean;
  speakerMuted: boolean;
  voice: VoiceId;
  voices: readonly Voice[];
  signalRef: RefObject<AudioSignal | null>;
  onVoiceChange: (voice: VoiceId) => void;
  onCloneVoice: () => void;
  onCall: () => void;
  onToggleMic: () => void;
  onToggleSpeaker: () => void;
}

function formatElapsed(total: number): string {
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return [minutes, seconds]
    .map(value => String(value).padStart(2, '0'))
    .join(':');
}

function trimCaption(text: string): string {
  const chars = Array.from(text);
  if (chars.length <= 150) return text;
  return '…' + chars.slice(-150).join('');
}

function statusMeta(phase: CallPhase) {
  switch (phase) {
    case 'requesting':
      return {label: '等待麦克风权限', variant: 'accent' as const};
    case 'connecting':
      return {label: '正在连接', variant: 'accent' as const};
    case 'active':
      return {label: '通话中', variant: 'success' as const};
    case 'ended':
      return {label: '已结束', variant: 'neutral' as const};
    default:
      return {label: '未连接', variant: 'neutral' as const};
  }
}

export function VoiceStage({
  phase,
  copy,
  elapsedSeconds,
  micMuted,
  speakerMuted,
  voice,
  voices,
  signalRef,
  onVoiceChange,
  onCloneVoice,
  onCall,
  onToggleMic,
  onToggleSpeaker,
}: VoiceStageProps) {
  const busy =
    phase === 'requesting' || phase === 'connecting' || phase === 'active';
  const active = phase === 'active';
  const status = statusMeta(phase);
  const callLabel =
    phase === 'requesting' || phase === 'connecting'
      ? '取消连接'
      : active
        ? '结束对话'
        : '开始对话';
  const callIcon =
    phase === 'requesting' || phase === 'connecting' ? (
      <Icon icon={X} size="sm" color="inherit" />
    ) : active ? (
      <Icon icon={PhoneOff} size="sm" color="inherit" />
    ) : (
      <Icon icon={Phone} size="sm" color="inherit" />
    );
  return (
    <Card padding={6} elevation="low" className="stage-card">
      <VStack className="stage-content" gap={4} hAlign="center">
        <HStack
          className="stage-topline"
          gap={3}
          vAlign="center"
          hAlign="between"
          width="100%">
          <HStack gap={2} vAlign="center" className="stage-status">
            <StatusDot
              variant={status.variant}
              label={status.label}
              isPulsing={phase === 'requesting' || phase === 'connecting'}
            />
            <Text type="supporting" color="secondary" weight="medium">
              {status.label}
            </Text>
          </HStack>
          {active ? (
            <HStack gap={1.5} vAlign="center" className="stage-timer">
              <Icon icon={Clock} size="sm" color="secondary" />
              <Text
                type="supporting"
                color="secondary"
                hasTabularNumbers
                weight="medium">
                {formatElapsed(elapsedSeconds)}
              </Text>
            </HStack>
          ) : (
            <Text type="supporting" color="secondary">
              MOSS-Live 1.1
            </Text>
          )}
        </HStack>

        <VStack className="stage-hero" gap={4} hAlign="center">
          <VoiceVisualizer phase={phase} signalRef={signalRef} />
          <VStack className="stage-copy" gap={2} hAlign="center">
            {copy.title ? (
              <Heading
                level={1}
                type="display-3"
                justify="center"
                textWrap="balance"
                className="stage-title"
                aria-live="polite">
                {copy.title}
              </Heading>
            ) : null}
            {copy.caption ? (
              <Text
                type="body"
                color="secondary"
                justify="center"
                textWrap="balance"
                as="p"
                className="stage-caption">
                {trimCaption(copy.caption)}
              </Text>
            ) : null}
          </VStack>
        </VStack>

        <VStack className="stage-controls" gap={4} hAlign="center">
          <HStack
            className="call-controls"
            gap={5}
            vAlign="start"
            hAlign="center">
            <VStack className="control-item" gap={1} hAlign="center">
              <IconButton
                label={micMuted ? '开启麦克风' : '关闭麦克风'}
                icon={
                  <Icon
                    icon={micMuted ? MicOff : Mic}
                    size="md"
                    color="inherit"
                  />
                }
                variant="secondary"
                size="lg"
                className={
                  micMuted ? 'control-button is-off' : 'control-button'
                }
                onClick={onToggleMic}
              />
              <Text type="supporting" color="secondary">
                {micMuted ? '已静音' : '麦克风'}
              </Text>
            </VStack>

            <VStack className="control-item" gap={1} hAlign="center">
              <Button
                label={callLabel}
                variant={
                  phase === 'requesting' || phase === 'connecting'
                    ? 'secondary'
                    : active
                      ? 'destructive'
                      : 'primary'
                }
                size="lg"
                icon={callIcon}
                className="call-button"
                onClick={onCall}
              />
              <Text type="supporting" color="secondary">
                {active ? '随时可以插话' : '全双工实时对话'}
              </Text>
            </VStack>

            <VStack className="control-item" gap={1} hAlign="center">
              <IconButton
                label={speakerMuted ? '开启扬声器' : '关闭扬声器'}
                icon={
                  <Icon
                    icon={speakerMuted ? VolumeX : Volume2}
                    size="md"
                    color="inherit"
                  />
                }
                variant="secondary"
                size="lg"
                className={
                  speakerMuted ? 'control-button is-off' : 'control-button'
                }
                onClick={onToggleSpeaker}
              />
              <Text type="supporting" color="secondary">
                {speakerMuted ? '已关闭' : '扬声器'}
              </Text>
            </VStack>
          </HStack>

          <VStack className="voice-picker" gap={1.5} hAlign="center">
            <HStack
              gap={1.5}
              vAlign="center"
              hAlign="between"
              width="100%">
              <Text type="supporting" color="secondary" weight="medium">
                选择音色
              </Text>
              <Button
                label="克隆音色"
                variant="ghost"
                size="sm"
                icon={<Icon icon={Plus} size="sm" />}
                isDisabled={busy}
                onClick={onCloneVoice}
              />
            </HStack>
            <Selector
              label="选择音色"
              isLabelHidden
              options={voices.map(item => ({
                value: item.id,
                label: item.name,
                description: item.is_builtin
                  ? item.description
                  : '自定义音色',
              }))}
              value={voice}
              onChange={value => {
                if (value) onVoiceChange(value);
              }}
              isDisabled={busy}
              size="md"
              width={240}
              hasSearch
              searchPlaceholder="搜索音色名称…"
              emptySearchText="没有找到匹配的音色"
            />
          </VStack>

        </VStack>
      </VStack>
    </Card>
  );
}
