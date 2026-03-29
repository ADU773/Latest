"use client";

import React from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Button } from "./ui/button";
import { Download, FileVideo, ListTree, Loader2 } from "lucide-react";
import { ReportData } from "@/lib/types";
import { exportToCsv } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

type ReportDisplayProps = {
  report: ReportData;
  videoUrl: string;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const parseTimestamp = (ts: string): number => {
  const [minutes, seconds] = ts.split(":").map(Number);
  return minutes * 60 + seconds;
};

const getBoxColor = (objectType: string) => {
  if (objectType === "person") return "border-blue-500";
  if (objectType === "car") return "border-yellow-400";
  if (objectType === "trash") return "border-red-500";
  return "border-green-500";
};

const getTextColor = (objectType: string) => {
  if (objectType === "person") return "text-blue-400";
  if (objectType === "car") return "text-yellow-400";
  if (objectType === "trash") return "text-red-400";
  return "text-green-400";
};

const getBadgeVariant = (objectType: string): "default" | "secondary" | "destructive" | "outline" => {
  if (objectType === "trash") return "destructive";
  if (objectType === "person") return "default";
  return "secondary";
};

// ---------------------------------------------------------------------------
// Build a summary table: one row per unique tracked object (class + id)
// Columns: object type, track id, first seen timestamp, # detections, avg confidence
// ---------------------------------------------------------------------------
type ObjectSummary = {
  key: string;
  object: string;
  id: number;
  firstSeen: string;
  detectionCount: number;
  avgConfidence: number;
};

function buildObjectSummary(
  detectedObjects: ReportData["detectedObjects"]
): ObjectSummary[] {
  const map = new Map<string, ObjectSummary>();

  for (const obj of detectedObjects) {
    const key = `${obj.object}-${obj.id}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        key,
        object: obj.object,
        id: obj.id,
        firstSeen: obj.timestamp,
        detectionCount: 1,
        avgConfidence: obj.confidence,
      });
    } else {
      // Update to keep earliest timestamp
      const existingTime =
        parseTimestamp(existing.firstSeen);
      const newTime =
        parseTimestamp(obj.timestamp);
      existing.firstSeen =
        newTime < existingTime ? obj.timestamp : existing.firstSeen;
      existing.detectionCount += 1;
      // Running average
      existing.avgConfidence =
        (existing.avgConfidence * (existing.detectionCount - 1) +
          obj.confidence) /
        existing.detectionCount;
    }
  }

  // Sort by class then first appearance
  return Array.from(map.values()).sort((a, b) => {
    if (a.object !== b.object) return a.object.localeCompare(b.object);
    return parseTimestamp(a.firstSeen) - parseTimestamp(b.firstSeen);
  });
}

// ---------------------------------------------------------------------------
// Video Analysis Player with bounding boxes
// ---------------------------------------------------------------------------
const VideoAnalysisPlayer = ({
  videoUrl,
  report,
}: {
  videoUrl: string;
  report: ReportData;
}) => {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [currentTime, setCurrentTime] = React.useState(0);

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
    }
  };

  // Show objects within a 0.3 s window, deduplicated per class (highest conf wins)
  const objectsToShow = React.useMemo(() => {
    const WINDOW = 0.3;
    const inWindow = report.detectedObjects.filter((obj) => {
      const objTime = obj.timestampSeconds ?? parseTimestamp(obj.timestamp);
      return currentTime >= objTime && currentTime < objTime + WINDOW;
    });
    const best = new Map<string, typeof inWindow[0]>();
    for (const obj of inWindow) {
      const existing = best.get(obj.object);
      if (!existing || obj.confidence > existing.confidence) {
        best.set(obj.object, obj);
      }
    }
    return Array.from(best.values());
  }, [currentTime, report.detectedObjects]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-4">
        <FileVideo className="h-6 w-6 text-primary" />
        <CardTitle>Video Analysis</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="relative w-full max-w-4xl mx-auto">
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            className="w-full rounded-lg bg-black"
            onTimeUpdate={handleTimeUpdate}
          />

          {/* Summary Overlay */}
          <div className="absolute top-2 left-2 p-2 bg-black/60 text-white text-sm rounded-md max-w-md pointer-events-none">
            {report.summary
              .split(".")
              .filter((s) => s.trim())
              .map((sentence, i) => (
                <p key={i}>{sentence.trim()}.</p>
              ))}
          </div>

          {/* Bounding Box Overlays */}
          <div className="absolute top-0 left-0 w-full h-full pointer-events-none">
            {objectsToShow.map((obj) => {
              const [x1, y1, x2, y2] = obj.box;
              const boxColor = getBoxColor(obj.object);
              const textColor = getTextColor(obj.object);

              return (
                <React.Fragment key={obj.object}>
                  <div
                    className={`absolute border-2 ${boxColor}`}
                    style={{
                      left: `${x1 * 100}%`,
                      top: `${y1 * 100}%`,
                      width: `${(x2 - x1) * 100}%`,
                      height: `${(y2 - y1) * 100}%`,
                    }}
                  />
                  <div
                    className={`absolute p-1 text-xs font-bold uppercase ${textColor}`}
                    style={{
                      left: `${x1 * 100}%`,
                      top: `calc(${y1 * 100}% - 1.2rem)`,
                      backgroundColor: "rgba(0,0,0,0.5)",
                      padding: "2px 4px",
                      borderRadius: "3px",
                      color: "white",
                    }}
                  >
                    {obj.object.replace("_", " ")} {obj.id}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

// ---------------------------------------------------------------------------
// Main Report Display
// ---------------------------------------------------------------------------
const ReportDisplay: React.FC<ReportDisplayProps> = ({ report, videoUrl }) => {
  const { toast } = useToast();
  const reportRef = React.useRef<HTMLDivElement>(null);
  const [isPdfGenerating, setIsPdfGenerating] = React.useState(false);

  // One row per unique tracked object (class + id)
  const objectSummaries = React.useMemo(
    () => buildObjectSummary(report.detectedObjects),
    [report.detectedObjects]
  );

  // Frequency chart: count of UNIQUE tracked IDs per class (not raw detections)
  const chartData = React.useMemo(() => {
    const uniquePerClass = new Map<string, Set<number>>();
    for (const obj of report.detectedObjects) {
      if (!uniquePerClass.has(obj.object)) {
        uniquePerClass.set(obj.object, new Set());
      }
      uniquePerClass.get(obj.object)!.add(obj.id);
    }
    return Array.from(uniquePerClass.entries())
      .map(([name, ids]) => ({ name, count: ids.size }))
      .sort((a, b) => b.count - a.count);
  }, [report.detectedObjects]);

  const handleDownloadCsv = () => {
    if (!objectSummaries.length) {
      toast({
        variant: "destructive",
        title: "No Data",
        description: "There are no detected objects to export.",
      });
      return;
    }
    exportToCsv(
      "vision_insights_report.csv",
      objectSummaries.map(({ key, ...rest }) => ({
        object: rest.object,
        trackId: rest.id,
        firstSeen: rest.firstSeen,
        detections: rest.detectionCount,
        avgConfidence: `${(rest.avgConfidence * 100).toFixed(1)}%`,
      }))
    );
    toast({
      title: "CSV Downloaded",
      description: `Exported ${objectSummaries.length} object(s) to vision_insights_report.csv`,
    });
  };

  const handleDownloadPdf = async () => {
    if (!reportRef.current) return;
    setIsPdfGenerating(true);
    try {
      const html2canvas = (await import("html2canvas")).default;
      const jsPDF = (await import("jspdf")).default;

      const canvas = await html2canvas(reportRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
        logging: false,
        ignoreElements: (el) =>
          el.tagName === "VIDEO" || el.tagName === "BUTTON",
      });

      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "pt",
        format: "a4",
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const margin = 30;
      const contentWidth = pdfWidth - margin * 2;
      const imgHeightPt = (canvas.height / canvas.width) * contentWidth;

      // Title header
      pdf.setFontSize(18);
      pdf.setTextColor(30, 30, 30);
      pdf.text("Vision Insights – Analysis Report", pdfWidth / 2, margin, { align: "center" });

      const titleHeight = 28;

      // Split image across multiple pages if needed
      let yOffset = 0;
      const usableHeight = pdfHeight - margin * 2 - titleHeight;

      while (yOffset < imgHeightPt) {
        const sliceHeight = Math.min(usableHeight, imgHeightPt - yOffset);
        const sourceY = (yOffset / imgHeightPt) * canvas.height;
        const sourceHeight = (sliceHeight / imgHeightPt) * canvas.height;

        const sliceCanvas = document.createElement("canvas");
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sourceHeight;
        const ctx = sliceCanvas.getContext("2d")!;
        ctx.drawImage(canvas, 0, sourceY, canvas.width, sourceHeight, 0, 0, canvas.width, sourceHeight);

        const sliceData = sliceCanvas.toDataURL("image/png");
        const yPos = yOffset === 0 ? margin + titleHeight : margin;
        pdf.addImage(sliceData, "PNG", margin, yPos, contentWidth, sliceHeight);

        yOffset += sliceHeight;
        if (yOffset < imgHeightPt) {
          pdf.addPage();
        }
      }

      pdf.save("vision_insights_report.pdf");
      toast({
        title: "PDF Downloaded",
        description: "Your analysis report has been saved as a PDF.",
      });
    } catch (err) {
      console.error("PDF generation error:", err);
      toast({
        variant: "destructive",
        title: "PDF Failed",
        description: "Could not generate the PDF. Please try again.",
      });
    } finally {
      setIsPdfGenerating(false);
    }
  };

  return (
    <div className="w-full space-y-6" ref={reportRef}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h2 className="text-2xl font-bold font-headline">Analysis Report</h2>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleDownloadCsv}>
            <Download className="mr-2 h-4 w-4" />
            CSV
          </Button>
          <Button variant="outline" onClick={handleDownloadPdf} disabled={isPdfGenerating}>
            {isPdfGenerating ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-2 h-4 w-4" />
            )}
            PDF
          </Button>
        </div>
      </div>

      <VideoAnalysisPlayer videoUrl={videoUrl} report={report} />

      {/* ── Detected Objects Table ──────────────────────────────────────── */}
      <Card>
        <CardHeader className="flex flex-row items-center gap-4">
          <ListTree className="h-6 w-6 text-primary" />
          <div>
            <CardTitle>Detected Objects</CardTitle>
            <CardDescription>
              {objectSummaries.length} unique object
              {objectSummaries.length !== 1 ? "s" : ""} tracked across the video
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <div className="max-h-[350px] overflow-auto">
            <Table>
              <TableHeader className="sticky top-0 bg-card">
                <TableRow>
                  <TableHead>Object</TableHead>
                  <TableHead>Track ID</TableHead>
                  <TableHead>First Seen</TableHead>
                  <TableHead className="text-right">Detections</TableHead>
                  <TableHead className="text-right">Avg Confidence</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {objectSummaries.map((item) => (
                  <TableRow key={item.key}>
                    <TableCell className="font-medium">
                      <Badge variant={getBadgeVariant(item.object)} className="capitalize">
                        {item.object.replace("_", " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">#{item.id}</TableCell>
                    <TableCell>{item.firstSeen}</TableCell>
                    <TableCell className="text-right">{item.detectionCount}</TableCell>
                    <TableCell className="text-right">
                      {(item.avgConfidence * 100).toFixed(1)}%
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* ── Frequency Chart ─────────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle>Object Detection Frequency</CardTitle>
          <CardDescription>
            Number of unique tracked objects per class
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 5, right: 20, left: -10, bottom: 5 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="hsl(var(--border))"
                />
                <XAxis
                  dataKey="name"
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                  label={{
                    value: "Unique objects",
                    angle: -90,
                    position: "insideLeft",
                    offset: 15,
                    style: { fontSize: 11, fill: "hsl(var(--muted-foreground))" },
                  }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "hsl(var(--card))",
                    borderColor: "hsl(var(--border))",
                    borderRadius: "var(--radius)",
                  }}
                  cursor={{ fill: "hsl(var(--primary) / 0.1)" }}
                  formatter={(value: number) => [`${value} unique`, "Count"]}
                />
                <Bar
                  dataKey="count"
                  fill="hsl(var(--primary))"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default ReportDisplay;
