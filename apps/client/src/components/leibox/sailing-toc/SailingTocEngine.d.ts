import type { MotionOptions, MotionController } from "./motion-runtime";

export interface SailingTocItem {
  id: string;
  label: string;
}

export type SailingTocOptions = MotionOptions & {
  title?: string;
  items?: SailingTocItem[];
  activeId?: string;
  onSelect?: (id: string) => void;
};

export function mountSailingToc(
  target: HTMLElement,
  options?: SailingTocOptions
): Omit<MotionController, "update"> & { update(options: SailingTocOptions): void };
