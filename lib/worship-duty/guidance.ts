/** The old registry row still owns teacher permissions, assignments and receipts. */
export const WORSHIP='/modules/worship-duty';
export const LEGACY_GUIDANCE='/modules/guidance-teachers';
export const GUIDANCE=WORSHIP+'/guidance-teachers';
export const guidanceDay=(date:string)=>GUIDANCE+'?date='+encodeURIComponent(date);
