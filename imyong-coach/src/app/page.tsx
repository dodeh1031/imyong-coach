import { AnalysisInputForm } from "@/components/input/AnalysisInputForm";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">연습 영상 AI 분석</h1>
        <p className="mt-2 text-sm text-slate-600 sm:text-base">
          심층면접·수업실연 연습 영상을 올리면 채점표 점수와 장면별 피드백, 다음 연습에서 집중할 점을 받아볼 수 있어요.
        </p>
      </div>
      <AnalysisInputForm />
    </div>
  );
}
