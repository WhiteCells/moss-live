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
import {AuthGate} from './components/AuthGate';
import {HistoryDrawer} from './components/HistoryDrawer';
import {SettingsDialog} from './components/SettingsDialog';
import {TranscriptPanel} from './components/TranscriptPanel';
import {VoiceCloneDialog} from './components/VoiceCloneDialog';
import {VoiceStage} from './components/VoiceStage';
import {useLiveCall, type NoticeKind} from './hooks/useLiveCall';
import {ApiError} from './lib/api';
import {
  clearAuthKey,
  loadAuthKey,
  saveAuthKey,
} from './lib/auth';
import {
  DEFAULT_PREFERENCES,
  FALLBACK_VOICES,
  type Voice,
  type Preferences,
  type VoiceId,
} from './lib/protocol';
import {fetchVoiceCatalog} from './lib/voices';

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
          <AuthRoot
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

function AuthRoot({
  mode,
  onToggleMode,
}: {
  mode: ColorMode;
  onToggleMode: () => void;
}) {
  const [authKey, setAuthKey] = useState<string>(loadAuthKey);
  const [notice, setNotice] = useState<string | null>(null);

  const handleAuthenticated = useCallback((key: string) => {
    saveAuthKey(key);
    setNotice(null);
    setAuthKey(key);
  }, []);

  const handleUnauthorized = useCallback((message?: string) => {
    clearAuthKey();
    setNotice(message ?? '访问密钥无效，请重新输入。');
    setAuthKey('');
  }, []);

  const handleLock = useCallback(() => {
    clearAuthKey();
    setNotice(null);
    setAuthKey('');
  }, []);

  if (!authKey) {
    return <AuthGate notice={notice} onAuthenticated={handleAuthenticated} />;
  }
  return (
    <LiveApp
      authKey={authKey}
      mode={mode}
      onToggleMode={onToggleMode}
      onUnauthorized={handleUnauthorized}
      onLock={handleLock}
    />
  );
}

function LiveApp({
  authKey,
  mode,
  onToggleMode,
  onUnauthorized,
  onLock,
}: {
  authKey: string;
  mode: ColorMode;
  onToggleMode: () => void;
  onUnauthorized: (message?: string) => void;
  onLock: () => void;
}) {
  const showToast = useToast();
  const [voice, setVoice] = useState<VoiceId>(FALLBACK_VOICES[0].id);
  const [voices, setVoices] = useState<readonly Voice[]>(FALLBACK_VOICES);
  const [preferences, setPreferences] = useState<Preferences>({
    ...DEFAULT_PREFERENCES,
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [cloneOpen, setCloneOpen] = useState(false);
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

  const call = useLiveCall({onNotice: notify, onAuthError: onUnauthorized});
  const visibleCount = useMemo(
    () => call.entries.filter(entry => entry.visible && entry.text).length,
    [call.entries],
  );

  useEffect(() => {
    if (isWide) setHistoryOpen(false);
  }, [isWide]);

  useEffect(() => {
    let active = true;
    fetchVoiceCatalog(authKey)
      .then(catalog => {
        if (active && catalog.length) setVoices(catalog);
      })
      .catch((caught: unknown) => {
        if (active && caught instanceof ApiError && caught.status === 401) {
          onUnauthorized(caught.message);
        }
        // Otherwise keep the bundled voices when the catalog is unavailable.
      });
    return () => {
      active = false;
    };
  }, [authKey, onUnauthorized]);

  useEffect(() => {
    if (!voices.some(item => item.id === voice)) {
      setVoice(voices[0]?.id ?? FALLBACK_VOICES[0].id);
    }
  }, [voice, voices]);

  const handleCall = () => {
    if (
      call.phase === 'active' ||
      call.phase === 'requesting' ||
      call.phase === 'connecting'
    ) {
      call.hangup();
      return;
    }
    call.start({voice, ...preferences, auth_key: authKey});
  };

  const handleSaveSettings = (next: Preferences) => {
    setPreferences(next);
    notify('设置已保存，将在下次对话时生效', 'info');
  };

  const handleVoiceCreated = (created: Voice) => {
    setVoices(current =>
      current.some(item => item.id === created.id)
        ? current
        : [...current, created],
    );
    setVoice(created.id);
    setCloneOpen(false);
    notify(`已添加自定义音色「${created.name}」`, 'info');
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
            onLock={onLock}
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
                voices={voices}
                signalRef={call.signalRef}
                onVoiceChange={setVoice}
                onCloneVoice={() => setCloneOpen(true)}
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
      <VoiceCloneDialog
        isOpen={cloneOpen}
        onOpenChange={setCloneOpen}
        onCreated={handleVoiceCreated}
        authKey={authKey}
        onUnauthorized={onUnauthorized}
      />
    </>
  );
}
