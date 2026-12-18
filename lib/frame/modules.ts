/**
 * The module sign-up point (one app plan hm-p02). To plug a module into the shared frame, write a
 * FrameModule (lib/frame/registry.ts) in the module's own folder and add one line below. Keep the list
 * in lib/module-styles.ts order. The frame never imports module code any other way.
 */
import type {FrameModule} from './registry.ts';
import {preachingFrame} from '../preaching/frame.ts';
import {worshipDutyFrame} from '../worship-duty/frame.ts';
import {mothersLoveFrame} from '../mothers-love/frame.ts';

export const FRAME_MODULES:readonly FrameModule[]=[
 preachingFrame,
 worshipDutyFrame,
 mothersLoveFrame,
];
