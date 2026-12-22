import { MidiOutputDeviceInfo } from './types';

interface MidiAccessLike {
  outputs: ReadonlyMap<string, MidiOutputLike>;
  onstatechange: (() => void) | null;
}

interface MidiOutputLike {
  id: string;
  name?: string | null;
  manufacturer?: string | null;
  send: (data: number[], timestamp?: number) => void;
}

export class WebMidiBridge {
  private access: MidiAccessLike | null = null;
  private listeners = new Set<() => void>();

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof (navigator as Navigator & { requestMIDIAccess?: unknown }).requestMIDIAccess === 'function';
  }

  public isConnected(): boolean {
    return this.access !== null;
  }

  public async connect(): Promise<{ ok: boolean; outputs: MidiOutputDeviceInfo[]; error?: string }> {
    if (!this.isSupported()) {
      return {
        ok: false,
        outputs: [],
        error: 'Web MIDI API is not available in this browser (try Chromium/Chrome/Edge with MIDI permission).',
      };
    }

    try {
      const req = (
        navigator as Navigator & {
          requestMIDIAccess: (opts?: { sysex?: boolean }) => Promise<MidiAccessLike>;
        }
      ).requestMIDIAccess;
      const access = await req.call(navigator, { sysex: false });
      access.onstatechange = () => {
        this.listeners.forEach((fn) => fn());
      };
      this.access = access;
      return { ok: true, outputs: this.getOutputs() };
    } catch {
      return {
        ok: false,
        outputs: [],
        error: 'MIDI access was blocked or denied by the browser sandbox.',
      };
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getOutputs(): MidiOutputDeviceInfo[] {
    if (!this.access) return [];
    const list: MidiOutputDeviceInfo[] = [];
    this.access.outputs.forEach((out) => {
      list.push({
        id: out.id,
        name: out.name || 'MIDI Output Port',
        manufacturer: out.manufacturer || 'External Device',
      });
    });
    return list;
  }

  private getOutputById(outputId: string): MidiOutputLike | null {
    if (!this.access || !outputId) return null;
    return this.access.outputs.get(outputId) ?? null;
  }

  public sendNote(
    outputId: string,
    channel: number,
    note: number,
    velocity: number,
    durationMs = 90
  ): boolean {
    const output = this.getOutputById(outputId);
    if (!output) return false;
    const ch = Math.max(0, Math.min(15, Math.round(channel) - 1));
    const clampedNote = Math.max(0, Math.min(127, Math.round(note)));
    const clampedVel = Math.max(1, Math.min(127, Math.round(velocity)));

    try {
      const now = performance.now();
      output.send([0x90 | ch, clampedNote, clampedVel], now);
      output.send([0x80 | ch, clampedNote, 0], now + Math.max(25, durationMs));
      return true;
    } catch {
      return false;
    }
  }

  public sendTransport(outputId: string, type: 'start' | 'stop'): boolean {
    const output = this.getOutputById(outputId);
    if (!output) return false;
    try {
      output.send([type === 'start' ? 0xfa : 0xfc]);
      return true;
    } catch {
      return false;
    }
  }

  public sendClockPulse(outputId: string): boolean {
    const output = this.getOutputById(outputId);
    if (!output) return false;
    try {
      output.send([0xf8]);
      return true;
    } catch {
      return false;
    }
  }
}
