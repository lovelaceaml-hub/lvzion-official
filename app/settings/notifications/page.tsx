import NotificationSettings from '../../../components/notification-settings';
import {talkV2Enabled} from '../../../lib/server/talk-v2';
export const metadata={title:'Notifications | LV Zion Official',robots:{index:false,follow:false}};
export default function NotificationsPage(){return <NotificationSettings talkSettingsAvailable={talkV2Enabled()}/>;}
