'use client';
import {Bell} from '../home-icons';
import {IconBox,Row} from '../ui-kit';
import {useActivity} from './use-activity';

/** Standalone Home row. The server decides whether Activity is available. */
export default function HomeActivity(){
 const {state}=useActivity();
 if(state.status!=='ready'||(!state.view.talkAvailable&&!state.view.items.length))return null;
 return <Row href="/talk/activity" lead={<IconBox><Bell/></IconBox>} title="Activity"/>;
}
