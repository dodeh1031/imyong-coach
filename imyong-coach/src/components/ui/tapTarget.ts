/**
 * Astryx 입력칸 안의 단추는 칸(32px)보다 작아서(NumberInput의 지우기 × = 20px, Selector의 값 단추 = 20px 높이)
 * 휴대폰에서 누르기 어려워요. 누를 곳만 32px로 키웁니다 — 해당 칸의 controlClassName에 넣어 쓰세요.
 */
export const TAP_32_BUTTONS = "[&_button]:min-h-8 [&_button]:min-w-8";
