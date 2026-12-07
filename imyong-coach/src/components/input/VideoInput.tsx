"use client";

import { useState } from "react";
import clsx from "clsx";
import { Camera, Upload } from "lucide-react";
import { useSessionStore, type VideoSource } from "@/lib/store";
import { VideoDropzone } from "@/components/input/VideoDropzone";
import { WebcamRecorder } from "@/components/input/WebcamRecorder";

const TABS: { id: VideoSource; label: string; icon: typeof Upload }[] = [
  { id: "upload", label: "파일 업로드", icon: Upload },
  { id: "webcam", label: "웹캠 녹화", icon: Camera },
];

export function VideoInput() {
  // 영상이 다른 곳(실전 모드 등)에서 들어오면 그 방식의 탭으로 (영상을 지울 때는 탭 그대로)
  const source = useSessionStore((s) => s.video?.source ?? null);
  const [tab, setTab] = useState<VideoSource>(source ?? "upload");
  const [prevSource, setPrevSource] = useState(source);
  if (source !== prevSource) {
    setPrevSource(source);
    if (source) setTab(source);
  }

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="영상 입력 방식"
        className="inline-flex rounded-lg bg-slate-100 p-1"
        onKeyDown={(e) => {
          // ←/→, Home/End로 탭 바꾸기 (두 개라 어느 쪽이든 다른 탭으로)
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
          e.preventDefault();
          const next: VideoSource = e.key === "Home" ? "upload" : e.key === "End" ? "webcam" : tab === "upload" ? "webcam" : "upload";
          setTab(next);
          document.getElementById(`video-tab-${next}`)?.focus();
        }}
      >
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`video-tab-${id}`}
            aria-selected={tab === id}
            tabIndex={tab === id ? 0 : -1}
            aria-controls={`video-panel-${id}`}
            onClick={() => setTab(id)}
            className={clsx(
              "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              tab === id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-800",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`video-panel-${tab}`} aria-labelledby={`video-tab-${tab}`}>
        {tab === "upload" ? <VideoDropzone /> : <WebcamRecorder />}
      </div>
    </div>
  );
}
