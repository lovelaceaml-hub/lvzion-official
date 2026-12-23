import type {Instrumentation} from 'next';
import {logFailure,requestFailure} from './lib/failure-log.ts';

/** Records every error the server catches while rendering a page or running a route (lib/failure-log.ts says what is kept). */
export const onRequestError:Instrumentation.onRequestError=(error,request,context)=>{
 logFailure(requestFailure(error,request,context));
};
