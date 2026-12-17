import {useCallback, useEffect, useMemo, useState} from 'react';
import {AppShell} from '@astryxdesign/core/AppShell';
import {Grid, GridSpan} from '@astryxdesign/core/Grid';
import {VStack} from '@astryxdesign/core/VStack';
import {LayerProvider} from '@astryxdesign/core/Layer';
import {Theme} from '@astryxdesign/core/theme';
import {useToast} from '@astryxdesign/core/Toast';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {InternationalizationProvider} from '@astryxdesign/core/i18n';
import zhCN from '@astryxdesign/core/locales/zh-CN.generated.js';
import {themes} from '../astryx-themes.js';
import {AppHeader} from './components/AppHeader';
import {HistoryDrawer} from './components/HistoryDrawer';
import {SettingsDialog} from './components/SettingsDialog';
import {TranscriptPanel} from './components/TranscriptPanel';
import {VoiceStage} from './components/VoiceStage';
import {useLiveCall, type NoticeKind} from './hooks/useLiveCall';
import {
  DEFAULT_PREFERENCES,
  type Preferences,
  type VoiceId,
} from './lib/protocol';

const MODE_STORAGE_KEY = 'moss-live-color-mode';

type ColorMode = 'light' | 'dark';

function initialMode(): ColorMode {
  try {
    const saved = window.localStorage.getItem(MODE_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Storage can be blocked; fall back to the operating system preference.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export default function App() {
  const [mode, setMode] = useState<ColorMode>(initialMode);
  const theme = themes.moss;

  useEffect(() => {
    document.documentElement.dataset.colorMode = mode;
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      // Persisting the preference is optional.
    }
  }, [mode]);

  return (
    <Theme theme={theme} mode={mode}>
      <InternationalizationProvider
        locale="zh-CN"
        messages={{'zh-CN': zhCN}}>
        <LayerProvider>
          <LiveApp
            mode={mode}
            onToggleMode={() =>
              setMode(current => (current === 'dark' ? 'light' : 'dark'))
            }
          />
        </LayerProvider>
      </InternationalizationProvider>
    </Theme>
  );
}

function LiveApp({
  mode,
  onToggleMode,
}: {
  mode: ColorMode;
  onToggleMode: () => void;
}) {
  const showToast = useToast();
  const [voice, setVoice] = useState<VoiceId>('nuannuan');
  const [preferences, setPreferences] = useState<Preferences>({
    ...DEFAULT_PREFERENCES,
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const isWide = useMediaQuery('(min-width: 64rem)');
  const isCompact = useMediaQuery('(max-width: 44rem)');

  const notify = useCallback(
    (message: string, kind: NoticeKind) => {
      showToast({
        body: message,
        type: kind,
        isAutoHide: true,
        autoHideDuration: 6000,
        uniqueID: 'moss-live-notice',
        collisionBehavior: 'overwrite',
      });
    },
    [showToast],
  );

  const call = useLiveCall({onNotice: notify});
  const visibleCount = useMemo(
    () => call.entries.filter(entry => entry.visible && entry.text).length,
    [call.entries],
  );

  useEffect(() => {
    if (isWide) setHistoryOpen(false);
  }, [isWide]);

  const handleCall = () => {
    if (
      call.phase === 'active' ||
      call.phase === 'requesting' ||
      call.phase === 'connecting'
    ) {
      call.hangup();
      return;
    }
    call.start({voice, ...preferences});
  };

  const handleSaveSettings = (next: Preferences) => {
    setPreferences(next);
    notify('设置已保存，将在下次对话时生效', 'info');
  };

  return (
    <>
      <AppShell
        contentPadding={4}
        topNav={
          <AppHeader
            mode={mode}
            isCompact={isCompact}
            visibleCount={visibleCount}
            onToggleMode={onToggleMode}
            onOpenHistory={() => setHistoryOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        }>
        <VStack
          className="workspace"
          gap={5}
          width="100%"
          maxWidth={1280}>
          <Grid
            className="workspace-grid"
            columns={12}
            gap={5}
            width="100%"
            align="start">
            <GridSpan columns={isWide ? 7 : 'full'}>
              <VoiceStage
                phase={call.phase}
                copy={call.copy}
                elapsedSeconds={call.elapsedSeconds}
                micMuted={call.micMuted}
                speakerMuted={call.speakerMuted}
                voice={voice}
                signalRef={call.signalRef}
                onVoiceChange={setVoice}
                onCall={handleCall}
                onToggleMic={call.toggleMic}
                onToggleSpeaker={call.toggleSpeaker}
              />
            </GridSpan>
            {isWide ? (
              <GridSpan columns={5} className="transcript-rail">
                <TranscriptPanel
                  variant="rail"
                  entries={call.entries}
                  usageMs={call.usageMs}
                  isLive={call.phase === 'active'}
                />
              </GridSpan>
            ) : null}
          </Grid>
        </VStack>
      </AppShell>

      <SettingsDialog
        isOpen={settingsOpen}
        onOpenChange={setSettingsOpen}
        value={preferences}
        onSave={handleSaveSettings}
      />
      <HistoryDrawer
        isOpen={!isWide && historyOpen}
        onOpenChange={setHistoryOpen}
        entries={call.entries}
        usageMs={call.usageMs}
        isLive={call.phase === 'active'}
      />
    </>
  );
}
