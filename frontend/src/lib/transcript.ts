import {responseKey, type EventData} from './protocol';

export interface TranscriptEntry {
  key: string;
  role: 'user' | 'assistant';
  text: string;
  interrupted: boolean;
  visible: boolean;
}

export function entryLabel(entry: TranscriptEntry): string {
  if (entry.role === 'user') return '我';
  return entry.interrupted ? 'MOSS · 已打断' : 'MOSS';
}

/**
 * Mirrors the MOSS transcript stream into stable turn entries. The service
 * sends full snapshots, including revisions of older turns, so entries are
 * updated in place and keep their original order.
 */
export class TranscriptTracker {
  private entries = new Map<string, TranscriptEntry>();
  private currentReply: string | null = null;
  private pendingInput: string | null = null;
  private sequence = 0;

  clear(): void {
    this.entries.clear();
    this.currentReply = null;
    this.pendingInput = null;
    this.sequence = 0;
  }

  snapshot(): TranscriptEntry[] {
    return Array.from(this.entries.values(), entry => ({...entry}));
  }

  private message(key: string, role: TranscriptEntry['role']): TranscriptEntry {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = {key, role, text: '', interrupted: false, visible: false};
      this.entries.set(key, entry);
    }
    return entry;
  }

  /** Apply one server event; returns the new live caption when it changes. */
  apply(action: string, data: EventData): string | undefined {
    let entry: TranscriptEntry;

    if (action.startsWith('input.transcript.')) {
      const key =
        data.turn != null
          ? 'user-' + String(data.turn)
          : this.pendingInput ?? 'draft-' + ++this.sequence;
      this.pendingInput = action.endsWith('.updated') ? key : null;
      entry = this.message(key, 'user');
    } else {
      const replyKey =
        data.run_id != null ? responseKey(data) : this.currentReply;
      if (action === 'response.created') {
        const key = replyKey ?? 'reply-' + ++this.sequence;
        this.currentReply = key;
        const placeholder = this.message(key, 'assistant');
        placeholder.visible = false;
        return undefined;
      }
      if (action === 'response.ended' || action === 'response.interrupted') {
        if (!replyKey) return undefined;
        const existing = this.entries.get(replyKey);
        if (this.currentReply === replyKey) this.currentReply = null;
        if (!existing) return undefined;
        if (action === 'response.interrupted') {
          existing.interrupted = true;
        } else if (!existing.text) {
          this.entries.delete(replyKey);
          return undefined;
        } else {
          return undefined;
        }
        entry = existing;
      } else if (action.startsWith('output.transcript.')) {
        const key = replyKey ?? 'reply-' + ++this.sequence;
        this.currentReply = key;
        entry = this.message(key, 'assistant');
        if (action.endsWith('.done')) this.currentReply = null;
      } else {
        return undefined;
      }
    }

    if (typeof data.text === 'string') entry.text = data.text;
    entry.visible = entry.text.length > 0;
    if (action.endsWith('.revised')) return undefined;
    return entry.text;
  }
}

export function exportTranscript(entries: TranscriptEntry[]): void {
  const text = entries
    .filter(entry => entry.visible && entry.text)
    .map(entry => `${entryLabel(entry)}\u3000${entry.text}`)
    .join('\n\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([text], {type: 'text/plain;charset=utf-8'}),
  );
  link.download = 'MOSS-Live-对话记录.txt';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
