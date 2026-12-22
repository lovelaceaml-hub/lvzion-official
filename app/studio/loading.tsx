import {PageHeading} from '../../components/ui-kit';
import styles from './studio.module.css';

export default function StudioLoading() {
 return <div className={styles.page}>
  <PageHeading title="LVZ Studio" />
  <p role="status">Loading Studio status…</p>
 </div>;
}
