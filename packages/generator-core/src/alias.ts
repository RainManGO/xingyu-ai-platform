/**
 * 能力别名归一化（C1 §2）：trim + NFKC + 小写 + 连续空白压缩为单个空格。
 * seed / 部署冲突检测 / 门户别名快路径共用同一语义。
 */
export function normalizeAlias(raw: string): string {
  return raw.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ').trim();
}
