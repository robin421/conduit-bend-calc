const dismiss = () => undefined;
export function useProHint(_signature: string | null, _enabled: boolean): { visible: boolean; dismiss: () => void } {
  return { visible: false, dismiss };
}
