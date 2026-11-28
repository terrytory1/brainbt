/**
 * 닉네임 욕설 필터. 띄어쓰기·특수문자·숫자를 끼워 넣어 피하는 경우도 잡는다.
 * 목록은 대표적인 것만 담았다. 운영하면서 신고를 보고 늘려 나갈 것.
 */
const BANNED = [
  // 한국어
  '시발', '씨발', '씨바', '시바', '씨빨', '쓰발', 'ㅅㅂ', 'ㅆㅂ',
  '병신', '븅신', '빙신', 'ㅂㅅ',
  '개새', '개색', '개세끼', '새끼', '색기',
  '좆', '존나', '졸라', 'ㅈㄴ',
  '미친', '미췬', 'ㅁㅊ',
  '지랄', 'ㅈㄹ',
  '닥쳐', '꺼져',
  '썅', '니미', '느금', '니애미', '애미', '애비', '엠창',
  '창녀', '걸레', '보지', '자지', '섹스',
  '장애인', '찐따', '한남', '김치녀', '틀딱',
  // 영어
  'fuck', 'fuk', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'nigger', 'nigga', 'faggot', 'whore', 'sex',
  // 사칭 방지
  '운영자', '관리자', 'admin',
];

/** 비교용 1: 소문자, 공백·숫자·특수문자 전부 제거 ("병1신" → "병신") */
function stripAll(s: string): string {
  return s.toLowerCase().replace(/[^a-z가-힣ㄱ-ㅎ]/g, '');
}

/** 비교용 2: 영어에서 흔한 치환(1→i, 0→o 등)을 되돌린 뒤 제거 ("sh1t" → "shit") */
function unLeet(s: string): string {
  return stripAll(
    s
      .toLowerCase()
      .replace(/[1!|]/g, 'i')
      .replace(/0/g, 'o')
      .replace(/3/g, 'e')
      .replace(/[4@]/g, 'a')
      .replace(/\$/g, 's'),
  );
}

export function hasProfanity(text: string): boolean {
  const forms = [stripAll(text), unLeet(text)];
  return BANNED.some((w) => {
    const bad = stripAll(w);
    return forms.some((f) => f.includes(bad));
  });
}

export const REPORT_REASONS = ['부적절한 닉네임', '비매너 (이모티콘 도배 등)', '부정행위 의심', '기타'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
