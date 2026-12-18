import InstallationPanel from '../../components/installation-panel';
import PublicInstallAnalytics from '../../components/public-install-analytics';
export const metadata={title:'Install LV Zion',robots:{index:false,follow:false}};
export default function InstallPage(){return <><InstallationPanel/>{process.env.VERCEL_ENV==='production'&&process.env.LVZ_PUBLIC_ANALYTICS_ENABLED==='true'?<PublicInstallAnalytics/>:null}</>;}
