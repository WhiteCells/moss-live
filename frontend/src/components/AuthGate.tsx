import {useState} from 'react';
import {AppShell} from '@astryxdesign/core/AppShell';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Heading} from '@astryxdesign/core/Heading';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {VStack} from '@astryxdesign/core/VStack';
import {ApiError} from '../lib/api';
import {verifyAuthKey} from '../lib/auth';

interface AuthGateProps {
  notice: string | null;
  onAuthenticated: (authKey: string) => void;
}

export function AuthGate({notice, onAuthenticated}: AuthGateProps) {
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(notice);
  const [checking, setChecking] = useState(false);

  const submit = async () => {
    const trimmed = key.trim();
    if (!trimmed) {
      setError('请输入访问密钥。');
      return;
    }
    setChecking(true);
    setError(null);
    try {
      await verifyAuthKey(trimmed);
      onAuthenticated(trimmed);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : '访问密钥验证失败，请稍后重试。',
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <AppShell contentPadding={4}>
      <VStack
        className="auth-gate"
        gap={4}
        hAlign="center"
        justify="center"
        width="100%">
        <Card padding={6} elevation="low" maxWidth={420} className="auth-card">
          <VStack gap={5} hAlign="stretch">
            <VStack gap={2} hAlign="center">
              <img
                src="/mark.svg"
                alt=""
                className="auth-logo"
                aria-hidden="true"
              />
              <Heading level={1} type="display-3" justify="center">
                MOSS Live
              </Heading>
              <Text type="body" color="secondary" justify="center" as="p">
                请输入访问密钥后继续使用
              </Text>
            </VStack>

            {error ? (
              <Banner
                status="error"
                title="访问受限"
                description={error}
              />
            ) : null}

            <TextInput
              label="访问密钥"
              type="password"
              value={key}
              onChange={value => {
                setKey(value);
                if (error) setError(null);
              }}
              placeholder="请输入服务端配置的 AUTH_KEY"
              autoComplete="off"
              hasAutoFocus
              width="100%"
              onEnter={() => {
                if (!checking) void submit();
              }}
            />

            <Button
              label="进入"
              variant="primary"
              size="lg"
              isLoading={checking}
              onClick={() => void submit()}
              width="100%"
            />
          </VStack>
        </Card>
      </VStack>
    </AppShell>
  );
}
