import {useEffect, useRef} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {Divider} from '@astryxdesign/core/Divider';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Heading} from '@astryxdesign/core/Heading';
import {HStack} from '@astryxdesign/core/HStack';
import {Icon} from '@astryxdesign/core/Icon';
import {Button} from '@astryxdesign/core/Button';
import {StackItem} from '@astryxdesign/core/Stack';
import {StatusDot} from '@astryxdesign/core/StatusDot';
import {Text} from '@astryxdesign/core/Text';
import {VStack} from '@astryxdesign/core/VStack';
import {Download, MessageSquareText} from 'lucide-react';
import {
  entryLabel,
  exportTranscript,
  type TranscriptEntry,
} from '../lib/transcript';

interface TranscriptPanelProps {
  entries: TranscriptEntry[];
  usageMs: number | null;
  isLive: boolean;
  variant: 'rail' | 'drawer';
}

function TranscriptRow({entry}: {entry: TranscriptEntry}) {
  const isUser = entry.role === 'user';
  return (
    <VStack
      className={`transcript-entry transcript-entry--${entry.role}`}
      gap={1}
      hAlign={isUser ? 'end' : 'start'}>
      <HStack gap={1.5} vAlign="center" className="entry-meta">
        {!isUser && (
          <img src="/mark.svg" alt="" className="entry-mark" aria-hidden="true" />
        )}
        <Text type="supporting" color="secondary" weight="medium">
          {entryLabel(entry)}
        </Text>
      </HStack>
      <VStack
        className={
          'entry-bubble entry-bubble--' +
          entry.role +
          (entry.interrupted ? ' entry-bubble--interrupted' : '')
        }
        padding={3}
        gap={1}>
        <Text
          type="body"
          as="p"
          color={isUser ? 'inherit' : 'primary'}
          className="entry-text">
          {entry.text}
        </Text>
      </VStack>
    </VStack>
  );
}

export function TranscriptPanel({
  entries,
  usageMs,
  isLive,
  variant,
}: TranscriptPanelProps) {
  const listRef = useRef<HTMLElement | null>(null);
  const nearBottomRef = useRef(true);
  const visible = entries.filter(entry => entry.visible && entry.text);
  const lastText = visible.at(-1)?.text;
  const lastKey = visible.at(-1)?.key;

  useEffect(() => {
    const element = listRef.current;
    if (!element) return;
    const onScroll = () => {
      nearBottomRef.current =
        element.scrollHeight - element.scrollTop - element.clientHeight < 70;
    };
    element.addEventListener('scroll', onScroll, {passive: true});
    return () => element.removeEventListener('scroll', onScroll);
  }, [variant]);

  useEffect(() => {
    const element = listRef.current;
    if (element && nearBottomRef.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [entries, lastKey, lastText, variant]);

  const list = (
    <VStack
      className="transcript-list"
      gap={4}
      padding={5}
      isScrollable
      ref={element => {
        listRef.current = element;
      }}>
      {visible.length ? (
        visible.map(entry => (
          <TranscriptRow key={entry.key} entry={entry} />
        ))
      ) : (
        <VStack
          className="transcript-empty"
          gap={0}
          hAlign="center"
          justify="center">
          <EmptyState
            isCompact
            icon={<Icon icon={MessageSquareText} size="lg" />}
            title="还没有对话"
            description="开始对话后，这里会实时显示你和 MOSS 的字幕。"
          />
        </VStack>
      )}
    </VStack>
  );

  const footer = (
    <>
      <Divider />
      <HStack
        className="transcript-footer"
        gap={3}
        vAlign="center"
        padding={4}
        paddingInline={5}>
        <Text type="supporting" color="secondary">
          {usageMs != null
            ? `语音时长 ${(usageMs / 1000).toFixed(1)} 秒`
            : '仅保留本次对话'}
        </Text>
        <StackItem size="fill" />
        <Button
          label="导出记录"
          variant="ghost"
          size="sm"
          icon={<Icon icon={Download} size="sm" />}
          isDisabled={visible.length === 0}
          onClick={() => exportTranscript(visible)}
        />
      </HStack>
    </>
  );

  if (variant === 'drawer') {
    return (
      <VStack
        className="transcript-shell transcript-shell--drawer"
        gap={0}
        height="100%">
        {list}
        {footer}
      </VStack>
    );
  }

  return (
    <Card padding={0} elevation="low" className="transcript-card">
      <VStack className="transcript-shell" gap={0}>
        <HStack
          className="transcript-header"
          gap={3}
          vAlign="center"
          padding={5}>
          <VStack gap={1}>
            <HStack gap={2} vAlign="center">
              <StatusDot
                variant={isLive ? 'success' : 'neutral'}
                label={isLive ? '正在通话' : '实时字幕'}
                isPulsing={isLive}
              />
              <Heading level={2} className="transcript-title">
                实时字幕
              </Heading>
            </HStack>
            <Text type="supporting" color="secondary">
              你和 MOSS 的对话会实时显示在这里
            </Text>
          </VStack>
        </HStack>
        <Divider />
        {list}
        {footer}
      </VStack>
    </Card>
  );
}
