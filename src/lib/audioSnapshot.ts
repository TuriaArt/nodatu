export interface AudioSnapshot { frequencyData: Uint8Array<ArrayBuffer>; sampleRate: number; fftSize: number; rms: number }

/** Buffers and result are reused; consume before the next read from this reader. */
export class AudioSnapshotReader {
  private frequencyData = new Uint8Array(0);
  private timeData = new Uint8Array(0);
  private snapshot: AudioSnapshot = { frequencyData: this.frequencyData, sampleRate: 0, fftSize: 0, rms: 0 };
  read(analyser: AnalyserNode, sampleRate: number): AudioSnapshot {
    if (this.frequencyData.length !== analyser.frequencyBinCount) this.frequencyData = new Uint8Array(analyser.frequencyBinCount);
    if (this.timeData.length !== analyser.fftSize) this.timeData = new Uint8Array(analyser.fftSize);
    analyser.getByteFrequencyData(this.frequencyData);
    analyser.getByteTimeDomainData(this.timeData);
    let sum = 0;
    for (const value of this.timeData) { const x = (value - 128) / 128; sum += x * x; }
    this.snapshot.frequencyData = this.frequencyData;
    this.snapshot.sampleRate = sampleRate;
    this.snapshot.fftSize = analyser.fftSize;
    this.snapshot.rms = Math.min(1, Math.sqrt(sum / this.timeData.length));
    return this.snapshot;
  }
}
export const isAudioNodeType = (type: string) => type === "Audio" || type === "Audio Analysis";
