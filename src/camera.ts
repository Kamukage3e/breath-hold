import { decodeMetrics } from "@smartspectra/node-sdk/messages";
import { breathingMetrics, SmartSpectraErrorCode, SmartSpectraSDK, ValidationCode } from "@smartspectra/node-sdk/renderer";
import type { BreathSource } from "./source.ts";
import { TraceReader } from "./trace.ts";

function camera(apiKey: string): BreathSource {
  const sdk = new SmartSpectraSDK({ apiKey, requestedMetrics: [...breathingMetrics], enableTelemetry: false });
  return {
    async start(onSample, onHint, onFail) {
      const reader = new TraceReader();
      sdk.on("metrics", (buf) => {
        for (const sample of reader.read(decodeMetrics(buf).breathing?.upperTrace ?? [])) onSample(sample);
      });
      sdk.on("validationStatus", (code, _timeUs, hint) => onHint(code === ValidationCode.kOk ? "" : hint));
      sdk.on("error", (code, message, retryable) => {
        if (code === SmartSpectraErrorCode.kAuthenticationFailed) onFail("Presage did not accept this API key. Check it and try again.");
        else if (!retryable) onFail(`The camera reading stopped: ${message}`);
      });
      await sdk.start();
    },
    async stop() {
      try {
        await sdk.stop();
      } finally {
        sdk.destroy();
      }
    },
  };
}

/** Builds the camera source from the person's own key. Undefined in a browser, where the kit cannot run. */
export const cameraSource = "__smartspectraBridge" in globalThis ? camera : undefined;
