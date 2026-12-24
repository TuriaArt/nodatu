// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudioModal } from "./AudioInputModal";
import * as stores from "../lib/stores";
import * as tauriBridge from "../lib/tauriBridge";

describe("AudioModal (native WASAPI)", () => {
  beforeEach(() => {
    vi.spyOn(tauriBridge, "isTauri").mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("distinguishes playing system apps from connected state and toggles to golden Подключено", async () => {
    const bitwig = {
      id: "app:4200:Bitwig Studio.exe",
      label: "● Bitwig Studio — relax-29-11-20226 · играет",
      kind: "application" as const,
      isDefault: false,
    };
    const aimp = {
      id: "app:777:AIMP.exe",
      label: "AIMP",
      kind: "application" as const,
      isDefault: false,
    };

    const active: stores.LiveAudioSourceState[] = [];
    vi.spyOn(stores, "listLiveAudioDevices").mockResolvedValue([bitwig, aimp]);
    vi.spyOn(stores, "getNativeAudioSources").mockImplementation(() => active);
    vi.spyOn(stores, "isNativeAudioActive").mockImplementation((id) => active.some((s) => s.id === id));
    const startSpy = vi.spyOn(stores, "startNativeAudio").mockImplementation(async (id) => {
      active.push({
        id,
        label: bitwig.label,
        kind: "application",
        sampleRate: 48000,
        fftSize: 2048,
        rms: 0.25,
        level: 0.42,
        bands: Array(40).fill(0),
        frequencyData: new Uint8Array(1024),
      });
      return bitwig;
    });
    const stopSpy = vi.spyOn(stores, "stopNativeAudio").mockImplementation(async (id) => {
      const idx = active.findIndex((s) => s.id === id);
      if (idx >= 0) active.splice(idx, 1);
    });

    const onToast = vi.fn();
    const { container } = render(<AudioModal open onClose={vi.fn()} onToast={onToast} />);

    await waitFor(() => {
      expect(container.querySelector(`[data-audio-device="${bitwig.id}"]`)).not.toBeNull();
    });

    const bitwigRow = () => container.querySelector<HTMLElement>(`[data-audio-device="${bitwig.id}"]`)!;
    expect(bitwigRow().dataset.audioConnected).toBe("false");
    expect(bitwigRow().textContent).toContain("Bitwig Studio — relax-29-11-20226");
    expect(bitwigRow().textContent).toContain("идёт звук");
    expect(bitwigRow().textContent).toContain("Подключить");

    fireEvent.click(bitwigRow().querySelector("button")!);
    await waitFor(() => {
      expect(startSpy).toHaveBeenCalledWith(bitwig.id);
      expect(bitwigRow().dataset.audioConnected).toBe("true");
      expect(bitwigRow().textContent).toContain("Подключено");
      expect(bitwigRow().textContent).not.toContain("идёт звук");
      expect(bitwigRow().textContent).toContain("0.42");
    });

    fireEvent.click(bitwigRow().querySelector("button")!);
    await waitFor(() => {
      expect(stopSpy).toHaveBeenCalledWith(bitwig.id);
      expect(bitwigRow().dataset.audioConnected).toBe("false");
      expect(bitwigRow().textContent).toContain("Подключить");
    });
  });
});
