import {useEffect, useState} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {FileInput} from '@astryxdesign/core/FileInput';
import {HStack} from '@astryxdesign/core/HStack';
import {
  Layout,
  LayoutContent,
  LayoutFooter,
} from '@astryxdesign/core/Layout';
import {StackItem} from '@astryxdesign/core/Stack';
import {TextInput} from '@astryxdesign/core/TextInput';
import {VStack} from '@astryxdesign/core/VStack';
import {ApiError} from '../lib/api';
import type {Voice} from '../lib/protocol';
import {
  cloneVoice,
  VOICE_NAME_MAX_LENGTH,
  VOICE_SAMPLE_EXTENSIONS,
  VOICE_SAMPLE_MAX_BYTES,
} from '../lib/voices';

interface VoiceCloneDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onCreated: (voice: Voice) => void;
  authKey: string;
  onUnauthorized: (message?: string) => void;
}

export function VoiceCloneDialog({
  isOpen,
  onOpenChange,
  onCreated,
  authKey,
  onUnauthorized,
}: VoiceCloneDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFile(null);
      setName('');
      setError(null);
      setSubmitting(false);
    }
  }, [isOpen]);

  const submit = async () => {
    if (!file) {
      setError('请先选择一段参考音频。');
      return;
    }
    const dot = file.name.lastIndexOf('.');
    const extension = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
    if (!VOICE_SAMPLE_EXTENSIONS.includes(extension)) {
      setError('仅支持 wav、mp3、m4a、flac 格式的参考音频。');
      return;
    }
    if (file.size > VOICE_SAMPLE_MAX_BYTES) {
      setError('参考音频不能超过 10 MB。');
      return;
    }
    const fallbackName =
      file.name.replace(/\.[^.]+$/, '').trim().slice(0, VOICE_NAME_MAX_LENGTH) ||
      '自定义音色';
    setSubmitting(true);
    setError(null);
    try {
      const created = await cloneVoice(
        file,
        name.trim() || fallbackName,
        authKey,
      );
      onCreated(created);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        onOpenChange(false);
        onUnauthorized(caught.message);
        return;
      }
      setError(
        caught instanceof Error
          ? caught.message
          : '克隆音色失败，请稍后重试。',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      width={540}
      maxHeight="min(48rem, calc(100dvh - 2rem))"
      purpose="form">
      <Layout
        height="fill"
        header={
          <DialogHeader
            title="克隆自定义音色"
            subtitle="上传一段参考音频，生成专属音色并立即选用"
            onOpenChange={onOpenChange}
          />
        }
        content={
          <LayoutContent>
            <VStack className="clone-fields" gap={5} paddingBlockStart={4}>
              {error ? (
                <Banner
                  status="error"
                  title="无法克隆音色"
                  description={error}
                />
              ) : null}
              <FileInput
                label="参考音频"
                value={file}
                onChange={files => {
                  const next = Array.isArray(files) ? files[0] ?? null : files;
                  setFile(next);
                  setError(null);
                }}
                accept=".wav,.mp3,.m4a,.flac,audio/wav,audio/mpeg,audio/mp4,audio/x-m4a,audio/flac"
                maxSize={VOICE_SAMPLE_MAX_BYTES}
                mode="dropzone"
                placeholder="选择或拖入音频文件"
                description="支持 wav / mp3 / m4a / flac，文件不超过 10 MB，参考音频时长不超过 30 秒。"
                isRequired
                isDisabled={submitting}
                width="100%"
              />
              <TextInput
                label="音色名称"
                value={name}
                onChange={next => setName(next.slice(0, VOICE_NAME_MAX_LENGTH))}
                placeholder="例如：我的声音"
                description="最多 40 个字符；留空时使用文件名。"
                isOptional
                isDisabled={submitting}
                width="100%"
              />
            </VStack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider>
            <HStack gap={2} vAlign="center">
              <StackItem size="fill" />
              <Button
                label="取消"
                variant="secondary"
                isDisabled={submitting}
                onClick={() => onOpenChange(false)}
              />
              <Button
                label="开始克隆"
                variant="primary"
                isLoading={submitting}
                onClick={() => void submit()}
              />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}
