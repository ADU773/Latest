export type DetectedObject = {
  id: number;
  timestamp: string;
  timestampSeconds?: number; // precise float (new backend); fallback to parsing timestamp string
  object: string;
  confidence: number;
  box: [number, number, number, number]; // [x1, y1, x2, y2] normalized
};

export type ReportData = {
  summary: string;
  tags?: string[];
  detectedObjects: DetectedObject[];
};
