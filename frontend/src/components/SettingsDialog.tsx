import {useEffect, useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {HStack} from '@astryxdesign/core/HStack';
import {
  Layout,
  LayoutContent,
  LayoutFooter,
} from '@astryxdesign/core/Layout';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl';
import {Selector} from '@astryxdesign/core/Selector';
import {StackItem} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {VStack} from '@astryxdesign/core/VStack';
import {
  DEFAULT_PREFERENCES,
  LANGUAGES,
  PRESETS,
  findPreset,
  type Language,
  type Preferences,
  type Preset,
} from '../lib/protocol';

interface SettingsDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  value: Preferences;
  onSave: (next: Preferences) => void;
}

const languageOptions = LANGUAGES.map(({value, label}) => ({
  value,
  label,
}));

export function SettingsDialog({
  isOpen,
  onOpenChange,
  value,
  onSave,
}: SettingsDialogProps) {
  const [draft, setDraft] = useState<Preferences>(value);

  useEffect(() => {
    if (isOpen) setDraft(value);
  }, [isOpen, value]);

  const save = () => {
    onSave({...draft, instructions: draft.instructions.slice(0, 2000)});
    onOpenChange(false);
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
            title="对话设置"
            subtitle="MOSS-Live 1.1 · 更改将在下次对话时生效"
            onOpenChange={onOpenChange}
          />
        }
        content={
          <LayoutContent>
            <VStack className="settings-fields" gap={5} paddingBlockStart={4}>
              <Selector
                label="回复语言"
                options={languageOptions}
                value={draft.language}
                onChange={next => {
                  if (next) {
                    setDraft(current => ({
                      ...current,
                      language: next as Language,
                    }));
                  }
                }}
                description="MOSS 会用你选择的语言回复。"
                width="100%"
              />

              <VStack gap={2}>
                <Text type="label" weight="semibold" as="p">
                  接话方式
                </Text>
                <SegmentedControl
                  label="接话方式"
                  value={draft.preset}
                  onChange={next =>
                    setDraft(current => ({
                      ...current,
                      preset: next as Preset,
                    }))
                  }
                  layout="fill">
                  {PRESETS.map(preset => (
                    <SegmentedControlItem
                      key={preset.value}
                      value={preset.value}
                      label={preset.label}
                    />
                  ))}
                </SegmentedControl>
                <Text type="supporting" color="secondary" as="p">
                  {findPreset(draft.preset).description}
                </Text>
              </VStack>

              <TextArea
                label="对话指令"
                description="用一两句话告诉 MOSS 如何回答。"
                value={draft.instructions}
                onChange={next =>
                  setDraft(current => ({...current, instructions: next}))
                }
                placeholder="例如，请用简短的句子回答我。"
                maxLength={2000}
                rows={4}
                isOptional
                width="100%"
              />
            </VStack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider>
            <HStack gap={2} vAlign="center">
              <Button
                label="恢复默认"
                variant="secondary"
                onClick={() => setDraft({...DEFAULT_PREFERENCES})}
              />
              <StackItem size="fill" />
              <Button label="保存设置" variant="primary" onClick={save} />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}
