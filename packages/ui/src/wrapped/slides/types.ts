import type { Ref } from 'react';
import type { WrappedSlideData } from '../buildWrapped';

export interface SlideProps<K extends WrappedSlideData['kind']> {
  data: Extract<WrappedSlideData, { kind: K }>;
  year: number;
  /** Leave out other people's names and faces. */
  hideNames?: boolean;
  /** The slide itself, for exporting. */
  ref?: Ref<HTMLDivElement>;
}
