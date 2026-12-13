/**
 * مهمة دورية داخل عملية الـ API: لا تتداخل الجولات، والمؤقت لا يُبقي العملية حية.
 * A periodic in-process job: rounds never overlap and the timer does not keep the process alive.
 */
export const startPeriodic = (
  task: () => Promise<unknown>,
  onError: (err: unknown) => void,
  intervalMs: number,
): { stop: () => void } => {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    task()
      .catch(onError)
      .finally(() => {
        running = false;
      });
  }, intervalMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
};
