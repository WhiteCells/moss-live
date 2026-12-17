import {Drawer, DrawerHeader} from '@astryxdesign/core/Drawer';
import {Layout, LayoutContent} from '@astryxdesign/core/Layout';
import type {TranscriptEntry} from '../lib/transcript';
import {TranscriptPanel} from './TranscriptPanel';

interface HistoryDrawerProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  entries: TranscriptEntry[];
  usageMs: number | null;
  isLive: boolean;
}

export function HistoryDrawer({
  isOpen,
  onOpenChange,
  entries,
  usageMs,
  isLive,
}: HistoryDrawerProps) {
  return (
    <Drawer
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      label="对话记录"
      width={430}>
      <Layout
        height="fill"
        header={
          <DrawerHeader
            title="对话记录"
            subtitle="仅保留本次对话，刷新页面后清空"
            onOpenChange={onOpenChange}
            hasDivider
          />
        }
        content={
          <LayoutContent isScrollable={false}>
            <TranscriptPanel
              variant="drawer"
              entries={entries}
              usageMs={usageMs}
              isLive={isLive}
            />
          </LayoutContent>
        }
      />
    </Drawer>
  );
}
