type HorizontalBounds={left:number;right:number};
type FoldSegments=readonly [HorizontalBounds,HorizontalBounds];

export function isCorePickerRoute(path:string){
 return !/^\/(?:modules\/(?:concert|mothers-love)|concert|mothers-love|qr|display)(?:\/|$)/.test(path);
}

export function pickerHorizontalPlacement(anchor:HorizontalBounds,viewport:HorizontalBounds,segments?:FoldSegments){
 let {left,right}=viewport;
 let edge=12;
 if(segments){
  const [first,second]=segments;
  if([first.left,first.right,second.left,second.right].every(Number.isFinite)&&
   first.left>=0&&first.right>first.left&&second.left>=first.right&&second.right>second.left){
   const center=(anchor.left+anchor.right)/2;
   const segment=center<(first.right+second.left)/2?first:second;
   left=Math.max(left,segment.left);
   right=Math.min(right,segment.right);
   if(right<=left)return null;
   edge=Math.min(edge,Math.max(0,(right-left-1)/2));
  }
 }
 const width=Math.min(360,Math.max(1,right-left-2*edge));
 return {left:Math.max(left+edge,Math.min(anchor.left,right-edge-width)),width};
}
