/** Ejecuta la última llamada cuando pasan `milliseconds` sin otra nueva. */
export function debounce<T>(
  run: (value: T) => void,
  milliseconds: number,
): { (value: T): void; cancel(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const debounced = (value: T): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      run(value);
    }, milliseconds);
  };
  return Object.assign(debounced, {
    cancel: () => {
      clearTimeout(timer);
    },
  });
}
