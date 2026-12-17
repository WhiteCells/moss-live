import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {HStack} from '@astryxdesign/core/HStack';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {TopNav, TopNavHeading} from '@astryxdesign/core/TopNav';
import {VStack} from '@astryxdesign/core/VStack';
import {
  Lock,
  MessageSquareText,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';

interface AppHeaderProps {
  mode: 'light' | 'dark';
  isCompact: boolean;
  visibleCount: number;
  onToggleMode: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
  onLock: () => void;
}

export function AppHeader({
  mode,
  isCompact,
  visibleCount,
  onToggleMode,
  onOpenHistory,
  onOpenSettings,
  onLock,
}: AppHeaderProps) {
  const themeLabel =
    mode === 'dark' ? '切换到浅色模式' : '切换到深色模式';
  const historyLabel =
    visibleCount > 0 ? `对话记录（${visibleCount} 条）` : '对话记录';

  return (
    <TopNav
      label="主导航"
      heading={
        <TopNavHeading
          heading="MOSS Live"
          headingHref="/"
          logoLabel="MOSS Live 首页"
          logo={
            <img
              src="/mark.svg"
              alt=""
              className="brand-logo"
              aria-hidden="true"
            />
          }
        />
      }
      endContent={
        <HStack gap={1.5} vAlign="center" className="top-actions">
          <IconButton
            label={themeLabel}
            icon={<Icon icon={mode === 'dark' ? Sun : Moon} size="sm" />}
            variant="ghost"
            size="sm"
            tooltip={themeLabel}
            onClick={onToggleMode}
          />

          {isCompact ? (
            <VStack
              className="history-icon"
              gap={0}
              hAlign="center"
              vAlign="center">
              <IconButton
                label={historyLabel}
                icon={<Icon icon={MessageSquareText} size="sm" />}
                variant="ghost"
                size="sm"
                tooltip={historyLabel}
                onClick={onOpenHistory}
              />
              {visibleCount > 0 && (
                <VStack className="history-badge" gap={0} aria-hidden="true">
                  <Badge
                    label={visibleCount > 99 ? '99+' : String(visibleCount)}
                    variant="info"
                  />
                </VStack>
              )}
            </VStack>
          ) : null}

          {isCompact ? (
            <IconButton
              label="设置"
              icon={<Icon icon={Settings} size="sm" />}
              variant="ghost"
              size="sm"
              tooltip="对话设置"
              onClick={onOpenSettings}
            />
          ) : (
            <Button
              label="设置"
              variant="ghost"
              size="sm"
              icon={<Icon icon={Settings} size="sm" />}
              onClick={onOpenSettings}
            />
          )}
          <IconButton
            label="锁定并退出"
            icon={<Icon icon={Lock} size="sm" />}
            variant="ghost"
            size="sm"
            tooltip="锁定并退出"
            onClick={onLock}
          />
        </HStack>
      }
    />
  );
}
