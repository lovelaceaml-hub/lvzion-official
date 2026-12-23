import SignupForm from '../../components/signup-form';
import {signupSettings} from '../../lib/signup';
export const dynamic='force-dynamic';
export default function SignUp(){let enabled=false;try{signupSettings(process.env);enabled=true;}catch{}
 return <SignupForm enabled={enabled}/>;
}
