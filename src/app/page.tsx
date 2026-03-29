"use client";

import * as React from "react";
import {
  FileVideo,
  Loader2,
  UploadCloud,
  Wifi,
  WifiOff,
  Activity,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { ReportData, DetectedObject } from "@/lib/types";
import { Logo } from "@/components/logo";
import ReportDisplay from "@/components/report-display";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { generateSummaryAction } from "@/lib/actions";

type ViewState = "idle" | "preview" | "processing" | "report" | "error";
type BackendStatus = "checking" | "online" | "offline" | "error";


const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://127.0.0.1:8000";

export default function Home() {
  const [videoFile, setVideoFile] = React.useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = React.useState<string | null>(
    null
  );
  const [processingProgress, setProcessingProgress] = React.useState(0);
  const [report, setReport] = React.useState<ReportData | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [viewState, setViewState] = React.useState<ViewState>("idle");
  const [backendStatus, setBackendStatus] = React.useState<BackendStatus>('checking');
  const [backendError, setBackendError] = React.useState<string | null>(null);
  const [confidence, setConfidence] = React.useState(35);


  const progressIntervalRef = React.useRef<NodeJS.Timeout | null>(null);

  const { toast } = useToast();
  
  React.useEffect(() => {
    const checkBackendStatus = async () => {
      try {
        const response = await fetch(`${BACKEND_URL}/health`);
        if (response.ok) {
          const data = await response.json();
          if (data.status === 'ok') {
            setBackendStatus('online');
            toast({
              title: "Backend Connected",
              description: data.message || "The analysis server is ready.",
            });
          } else {
            setBackendStatus('error');
            setBackendError(data.message || "An unspecified error occurred on the backend.");
            toast({
              variant: "destructive",
              title: "Backend Model Error",
              description: data.message || "The model on the backend failed to load. Check the backend logs.",
            });
          }
        } else {
          // Non-200 response
           setBackendStatus('offline');
           setBackendError(`The backend server is not responding correctly. Status: ${response.status}`);
        }
      } catch (error) {
        // Network error
        setBackendStatus('offline');
        setBackendError("Could not connect to the analysis server. Please ensure the Python backend is running and there are no network issues.");
      }
    };
    checkBackendStatus();
  }, [toast]);

  React.useEffect(() => {
    return () => {
      if (videoPreviewUrl) {
        URL.revokeObjectURL(videoPreviewUrl);
      }
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
      }
    };
  }, [videoPreviewUrl]);

  const handleFileChange = (file: File | null) => {
    if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
    setProcessingProgress(0);
    setReport(null);
    setError(null);

    if (file) {
      if (file.size > 100 * 1024 * 1024) { // 100MB limit
        toast({
          variant: "destructive",
          title: "File too large",
          description: "Please upload a video file smaller than 100MB.",
        });
        setVideoFile(null);
        setVideoPreviewUrl(null);
        setViewState("idle");
        return;
      }
      setVideoFile(file);
      const url = URL.createObjectURL(file);
      setVideoPreviewUrl(url);
      setViewState("preview");
    } else {
      setVideoFile(null);
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
      setVideoPreviewUrl(null);
      setViewState("idle");
    }
  };

  const handleProcessVideo = async () => {
    if (!videoFile) return;

    setViewState("processing");
    setError(null);
    setReport(null);
    setProcessingProgress(0);

    progressIntervalRef.current = setInterval(() => {
      setProcessingProgress((prev) => {
        if (prev >= 95) {
          if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
          return 95;
        }
        return prev + 5;
      });
    }, 200);

    try {
      const formData = new FormData();
      formData.append('file', videoFile);
      formData.append('confidence', String(confidence / 100));


      const backendResponse = await fetch(`${BACKEND_URL}/predict`, {
        method: 'POST',
        body: formData,
      });

      if (!backendResponse.ok) {
        let errorDetail = "No details provided by server.";
        try {
            const errorJson = await backendResponse.json();
            errorDetail = errorJson.detail || JSON.stringify(errorJson);
        } catch {
            errorDetail = await backendResponse.text();
        }
        throw new Error(`Analysis server failed with status ${backendResponse.status}. Detail: ${errorDetail}`);
      }
      
      const analysisResult: { detectedObjects: DetectedObject[] } = await backendResponse.json();

      if (!analysisResult.detectedObjects) {
        throw new Error("Analysis server did not return detected objects in the response.");
      }

      // Generate summary via server action
      const uniqueObjects = Array.from(new Set(analysisResult.detectedObjects.map(o => o.object)));
      const summaryResponse = await generateSummaryAction({ objects: uniqueObjects });

      if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
      setProcessingProgress(100);

      const finalReport: ReportData = {
        detectedObjects: analysisResult.detectedObjects,
        summary: summaryResponse.summary,
      };
      
      setReport(finalReport);
      setViewState("report");

      // If the AI summary failed, show a toast.
      if (summaryResponse.error) {
          toast({
              variant: "destructive",
              title: "AI Summary Failed",
              description: summaryResponse.summary,
          });
      }

    } catch (err) {
      if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
      setProcessingProgress(0);
      
      let errorMessage = "An unknown error occurred.";
      if (err instanceof TypeError && err.message.includes('Failed to fetch')) {
        errorMessage = `Could not connect to the analysis server. Please ensure the Python backend is running at ${BACKEND_URL} and that there are no network issues.`;
      } else if (err instanceof Error) {
        errorMessage = err.message;
      }
      
      setError(errorMessage);
      setViewState("error");
      toast({
        variant: "destructive",
        title: "Processing Failed",
        description: errorMessage,
      });
    }
  };

  const isProcessing = viewState === "processing";
  const canUpload = backendStatus === 'online' && !isProcessing;

  return (
    <div className="flex min-h-screen w-full flex-col bg-background">
      <header className="sticky top-0 z-10 flex h-16 items-center gap-4 border-b bg-background/80 px-4 backdrop-blur-sm md:px-6">
        <Logo />
        <h1 className="font-headline text-xl font-semibold text-foreground">
          Vision Insights
        </h1>
      </header>
      <main className="flex-1 p-4 md:p-8">
        <div className="grid gap-8 lg:grid-cols-3">
          <div className="flex flex-col gap-8 lg:col-span-1">
            <Card>
              <CardHeader className="flex flex-row items-start justify-between">
                <div className="flex flex-row items-center gap-4">
                  <FileVideo className="size-8 text-primary" />
                  <div>
                    <CardTitle>Video Upload</CardTitle>
                    <CardDescription>
                      Upload a video for analysis (Max 100MB)
                    </CardDescription>
                  </div>
                </div>
                <BackendStatusIndicator status={backendStatus}/>
              </CardHeader>
              <CardContent className="space-y-4">
                <VideoUpload onFileChange={handleFileChange} disabled={!canUpload} />
                 <div className="space-y-2 pt-2">
                  <Label htmlFor="confidence">Confidence Threshold: {confidence}%</Label>
                  <Slider
                    id="confidence"
                    min={0}
                    max={100}
                    step={1}
                    value={[confidence]}
                    onValueChange={(value) => setConfidence(value[0])}
                    disabled={!canUpload}
                  />
                </div>
                <Button
                  onClick={handleProcessVideo}
                  disabled={!videoFile || !canUpload}
                  className="w-full"
                >
                  {isProcessing ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : null}
                  {isProcessing ? "Processing..." : "Process Video"}
                </Button>
              </CardContent>
            </Card>
            { (backendStatus === 'offline' || backendStatus === 'error') && (
              <Card className="bg-destructive/10 border-destructive/50">
                  <CardHeader>
                    <CardTitle className="text-destructive text-lg">Backend Connection Error</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-destructive-foreground/90">{backendError}</p>
                    <p className="text-sm text-destructive-foreground/90 mt-2">Please ensure you have started the Python server from the `backend` directory by running: <code className="bg-destructive/20 p-1 rounded text-destructive-foreground">uvicorn main:app --reload</code></p>
                  </CardContent>
              </Card>
            )}
          </div>

          <div className="lg:col-span-2">
            <Card className="min-h-[500px]">
              <CardContent className="p-6 h-full flex flex-col items-center justify-center">
                {viewState === "idle" && <RightPaneIdle />}
                {viewState === "preview" && videoPreviewUrl && (
                  <video src={videoPreviewUrl} controls className="w-full max-w-2xl rounded-lg" />
                )}
                {viewState === "processing" && (
                  <RightPaneProcessing progress={processingProgress} />
                )}
                {viewState === "report" && report && videoPreviewUrl && <ReportDisplay report={report} videoUrl={videoPreviewUrl} />}
                {viewState === "error" && error && (
                  <div className="text-center text-destructive max-w-xl mx-auto">
                    <h3 className="text-lg font-semibold">An Error Occurred</h3>
                    <p className="text-sm mt-2 whitespace-pre-wrap">{error}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}

const BackendStatusIndicator = ({ status }: { status: BackendStatus }) => {
  const statusConfig = {
    checking: {
      icon: <Activity className="h-5 w-5 text-muted-foreground animate-pulse" />,
      text: "Checking...",
      className: "text-muted-foreground"
    },
    online: {
      icon: <Wifi className="h-5 w-5 text-green-500" />,
      text: "Online",
      className: "text-green-500"
    },
    offline: {
      icon: <WifiOff className="h-5 w-5 text-destructive" />,
      text: "Offline",
      className: "text-destructive"
    },
     error: {
      icon: <WifiOff className="h-5 w-5 text-destructive" />,
      text: "Error",
      className: "text-destructive"
    },
  };

  const { icon, text, className } = statusConfig[status];

  return (
    <div className={`flex items-center gap-2 text-sm font-medium ${className}`}>
      {icon}
      <span>{text}</span>
    </div>
  );
};

const VideoUpload = ({ onFileChange, disabled }: { onFileChange: (file: File | null) => void; disabled: boolean; }) => {
  const [isDragging, setIsDragging] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    if (e.type === "dragenter" || e.type === "dragover") {
      setIsDragging(true);
    } else if (e.type === "dragleave") {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      onFileChange(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.target.files && e.target.files[0]) {
      onFileChange(e.target.files[0]);
    }
  };
  
  return (
    <div
      onDragEnter={handleDrag}
      onDragLeave={handleDrag}
      onDragOver={handleDrop}
      onDrop={handleDrop}
      onClick={() => !disabled && inputRef.current?.click()}
      className={`flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-lg transition-colors ${
        isDragging ? 'border-primary bg-primary/10' : 'border-border'
      } ${disabled ? 'cursor-not-allowed opacity-50 bg-muted/50' : 'cursor-pointer hover:border-primary/50'}`}
    >
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept="video/mp4,video/mov,video/avi,video/quicktime"
        onChange={handleChange}
        disabled={disabled}
      />
      <UploadCloud className="w-10 h-10 mb-2 text-muted-foreground" />
      <p className="text-sm text-muted-foreground text-center">
        <span className="font-semibold text-primary">Click to upload</span> or drag and drop
      </p>
      <p className="text-xs text-muted-foreground">MP4, MOV, or AVI</p>
    </div>
  );
};


const RightPaneIdle = () => (
  <div className="text-center text-muted-foreground">
    <FileVideo className="mx-auto h-16 w-16" />
    <h3 className="mt-4 text-lg font-semibold">No Video Selected</h3>
    <p>Upload a video to begin analysis.</p>
  </div>
);

const RightPaneProcessing = ({ progress }: { progress: number }) => (
  <div className="flex w-full max-w-md flex-col items-center gap-4 text-center">
    <Loader2 className="h-16 w-16 animate-spin text-primary" />
    <h3 className="text-xl font-semibold font-headline">
      Analyzing Video...
    </h3>
    <p className="text-muted-foreground">
      This should take a few moments. Please don't close this page.
    </p>
    <Progress value={progress} className="w-full" />
  </div>
);
