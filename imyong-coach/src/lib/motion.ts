/** 스크롤 이동 방식: 운영체제에서 '동작 줄이기'를 켰으면 부드럽게 미끄러지지 않고 바로 이동 */
export function scrollBehavior(): ScrollBehavior {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "smooth";
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}
