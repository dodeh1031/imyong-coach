import type { Metadata } from "next";
import { LessonPlanWorkbench } from "@/components/lessonPlan/LessonPlanWorkbench";

export const metadata: Metadata = { title: "교수·학습과정안 쓰기 (인천) · 임용 2차 AI 코치" };

export default function LessonPlanPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <LessonPlanWorkbench />
    </div>
  );
}
