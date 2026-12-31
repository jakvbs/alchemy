interface Env {
  dataset: string;
}

class LocalAnalyticsEngineDataset implements AnalyticsEngineDataset {
  writeDataPoint(_event?: AnalyticsEngineDataPoint): void {
    // no-op in local dev, matching Miniflare's behavior
  }
}

export default function makeBinding(_env: Env): AnalyticsEngineDataset {
  return new LocalAnalyticsEngineDataset();
}
