/**
 * 冷启动闸门（纯逻辑，便于 Node 单测）：
 * 并行跑完首屏要用的本地读取，再放行首屏；任何一项失败或过慢都不会卡住启动。
 */

export const STARTUP_PRELOAD_TIMEOUT_MS = 1500;

export type StartupTask = () => Promise<unknown>;

/** 全部完成（失败也算完成）或到时限后返回；永不抛异常。 */
export async function runStartupTasks(
  tasks: readonly StartupTask[],
  timeoutMs: number = STARTUP_PRELOAD_TIMEOUT_MS,
): Promise<'settled' | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs);
  });
  const settled = Promise.allSettled(tasks.map(async (task) => task())).then(
    () => 'settled' as const,
  );
  try {
    return await Promise.race([settled, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
