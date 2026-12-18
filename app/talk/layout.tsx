import type {ReactNode} from 'react';
import TalkWorkspace from '../../components/talk/workspace';

export const dynamic='force-dynamic';

export default function TalkLayout({children}:{children:ReactNode}){
 return process.env.LVZ_TALK_V2_ENABLED==='true'?<TalkWorkspace>{children}</TalkWorkspace>:children;
}
