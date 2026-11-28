/** 토큰 버킷: capacity 만큼 몰아서 보낼 수 있고, 초당 refillPerSec 개씩 다시 채워진다 */
export class TokenBucket {
  private tokens: number;
  private last = Date.now();

  constructor(
    private readonly capacity: number,
    private readonly refillPerSec: number,
  ) {
    this.tokens = capacity;
  }

  take(): boolean {
    const now = Date.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.refillPerSec);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/** 소켓 하나에 붙는 이벤트 제한 */
export const SOCKET_LIMITS = {
  /** 답 제출: 사람은 초당 8번 남짓이 한계 (minAnswerIntervalMs=120) */
  answer: { capacity: 20, refillPerSec: 15 },
  /** 매칭/방 만들기/프로필 조회 등: 연타 방지 */
  lobby: { capacity: 20, refillPerSec: 2 },
  /** 이모티콘 */
  emote: { capacity: 3, refillPerSec: 0.7 },
  /** 제한을 이만큼 넘기면 연결을 끊는다 */
  maxStrikes: 50,
};

/** IP 하나당 동시 연결 수 (학교·회사처럼 IP를 같이 쓰는 곳을 고려해 넉넉하게) */
export const MAX_CONNECTIONS_PER_IP = 20;

/** 메시지 최대 크기. 이 게임의 메시지는 모두 수십 바이트라 아주 작게 잡는다 */
export const MAX_MESSAGE_BYTES = 4 * 1024;
