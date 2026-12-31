import { RUNNING_DOCS } from '../effects/reference'
import type { Docs } from '../shared/reference'

export const MASTER_DOCS: Docs = {
  ...RUNNING_DOCS,
  master: {
    text: 'Puts effects on the whole mix, after all tracks. It goes on a line of its own, anywhere in the code.',
    args: { change: ['a function that adds effects to a pattern', undefined, 'function'] },
    example: 'master(x => x.compressor("-20:4").lpf(8000).limit(-1))',
  },
  limit: {
    text: 'Keeps every peak of the whole mix below a level. Only in `master`.',
    args: { ceiling: ['in dB, 0 or below'] },
    example: 'master(x => x.postgain(1.5).limit(-1))',
  },
}
